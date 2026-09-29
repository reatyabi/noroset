import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  agentModuleTriggers,
  catalogAgentBlueprints,
  coreStrategicGoals,
  norodataTables,
  noroflowDefinitions,
  noroformSchemas,
  tenantMemberships,
  tenants,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { bundledSchemasSchema, offeringSchema, type Offering } from "./bundled-schemas";

/** Lightweight listing shape — excludes heavy `base_system_prompt`. */
const LISTING_FIELDS = {
  id: catalogAgentBlueprints.id,
  slug: catalogAgentBlueprints.slug,
  title: catalogAgentBlueprints.title,
  category: catalogAgentBlueprints.category,
  requiredModules: catalogAgentBlueprints.requiredModules,
  allowedTools: catalogAgentBlueprints.allowedTools,
  version: catalogAgentBlueprints.version,
  createdAt: catalogAgentBlueprints.createdAt,
  bundledSchemas: catalogAgentBlueprints.bundledSchemas,
};

const DEFAULT_OFFERING: Offering = {
  offeringType: "STANDALONE_TOOL",
  creditMultiplier: 1,
  minCreditRequired: 0,
  trialRuns: 3,
};

@Injectable()
export class MarketplaceService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  async listBlueprints(opts: { category?: string; page?: number; limit?: number }) {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.max(1, Math.min(50, opts.limit ?? 12));
    const category = opts.category && opts.category !== "all" ? opts.category : undefined;

    const where = category ? eq(catalogAgentBlueprints.category, category) : undefined;
    const [totalRow] = await this.db
      .select({ count: count() })
      .from(catalogAgentBlueprints)
      .where(where);
    const total = Number(totalRow?.count ?? 0);

    const rows = await this.db
      .select(LISTING_FIELDS)
      .from(catalogAgentBlueprints)
      .where(where)
      .orderBy(desc(catalogAgentBlueprints.createdAt))
      .limit(limit)
      .offset((page - 1) * limit);

    const items = rows.map((row) => {
      const { bundledSchemas, ...rest } = row;
      const rawOffering = (bundledSchemas as Record<string, unknown> | null)?.offering;
      const parsed = offeringSchema.safeParse(rawOffering);
      const offering: Offering = parsed.success ? parsed.data : DEFAULT_OFFERING;
      return { ...rest, offering };
    });

    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async hire(ctx: SecurityContext, slug: string) {
    const rows = await this.db
      .select()
      .from(catalogAgentBlueprints)
      .where(eq(catalogAgentBlueprints.slug, slug))
      .limit(1);
    const blueprint = rows[0];
    if (!blueprint) throw new NotFoundException("ایجنت موردنظر یافت نشد.");

    const bundled = bundledSchemasSchema.parse(blueprint.bundledSchemas ?? {});
    const offering = offeringSchema.safeParse(bundled.offering).success
      ? (offeringSchema.parse(bundled.offering) as Offering)
      : DEFAULT_OFFERING;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      // Idempotency: refuse to re-hire an already-active agent of this blueprint.
      const existing = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, ctx.tenantId),
            eq(tenantMemberships.agentBlueprintId, blueprint.id),
            eq(tenantMemberships.status, "ACTIVE"),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new ConflictException("این ایجنت قبلاً برای فضای کاری شما استخدام شده است.");
      }

      const membershipId = randomUUID();

      // 1) Digital employee (AI_AGENT membership).
      await tx.insert(tenantMemberships).values({
        id: membershipId,
        tenantId: ctx.tenantId,
        memberType: "AI_AGENT",
        agentBlueprintId: blueprint.id,
        displayName: blueprint.title,
        roleName: "AI_AGENT",
        permissions: blueprint.defaultPermissions,
        agentConfig: {
          blueprintSlug: blueprint.slug,
          version: blueprint.version,
          offering: {
            offeringType: offering.offeringType,
            creditMultiplier: offering.creditMultiplier,
            minCreditRequired: offering.minCreditRequired,
            trialRunsRemaining: offering.trialRuns,
          },
        },
      });

      // 2) Strategic goals.
      const goalIdByKey = new Map<string, string>();
      const now = new Date();
      for (const goal of bundled.goals) {
        const id = randomUUID();
        goalIdByKey.set(goal.key, id);
        const periodEnd = new Date(now);
        periodEnd.setDate(periodEnd.getDate() + goal.periodDays);
        await tx.insert(coreStrategicGoals).values({
          id,
          tenantId: ctx.tenantId,
          ownerMembershipId: membershipId,
          title: goal.title,
          metricUnit: goal.metricUnit,
          targetValue: String(goal.targetValue),
          currentValue: "0",
          evaluationQueryConfig: goal.evaluationQueryConfig,
          periodStart: toDateString(now),
          periodEnd: toDateString(periodEnd),
        });
      }

      // 3) NoroData tables (shadow-aware).
      const norodataActive = blueprint.requiredModules.includes("NORODATA");
      const tableIdByKey = new Map<string, string>();
      for (const table of bundled.tables) {
        const id = randomUUID();
        tableIdByKey.set(table.key, id);
        await tx.insert(norodataTables).values({
          id,
          tenantId: ctx.tenantId,
          createdByMembershipId: membershipId,
          name: table.name,
          columnsSchema: table.columnsSchema,
          viewsConfig: table.viewsConfig,
          isShadow: norodataActive ? table.isShadow : true,
          visibilityScope: table.visibilityScope,
        });
      }

      // 4) NoroFlow definitions.
      const flowIdByKey = new Map<string, string>();
      for (const flow of bundled.flows) {
        const id = randomUUID();
        flowIdByKey.set(flow.key, id);
        await tx.insert(noroflowDefinitions).values({
          id,
          tenantId: ctx.tenantId,
          alignedGoalId: flow.alignedGoalKey ? (goalIdByKey.get(flow.alignedGoalKey) ?? null) : null,
          title: flow.title,
          nodesConfig: flow.nodesConfig,
          slaConfig: flow.slaConfig,
          isActive: true,
        });
      }

      // 5) NoroForm schemas with logical cross-module links.
      const formIdByKey = new Map<string, string>();
      for (const form of bundled.forms) {
        const id = randomUUID();
        formIdByKey.set(form.key, id);
        await tx.insert(noroformSchemas).values({
          id,
          tenantId: ctx.tenantId,
          createdByMembershipId: membershipId,
          title: form.title,
          fieldsSchema: form.fieldsSchema,
          validationRules: form.validationRules,
          multimodalConfig: form.multimodalConfig,
          linkedTableId: form.linkedTableKey ? (tableIdByKey.get(form.linkedTableKey) ?? null) : null,
          linkedFlowId: form.linkedFlowKey ? (flowIdByKey.get(form.linkedFlowKey) ?? null) : null,
          status: "PUBLISHED",
        });
      }

      // 6) Agent module triggers (logical target_entity_id).
      const entityIdByKey = new Map<string, string>([
        ...goalIdByKey,
        ...tableIdByKey,
        ...flowIdByKey,
        ...formIdByKey,
      ]);
      for (const trigger of bundled.triggers) {
        const targetEntityId = entityIdByKey.get(trigger.targetEntityKey);
        if (!targetEntityId) {
          throw new ConflictException(`ارجاع نامعتبر در پیکربندی ایجنت: ${trigger.targetEntityKey}`);
        }
        await tx.insert(agentModuleTriggers).values({
          tenantId: ctx.tenantId,
          agentMembershipId: membershipId,
          targetModule: trigger.targetModule,
          targetEntityId,
          triggerEvent: trigger.triggerEvent,
          executionMode: trigger.executionMode,
          isActive: true,
        });
      }

      // 7) Activate required modules + preserve NORODATA shadow semantics.
      const tenantRows = await tx
        .select({ activeModules: tenants.activeModules, shadowModules: tenants.shadowModules })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);
      const active = new Set<string>(tenantRows[0]?.activeModules ?? []);
      const shadow = new Set<string>(tenantRows[0]?.shadowModules ?? []);
      for (const mod of blueprint.requiredModules) {
        active.add(mod);
        shadow.delete(mod);
      }
      if (!norodataActive) shadow.add("NORODATA");
      await tx
        .update(tenants)
        .set({ activeModules: [...active], shadowModules: [...shadow] })
        .where(eq(tenants.id, ctx.tenantId));

      return {
        membershipId,
        provisioned: {
          goals: bundled.goals.length,
          tables: bundled.tables.length,
          flows: bundled.flows.length,
          forms: bundled.forms.length,
          triggers: bundled.triggers.length,
        },
        activatedModules: [...active],
        shadowModules: [...shadow],
      };
    });
  }
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

