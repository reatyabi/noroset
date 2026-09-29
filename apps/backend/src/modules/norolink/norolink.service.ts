import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  noroformSchemas,
  noroformSubmissions,
  norolinkEndpoints,
  norolinkLogs,
  tenants,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { domainEventBus, type FormSubmittedPayload } from "../core/events";
import {
  deriveTrackingCode,
  parseFieldsSchema,
  parseMultimodalConfig,
  validateSubmission,
  type DigitalReceipt,
} from "../noroform/form-fields";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

const ENCRYPTION_KEY = process.env.NOROLINK_ENCRYPTION_KEY ?? "noroset-dev-encryption-key";

type ProtocolType = "REST_API" | "WEBHOOK" | "MCP_SERVER" | "IRAN_ACCOUNTING";

export interface CreateEndpointBody {
  name: string;
  protocolType: ProtocolType;
  baseUrl: string;
  connectionConfig?: Record<string, unknown>;
  secrets?: Array<{ keyName: string; value: string }>;
}

export interface N8lLink {
  id: string;
  label: string;
  href: string;
  group?: string;
  featured?: boolean;
}

@Injectable()
export class NoroLinkService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  async listEndpoints(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, (tx) =>
      tx
        .select({
          id: norolinkEndpoints.id,
          name: norolinkEndpoints.name,
          protocolType: norolinkEndpoints.protocolType,
          baseUrl: norolinkEndpoints.baseUrl,
          connectionConfig: norolinkEndpoints.connectionConfig,
          status: norolinkEndpoints.status,
          createdAt: norolinkEndpoints.createdAt,
        })
        .from(norolinkEndpoints)
        .where(eq(norolinkEndpoints.tenantId, ctx.tenantId))
        .orderBy(norolinkEndpoints.createdAt),
    );
  }

  async createEndpoint(ctx: SecurityContext, raw: unknown) {
    const body = this.parseEndpointBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const id = randomUUID();
      await tx.insert(norolinkEndpoints).values({
        id,
        tenantId: ctx.tenantId,
        name: body.name,
        protocolType: body.protocolType,
        baseUrl: body.baseUrl,
        connectionConfig: body.connectionConfig ?? {},
        status: "ACTIVE",
      });

      for (const secret of body.secrets ?? []) {
        await tx.execute(sql`
          INSERT INTO norolink_secrets (tenant_id, endpoint_id, secret_key_name, encrypted_value)
          VALUES (${ctx.tenantId}, ${id}, ${secret.keyName}, pgp_sym_encrypt(${secret.value}, ${ENCRYPTION_KEY}))
        `);
      }

      return { endpointId: id };
    });
  }

  async listLogs(ctx: SecurityContext, query: { cursor?: string; limit?: number; endpointId?: string }) {
    const limit = Math.max(1, Math.min(100, query.limit ?? 50));
    const cursor = query.cursor ? new Date(query.cursor) : undefined;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: norolinkLogs.id,
          endpointId: norolinkLogs.endpointId,
          correlationEntityId: norolinkLogs.correlationEntityId,
          httpStatus: norolinkLogs.httpStatus,
          requestPayload: norolinkLogs.requestPayload,
          responsePayload: norolinkLogs.responsePayload,
          durationMs: norolinkLogs.durationMs,
          createdAt: norolinkLogs.createdAt,
        })
        .from(norolinkLogs)
        .where(
          and(
            eq(norolinkLogs.tenantId, ctx.tenantId),
            cursor && !Number.isNaN(cursor.getTime()) ? lt(norolinkLogs.createdAt, cursor) : undefined,
            query.endpointId ? eq(norolinkLogs.endpointId, query.endpointId) : undefined,
          ),
        )
        .orderBy(desc(norolinkLogs.createdAt))
        .limit(limit);

      const nextCursor =
        rows.length === limit ? (rows[rows.length - 1]?.createdAt?.toISOString() ?? null) : null;

      return { items: rows, nextCursor };
    });
  }

  async updateN8lLinks(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const bio = typeof body.bio === "string" ? body.bio : undefined;
    const links = Array.isArray(body.links) ? (body.links as N8lLink[]) : undefined;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [tenant] = await tx
        .select({ brandingTokens: tenants.brandingTokens })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);
      if (!tenant) throw new NotFoundException("فضای کاری یافت نشد.");

      const branding = (tenant.brandingTokens ?? {}) as Record<string, unknown>;
      const n8l = (branding.n8l ?? {}) as Record<string, unknown>;
      if (bio !== undefined) n8l.bio = bio;
      if (links !== undefined) n8l.links = links;

      await tx
        .update(tenants)
        .set({ brandingTokens: { ...branding, n8l } })
        .where(eq(tenants.id, ctx.tenantId));

      return { n8l };
    });
  }

  // -------------------------------------------------------------------------
  // Public (zero-auth) n8l link-box.
  // -------------------------------------------------------------------------

  async getPublicN8l(tenantSlug: string) {
    const [tenant] = await this.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        brandingTokens: tenants.brandingTokens,
      })
      .from(tenants)
      .where(eq(tenants.slug, tenantSlug))
      .limit(1);
    if (!tenant) throw new NotFoundException("سازمان موردنظر یافت نشد.");

    const forms = await this.databaseService.withTenantTransaction(
      { tenantId: tenant.id, actorMembershipId: ZERO_UUID },
      (tx) =>
        tx
          .select({
            id: noroformSchemas.id,
            title: noroformSchemas.title,
            fieldsSchema: noroformSchemas.fieldsSchema,
            validationRules: noroformSchemas.validationRules,
            multimodalConfig: noroformSchemas.multimodalConfig,
          })
          .from(noroformSchemas)
          .where(
            and(
              eq(noroformSchemas.tenantId, tenant.id),
              eq(noroformSchemas.status, "PUBLISHED"),
              // `visibility` lives inside the existing `multimodal_config` JSONB.
              // Forms explicitly marked INTERNAL are never exposed on n8l; legacy
              // rows without a visibility key stay public for backward compat.
              sql`coalesce(${noroformSchemas.multimodalConfig} ->> 'visibility', 'PUBLIC_N8L') <> 'INTERNAL'`,
            ),
          )
          .orderBy(noroformSchemas.createdAt),
    );

    const branding = (tenant.brandingTokens ?? {}) as Record<string, unknown>;
    const n8l = (branding.n8l ?? {}) as Record<string, unknown>;

    return {
      tenantId: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      brandingTokens: branding,
      n8l,
      forms: forms.map((form) => {
        const config = parseMultimodalConfig(form.multimodalConfig);
        return {
          id: form.id,
          title: form.title,
          fieldsSchema: parseFieldsSchema(form.fieldsSchema),
          validationRules: form.validationRules,
          multimodalConfig: config,
          voiceAiEnabled: config.voiceAiEnabled,
          visionOcrEnabled: config.visionOcrEnabled,
        };
      }),
    };
  }

  async submitPublicForm(tenantSlug: string, schemaId: string, raw: unknown): Promise<DigitalReceipt> {
    const body = (raw ?? {}) as Record<string, unknown>;
    const submissionPayload =
      body.submissionPayload && typeof body.submissionPayload === "object"
        ? (body.submissionPayload as Record<string, unknown>)
        : null;
    if (!submissionPayload) {
      throw new BadRequestException("محتوای فرم (submissionPayload) لازم است.");
    }

    const [tenant] = await this.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, tenantSlug))
      .limit(1);
    if (!tenant) throw new NotFoundException("سازمان موردنظر یافت نشد.");

    return this.databaseService.withTenantTransaction(
      { tenantId: tenant.id, actorMembershipId: ZERO_UUID },
      async (tx) => {
        const [schema] = await tx
          .select({
            id: noroformSchemas.id,
            title: noroformSchemas.title,
            fieldsSchema: noroformSchemas.fieldsSchema,
            multimodalConfig: noroformSchemas.multimodalConfig,
            status: noroformSchemas.status,
            createdByMembershipId: noroformSchemas.createdByMembershipId,
            linkedTableId: noroformSchemas.linkedTableId,
            linkedFlowId: noroformSchemas.linkedFlowId,
          })
          .from(noroformSchemas)
          .where(eq(noroformSchemas.id, schemaId))
          .limit(1);
        if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

        // Zero-auth surface: only PUBLISHED forms that are not INTERNAL may be hit.
        const config = parseMultimodalConfig(schema.multimodalConfig);
        if (schema.status !== "PUBLISHED" || config.visibility === "INTERNAL") {
          throw new NotFoundException("این فرم در دسترس عمومی نیست.");
        }

        const fields = parseFieldsSchema(schema.fieldsSchema);
        const { errors, normalized } = validateSubmission(fields, submissionPayload);
        if (errors.length > 0) {
          throw new BadRequestException({
            message: errors.map((e) => e.message).join(" "),
            fieldErrors: errors,
          });
        }

        const submissionId = randomUUID();
        const submittedAt = new Date();
        await tx.insert(noroformSubmissions).values({
          id: submissionId,
          tenantId: tenant.id,
          schemaId: schema.id,
          submittedByMembershipId: null,
          submissionPayload: normalized,
          captureChannel: "WEB",
          createdAt: submittedAt,
        });

        const event: { type: "form.submitted"; ctx: SecurityContext; payload: FormSubmittedPayload } = {
          type: "form.submitted",
          ctx: { tenantId: tenant.id, actorMembershipId: schema.createdByMembershipId },
          payload: {
            submissionId,
            schemaId: schema.id,
            linkedTableId: schema.linkedTableId ?? null,
            linkedFlowId: schema.linkedFlowId ?? null,
            submissionPayload: normalized,
            captureChannel: "WEB",
            submittedByMembershipId: null,
          },
        };
        await domainEventBus.dispatch(event, tx);

        const [created] = await tx
          .select({
            createdRecordId: noroformSubmissions.createdRecordId,
            spawnedFlowInstanceId: noroformSubmissions.spawnedFlowInstanceId,
          })
          .from(noroformSubmissions)
          .where(eq(noroformSubmissions.id, submissionId))
          .limit(1);

        return {
          submissionId,
          trackingCode: deriveTrackingCode(submissionId, submittedAt),
          submittedAt: submittedAt.toISOString(),
          createdRecordId: created?.createdRecordId ?? null,
          formTitle: schema.title,
          spawnedFlowInstanceId: created?.spawnedFlowInstanceId ?? null,
          captureChannel: "WEB",
        };
      },
    );
  }

  private parseEndpointBody(raw: unknown): CreateEndpointBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
    const protocolType = body.protocolType as ProtocolType;
    if (!name) throw new BadRequestException("نام اتصال لازم است.");
    if (!baseUrl) throw new BadRequestException("آدرس پایه (baseUrl) لازم است.");
    if (!["REST_API", "WEBHOOK", "MCP_SERVER", "IRAN_ACCOUNTING"].includes(protocolType)) {
      throw new BadRequestException("نوع پروتکل نامعتبر است.");
    }
    const connectionConfig =
      body.connectionConfig && typeof body.connectionConfig === "object"
        ? (body.connectionConfig as Record<string, unknown>)
        : undefined;
    const secrets = Array.isArray(body.secrets)
      ? (body.secrets as Array<{ keyName: string; value: string }>).filter(
          (s) => typeof s.keyName === "string" && typeof s.value === "string",
        )
      : undefined;
    return { name, protocolType, baseUrl, connectionConfig, secrets };
  }
}
