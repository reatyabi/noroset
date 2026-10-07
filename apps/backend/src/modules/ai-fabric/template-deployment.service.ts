import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  norodataTables,
  noroflowDefinitions,
  noroformSchemas,
  tenantMemberships,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { SYSTEM_TENANT_SLUG } from "../ai-fabric/llm-config.service";

/**
 * Deployment Engine — "Marketplace & 1-Click Templates" (Vertical Slice 13).
 *
 * Installs a SuperAdmin-authored global template (stored on the reserved system
 * tenant inside `tenants.branding_tokens.marketplaceTemplates`) into a tenant,
 * **without any new tables/columns and without cross-spoke service imports**.
 *
 * Ordering (dependency map, symbolic ids -> fresh UUIDs):
 *   1. `norodata_tables`      (`tpl_table_*`)
 *   2. `noroform_schemas`     (`tpl_form_*`, links `linked_table_id`)
 *   3. `noroflow_definitions` (`tpl_flow_*`, links `sla_config.linkedTableId`
 *      and rewrites `nodes_config[].stageFormId` symbolic refs)
 *
 * Everything runs inside a single `withTenantTransaction` so RLS is enforced and
 * the install is atomic. Idempotency is guaranteed by stamping the template id
 * into each created table's `views_config` JSONB and refusing a second install.
 */

/** JSONB marker written into `views_config` so a template install is idempotent. */
const TEMPLATE_STAMP_KEY = "__marketplaceTemplateId";

interface RawTable {
  key: string;
  name: string;
  columnsSchema: unknown[];
  viewsConfig: unknown[];
  isShadow?: boolean;
  visibilityScope?: string;
}
interface RawForm {
  key: string;
  title: string;
  fieldsSchema: unknown[];
  validationRules?: Record<string, unknown>;
  multimodalConfig?: Record<string, unknown>;
  linkedTableKey?: string;
}
interface RawFlow {
  key: string;
  title: string;
  nodesConfig: unknown[];
  slaConfig?: Record<string, unknown>;
  linkedTableKey?: string;
  stageFormKeys?: string[];
}
interface RawPayload {
  dataTables: RawTable[];
  forms: RawForm[];
  flows: RawFlow[];
}

export interface InstallTemplateResult {
  templateId: string;
  installed: { tables: number; forms: number; flows: number };
  tableIds: string[];
}

/** A storefront-facing view of an ACTIVE global template (no `DRAFT`s leak out). */
export interface StorefrontTemplate {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  includes: { tables: number; forms: number; flows: number };
}

/** Reads the RLS session tenant set by `withTenantTransaction`. */
function currentTenant() {
  return sql`nullif(current_setting('app.current_tenant', true), '')::uuid`;
}

@Injectable()
export class TemplateDeploymentService {
  constructor(private readonly databaseService: DatabaseService) {}

  /** `GET /marketplace/templates` — ACTIVE global templates for the workspace. */
  async listActiveTemplates(): Promise<StorefrontTemplate[]> {
    return this.databaseService.db.transaction(async (tx) => {
      const [system] = await tx
        .select({ brandingTokens: tenants.brandingTokens })
        .from(tenants)
        .where(eq(tenants.slug, SYSTEM_TENANT_SLUG))
        .limit(1);
      const tokens = (system?.brandingTokens ?? {}) as Record<string, unknown>;
      const list = Array.isArray(tokens.marketplaceTemplates) ? tokens.marketplaceTemplates : [];

      return list
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) &&
            typeof entry === "object" &&
            (entry as Record<string, unknown>).status === "ACTIVE",
        )
        .map((entry) => {
          const payload = this.normalizePayload(entry.payload);
          return {
            id: String(entry.id ?? ""),
            title: typeof entry.title === "string" ? entry.title : "",
            description: typeof entry.description === "string" ? entry.description : "",
            category: typeof entry.category === "string" && entry.category ? entry.category : "general",
            icon: typeof entry.icon === "string" && entry.icon ? entry.icon : "✨",
            includes: {
              tables: payload.dataTables.length,
              forms: payload.forms.length,
              flows: payload.flows.length,
            },
          } satisfies StorefrontTemplate;
        });
    });
  }

  /** `POST /marketplace/templates/:id/install` — install a global template. */
  async installTemplate(ctx: SecurityContext, templateId: string): Promise<InstallTemplateResult> {
    const template = await this.loadTemplate(templateId);
    const payload = this.normalizePayload(template.payload);

    if (payload.dataTables.length + payload.forms.length + payload.flows.length === 0) {
      throw new ConflictException("این الگو هیچ محتوایی برای نصب ندارد.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      // --- Idempotency: has this template already been installed here? --------
      if (await this.hasTemplateStamp(tx, templateId)) {
        throw new ConflictException("این الگو قبلاً در فضای کاری شما نصب شده است.");
      }

      // The actor must be a real membership row (hard FK on every spoke insert).
      const [actor] = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, ctx.actorMembershipId))
        .limit(1);
      if (!actor) throw new NotFoundException("عضویت فعال برای ثبت الگو یافت نشد.");

      // NoroData table `is_shadow` follows the tenant's active NORODATA module.
      const [tenantRow] = await tx
        .select({ activeModules: tenants.activeModules })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);
      const norodataActive = (tenantRow?.activeModules ?? []).includes("NORODATA");

      // --- 1) NoroData tables ------------------------------------------------
      const tableIdByKey = new Map<string, string>();
      for (const table of payload.dataTables) {
        const id = randomUUID();
        tableIdByKey.set(table.key, id);
        await tx.insert(norodataTables).values({
          id,
          tenantId: ctx.tenantId,
          createdByMembershipId: actor.id,
          name: table.name,
          columnsSchema: table.columnsSchema,
          viewsConfig: [...table.viewsConfig, { [TEMPLATE_STAMP_KEY]: templateId }],
          isShadow: norodataActive ? (table.isShadow ?? false) : true,
          visibilityScope: table.visibilityScope ?? "*",
        });
      }

      // --- 2) NoroForm schemas (link to the new tables) ----------------------
      const formIdByKey = new Map<string, string>();
      for (const form of payload.forms) {
        const id = randomUUID();
        formIdByKey.set(form.key, id);
        await tx.insert(noroformSchemas).values({
          id,
          tenantId: ctx.tenantId,
          createdByMembershipId: actor.id,
          title: form.title,
          fieldsSchema: form.fieldsSchema,
          validationRules: form.validationRules ?? {},
          multimodalConfig: form.multimodalConfig ?? {
            voice_enabled: false,
            ocr_enabled: false,
          },
          linkedTableId: form.linkedTableKey ? (tableIdByKey.get(form.linkedTableKey) ?? null) : null,
          status: "PUBLISHED",
        });
      }

      // --- 3) NoroFlow definitions (link to tables + forms) ------------------
      for (const flow of payload.flows) {
        const linkedTableId = flow.linkedTableKey
          ? (tableIdByKey.get(flow.linkedTableKey) ?? null)
          : null;
        await tx.insert(noroflowDefinitions).values({
          id: randomUUID(),
          tenantId: ctx.tenantId,
          alignedGoalId: null,
          title: flow.title,
          nodesConfig: this.rewriteNodeStageForms(flow.nodesConfig, formIdByKey),
          slaConfig: { ...(flow.slaConfig ?? {}), ...(linkedTableId ? { linkedTableId } : {}) },
          isActive: true,
        });
      }

      return {
        templateId,
        installed: {
          tables: payload.dataTables.length,
          forms: payload.forms.length,
          flows: payload.flows.length,
        },
        tableIds: [...tableIdByKey.values()],
      };
    });
  }

  /**
   * Reads a global template from `sys_noroset.branding_tokens.marketplaceTemplates`
   * (Zone 1, no tenant RLS). Runs in a plain transaction — the system tenant row
   * is global by design.
   */
  private async loadTemplate(templateId: string): Promise<{ payload: unknown }> {
    return this.databaseService.db.transaction(async (tx) => {
      const [system] = await tx
        .select({ id: tenants.id, brandingTokens: tenants.brandingTokens })
        .from(tenants)
        .where(eq(tenants.slug, SYSTEM_TENANT_SLUG))
        .limit(1);
      if (!system) throw new NotFoundException("مستأجر سیستمی (sys_noroset) یافت نشد.");

      const tokens = (system.brandingTokens ?? {}) as Record<string, unknown>;
      const list = Array.isArray(tokens.marketplaceTemplates) ? tokens.marketplaceTemplates : [];
      const found = list.find(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) &&
          typeof entry === "object" &&
          (entry as Record<string, unknown>).id === templateId,
      );
      if (!found) throw new NotFoundException("الگوی مارکت‌پلیس موردنظر یافت نشد.");
      if (found.status !== "ACTIVE") {
        throw new NotFoundException("این الگو در حال حاضر برای نصب فعال نیست.");
      }
      return { payload: found.payload };
    });
  }

  /** Defensively narrows an untyped JSONB payload into `RawPayload`. */
  private normalizePayload(raw: unknown): RawPayload {
    const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const pick = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
    const objects = (value: unknown): Record<string, unknown>[] =>
      pick(value).filter(
        (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object",
      );
    const asRecord = (value: unknown): Record<string, unknown> =>
      value && typeof value === "object" ? (value as Record<string, unknown>) : {};

    return {
      dataTables: objects(source.dataTables).map((entry) => ({
        key: String(entry.key ?? ""),
        name: String(entry.name ?? ""),
        columnsSchema: pick(entry.columnsSchema),
        viewsConfig: pick(entry.viewsConfig),
        isShadow: entry.isShadow === true,
        visibilityScope: typeof entry.visibilityScope === "string" ? entry.visibilityScope : "*",
      })),
      forms: objects(source.forms).map((entry) => ({
        key: String(entry.key ?? ""),
        title: String(entry.title ?? ""),
        fieldsSchema: pick(entry.fieldsSchema),
        validationRules: asRecord(entry.validationRules),
        multimodalConfig: Object.keys(asRecord(entry.multimodalConfig)).length
          ? asRecord(entry.multimodalConfig)
          : { voice_enabled: false, ocr_enabled: false },
        linkedTableKey: typeof entry.linkedTableKey === "string" ? entry.linkedTableKey : undefined,
      })),
      flows: objects(source.flows).map((entry) => ({
        key: String(entry.key ?? ""),
        title: String(entry.title ?? ""),
        nodesConfig: pick(entry.nodesConfig),
        slaConfig: asRecord(entry.slaConfig),
        linkedTableKey: typeof entry.linkedTableKey === "string" ? entry.linkedTableKey : undefined,
        stageFormKeys: pick(entry.stageFormKeys).filter((k): k is string => typeof k === "string"),
      })),
    };
  }

  /**
   * Rewrites symbolic `stageFormId` references inside a flow's `nodes_config`
   * (`tpl_form_*`) into the freshly created `noroform_schemas.id` values. Nodes
   * without an explicit ref consume the form ids positionally.
   */
  private rewriteNodeStageForms(nodes: unknown[], formIdByKey: Map<string, string>): unknown[] {
    const formIds = [...formIdByKey.values()];
    let positional = 0;
    return nodes.map((node) => {
      if (!node || typeof node !== "object") return node;
      const record = { ...(node as Record<string, unknown>) };
      const ref = typeof record.stageFormId === "string" ? record.stageFormId : null;
      if (ref && formIdByKey.has(ref)) {
        record.stageFormId = formIdByKey.get(ref);
      } else if (record.stageFormId === undefined || record.stageFormId === null) {
        if (positional < formIds.length) record.stageFormId = formIds[positional];
        positional += 1;
      }
      return record;
    });
  }

  /** Checks whether the template's stamp marker already exists for this tenant. */
  private async hasTemplateStamp(tx: DbTransaction, templateId: string): Promise<boolean> {
    const stamp = JSON.stringify([{ [TEMPLATE_STAMP_KEY]: templateId }]);
    const rows = await tx
      .select({ id: norodataTables.id })
      .from(norodataTables)
      .where(
        and(
          eq(norodataTables.tenantId, currentTenant()),
          sql`${norodataTables.viewsConfig} @> ${stamp}::jsonb`,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
}
