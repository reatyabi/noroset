import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  noroformSchemas,
  noroformSubmissions,
  norolinkEndpoints,
  norolinkLogs,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import {
  domainEventBus,
  type FormSubmittedPayload,
  type RecordCreatedPayload,
} from "../core/events";
import { deriveFormSlug, isValidFormSlug, publicFormUrl } from "../core/public-slug";
import {
  deriveTrackingCode,
  parseFieldsSchema,
  parseMultimodalConfig,
  validateSubmission,
  type DigitalReceipt,
} from "../core/form-fields";
import {
  HTTP_METHODS,
  findEndpoint,
  findWebhook,
  parseNoroLinkConfig,
  writeNoroLinkConfig,
  type HttpMethod,
  type NoroLinkConfig,
  type NoroLinkEndpointConfig,
  type NoroLinkProtocol,
  type NoroLinkWebhookConfig,
} from "../core/integration-config";
import {
  listNoroLinkSecretPreviews,
  resolveNoroLinkSecret,
  secretMapKey,
  writeSecretMap,
} from "../core/secret-vault";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

type ProtocolType = NoroLinkProtocol;

export interface CreateEndpointBody {
  name: string;
  protocolType: ProtocolType;
  baseUrl: string;
  connectionConfig?: Record<string, unknown>;
  secrets?: Array<{ keyName: string; value: string; headerName?: string }>;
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

      // Pillar 1: third-party secrets are MERGED with the LLM keys into the
      // single `ai_tenant_settings.encrypted_byok_key` blob (pgcrypto) — they
      // are never written to JSONB and never to a new table.
      if (body.secrets && body.secrets.length > 0) {
        const patch: Record<string, string | null> = {};
        for (const secret of body.secrets) {
          patch[secretMapKey(id, secret.keyName)] = secret.value;
        }
        await writeSecretMap(tx, ctx.tenantId, patch);
      }

      // Pillar 2: the non-secret endpoint definition rides in
      // `tenants.branding_tokens.norolink.endpoints[]`.
      const { config, branding } = await this.readBrandingConfig(tx, ctx.tenantId);
      const endpointConfig: NoroLinkEndpointConfig = {
        id,
        name: body.name,
        protocolType: body.protocolType,
        baseUrl: body.baseUrl,
        method: (body.connectionConfig?.method as HttpMethod) ?? "POST",
        headerNames: body.connectionConfig?.headerNames
          ? (body.connectionConfig.headerNames as string[])
          : [],
        secretRefs: (body.secrets ?? []).map((secret) => secret.keyName),
        secretHeaders: (body.secrets ?? []).map(
          (secret) => secret.headerName ?? "Authorization",
        ),
        timeoutMs: 10_000,
        enabled: true,
      };
      await this.writeBrandingConfig(tx, ctx.tenantId, branding, {
        ...config,
        endpoints: [...config.endpoints.filter((entry) => entry.id !== id), endpointConfig],
      });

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
      const { branding, config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const next: NoroLinkConfig = {
        ...config,
        ...(bio !== undefined ? { bio } : {}),
        ...(links !== undefined ? { links } : {}),
      };
      await this.writeBrandingConfig(tx, ctx.tenantId, branding, next);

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
      ? (body.secrets as Array<{ keyName: string; value: string; headerName?: string }>).filter(
          (s) => typeof s.keyName === "string" && typeof s.value === "string",
        )
      : undefined;
    return { name, protocolType, baseUrl, connectionConfig, secrets };
  }

  // -------------------------------------------------------------------------
  // branding_tokens.norolink read/write helpers (shared by every Pillar-2 API)
  // -------------------------------------------------------------------------

  /** Reads `tenants.branding_tokens` + its parsed `norolink` object. */
  private async readBrandingConfig(
    tx: DbTransaction,
    tenantId: string,
  ): Promise<{ branding: Record<string, unknown>; config: NoroLinkConfig }> {
    const [tenant] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    if (!tenant) throw new NotFoundException("فضای کاری یافت نشد.");

    const branding = (tenant.brandingTokens ?? {}) as Record<string, unknown>;
    return { branding, config: parseNoroLinkConfig(branding.norolink) };
  }

  /** Persists the `norolink` object back into `branding_tokens` (no secrets). */
  private async writeBrandingConfig(
    tx: DbTransaction,
    tenantId: string,
    branding: Record<string, unknown>,
    config: NoroLinkConfig,
  ): Promise<void> {
    await tx
      .update(tenants)
      .set({ brandingTokens: { ...branding, norolink: writeNoroLinkConfig(config) } })
      .where(eq(tenants.id, tenantId));
  }

  // -------------------------------------------------------------------------
  // NoroLink Studio — endpoint & webhook management (Pillar 4 backend)
  // -------------------------------------------------------------------------

  /** Endpoints with their secret NAMES + masked previews (never values). */
  async listStudio(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const { config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const endpoints = await Promise.all(
        config.endpoints.map(async (endpoint) => ({
          ...endpoint,
          secrets: await listNoroLinkSecretPreviews(tx, ctx.tenantId, endpoint.id),
        })),
      );
      return { endpoints, webhooks: config.webhooks };
    });
  }

  /** Upserts one outbound endpoint definition (config only, plus new secrets). */
  async saveEndpoint(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const id = typeof body.id === "string" && body.id ? body.id : randomUUID();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
    if (!name) throw new BadRequestException("نام اتصال لازم است.");
    if (!baseUrl) throw new BadRequestException("آدرس پایه (baseUrl) لازم است.");

    const protocolType = body.protocolType as ProtocolType;
    if (!["REST_API", "WEBHOOK", "MCP_SERVER", "IRAN_ACCOUNTING"].includes(protocolType)) {
      throw new BadRequestException("نوع پروتکل نامعتبر است.");
    }

    const method = HTTP_METHODS.includes(body.method as HttpMethod)
      ? (body.method as HttpMethod)
      : "POST";
    const headerNames = Array.isArray(body.headerNames)
      ? (body.headerNames as unknown[]).filter((h): h is string => typeof h === "string")
      : [];
    const secrets = Array.isArray(body.secrets)
      ? (body.secrets as Array<{ keyName: string; value: string; headerName?: string }>).filter(
          (s) => typeof s.keyName === "string" && typeof s.value === "string" && s.value !== "",
        )
      : [];

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      // `norolink_endpoints` stays the canonical row (legacy readers rely on it).
      const [existing] = await tx
        .select({ id: norolinkEndpoints.id })
        .from(norolinkEndpoints)
        .where(and(eq(norolinkEndpoints.id, id), eq(norolinkEndpoints.tenantId, ctx.tenantId)))
        .limit(1);

      if (existing) {
        await tx
          .update(norolinkEndpoints)
          .set({ name, protocolType, baseUrl })
          .where(eq(norolinkEndpoints.id, id));
      } else {
        await tx.insert(norolinkEndpoints).values({
          id,
          tenantId: ctx.tenantId,
          name,
          protocolType,
          baseUrl,
          connectionConfig: {},
          status: "ACTIVE",
        });
      }

      if (secrets.length > 0) {
        const patch: Record<string, string | null> = {};
        for (const secret of secrets) patch[secretMapKey(id, secret.keyName)] = secret.value;
        await writeSecretMap(tx, ctx.tenantId, patch);
      }

      const { branding, config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const previous = findEndpoint(config, id);
      const existingRefs = previous?.secretRefs ?? [];
      const incomingRefs = secrets.map((secret) => secret.keyName);

      const endpointConfig: NoroLinkEndpointConfig = {
        id,
        name,
        protocolType,
        baseUrl,
        method,
        headerNames,
        secretRefs: [...new Set([...existingRefs, ...incomingRefs])],
        secretHeaders: [
          ...(previous?.secretHeaders ?? []),
          ...secrets.map((secret) => secret.headerName ?? "Authorization"),
        ],
        timeoutMs: previous?.timeoutMs ?? 10_000,
        enabled: body.enabled !== false,
      };

      await this.writeBrandingConfig(tx, ctx.tenantId, branding, {
        ...config,
        endpoints: [...config.endpoints.filter((entry) => entry.id !== id), endpointConfig],
      });

      return { endpointId: id };
    });
  }

  /** Deletes an endpoint definition AND its vault secrets (rotating the blob). */
  async deleteEndpoint(ctx: SecurityContext, endpointId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const { branding, config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const target = findEndpoint(config, endpointId);

      await tx
        .delete(norolinkEndpoints)
        .where(and(eq(norolinkEndpoints.id, endpointId), eq(norolinkEndpoints.tenantId, ctx.tenantId)));

      if (target && target.secretRefs.length > 0) {
        const patch: Record<string, string | null> = {};
        for (const ref of target.secretRefs) patch[secretMapKey(endpointId, ref)] = null;
        await writeSecretMap(tx, ctx.tenantId, patch);
      }

      await this.writeBrandingConfig(tx, ctx.tenantId, branding, {
        ...config,
        endpoints: config.endpoints.filter((entry) => entry.id !== endpointId),
        webhooks: config.webhooks.filter((hook) => hook.targetFormId !== endpointId),
      });

      return { deleted: true };
    });
  }

  /** Upserts one inbound webhook definition (HMAC secret stored in the vault). */
  async saveWebhook(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const targetFormId = typeof body.targetFormId === "string" ? body.targetFormId : "";
    if (!targetFormId) throw new BadRequestException("فرم مقصد وبهوک لازم است.");

    const hookKey =
      typeof body.hookKey === "string" && body.hookKey
        ? body.hookKey.replace(/[^a-zA-Z0-9_-]/g, "")
        : `wh_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const hmacSecretRef =
      typeof body.hmacSecretRef === "string" && body.hmacSecretRef ? body.hmacSecretRef : null;
    const hmacSecretValue =
      typeof body.hmacSecretValue === "string" && body.hmacSecretValue
        ? body.hmacSecretValue
        : null;
    const methods: HttpMethod[] = Array.isArray(body.methods)
      ? (body.methods as unknown[])
          .map((m) => (typeof m === "string" ? m.toUpperCase() : ""))
          .filter((m): m is HttpMethod => HTTP_METHODS.includes(m as HttpMethod))
      : ["POST"];

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      // Verify the target form belongs to this tenant before wiring a hook.
      const [form] = await tx
        .select({ id: noroformSchemas.id })
        .from(noroformSchemas)
        .where(
          and(eq(noroformSchemas.id, targetFormId), eq(noroformSchemas.tenantId, ctx.tenantId)),
        )
        .limit(1);
      if (!form) throw new NotFoundException("فرم مقصد یافت نشد.");

      if (hmacSecretRef && hmacSecretValue) {
        await writeSecretMap(tx, ctx.tenantId, { [secretMapKey(hookKey, hmacSecretRef)]: hmacSecretValue });
      }

      const { branding, config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const webhook: NoroLinkWebhookConfig = {
        hookKey,
        label: typeof body.label === "string" && body.label ? body.label : "وبهوک ورودی",
        targetFormId,
        methods: [...new Set(methods)],
        hmacSecretRef,
        signatureHeader:
          typeof body.signatureHeader === "string" && body.signatureHeader
            ? body.signatureHeader
            : "x-noroset-signature",
        enabled: body.enabled !== false,
      };

      await this.writeBrandingConfig(tx, ctx.tenantId, branding, {
        ...config,
        webhooks: [...config.webhooks.filter((entry) => entry.hookKey !== hookKey), webhook],
      });

      return { hookKey };
    });
  }

  /** Removes a webhook + its HMAC secret. */
  async deleteWebhook(ctx: SecurityContext, hookKey: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const { branding, config } = await this.readBrandingConfig(tx, ctx.tenantId);
      const target = findWebhook(config, hookKey);

      if (target?.hmacSecretRef) {
        await writeSecretMap(tx, ctx.tenantId, {
          [secretMapKey(hookKey, target.hmacSecretRef)]: null,
        });
      }

      await this.writeBrandingConfig(tx, ctx.tenantId, branding, {
        ...config,
        webhooks: config.webhooks.filter((entry) => entry.hookKey !== hookKey),
      });

      return { deleted: true };
    });
  }

  // -------------------------------------------------------------------------
  // Public Form Gateway (Pillar 2) — zero-auth, slug-addressed submissions.
  // -------------------------------------------------------------------------

  /**
   * Resolves a derived form slug to its tenant + schema. The slug is
   * deterministic (`deriveFormSlug(schemaId)`), so resolution scans the
   * tenant's schemas and compares derived slugs — no slug column, no drift.
   */
  private async resolveFormBySlug(slug: string) {
    if (!isValidFormSlug(slug)) throw new NotFoundException("فرم موردنظر یافت نشد.");

    // Slug is derived from an immutable UUID, so it is globally unique; a
    // cross-tenant scan is therefore safe and needs no tenant hint.
    const rows = await this.db
      .select({
        tenantId: noroformSchemas.tenantId,
        id: noroformSchemas.id,
      })
      .from(noroformSchemas);

    const match = rows.find((row) => deriveFormSlug(row.id) === slug);
    if (!match) throw new NotFoundException("فرم موردنظر یافت نشد.");
    return match;
  }

  /** Public, zero-auth projection of a published form (never exposes internals). */
  async getPublicForm(slug: string) {
    const { tenantId, id } = await this.resolveFormBySlug(slug);

    return this.databaseService.withTenantTransaction(
      { tenantId, actorMembershipId: ZERO_UUID },
      async (tx) => {
        const [schema] = await tx
          .select({
            id: noroformSchemas.id,
            title: noroformSchemas.title,
            fieldsSchema: noroformSchemas.fieldsSchema,
            multimodalConfig: noroformSchemas.multimodalConfig,
            status: noroformSchemas.status,
          })
          .from(noroformSchemas)
          .where(eq(noroformSchemas.id, id))
          .limit(1);
        if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

        const config = parseMultimodalConfig(schema.multimodalConfig);
        if (schema.status !== "PUBLISHED" || config.visibility === "INTERNAL") {
          throw new NotFoundException("این فرم در دسترس عمومی نیست.");
        }

        const [tenant] = await tx
          .select({ name: tenants.name, slug: tenants.slug, brandingTokens: tenants.brandingTokens })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1);

        return {
          slug,
          formId: schema.id,
          title: schema.title,
          fieldsSchema: parseFieldsSchema(schema.fieldsSchema),
          voiceAiEnabled: config.voiceAiEnabled,
          visionOcrEnabled: config.visionOcrEnabled,
          description: config.description ?? null,
          tenant: {
            name: tenant?.name ?? "",
            slug: tenant?.slug ?? "",
            brandingTokens: (tenant?.brandingTokens ?? {}) as Record<string, unknown>,
          },
        };
      },
    );
  }


  /**
   * Zero-auth submission through the public gateway. Validates against the
   * form's JSON schema, stores the submission, and dispatches `form.submitted`
   * (which fans out to NoroData `record.created` and the NoroFlow engine).
   */
  async submitPublicFormBySlug(slug: string, raw: unknown): Promise<DigitalReceipt> {
    const { tenantId, id } = await this.resolveFormBySlug(slug);
    return this.persistPublicSubmission(tenantId, id, raw);
  }

  /**
   * Zero-auth inbound webhook. `hookKey` maps to a
   * `branding_tokens.norolink.webhooks[]` entry whose `targetFormId` is the
   * form whose JSON schema validates the payload.
   */
  async receiveWebhook(
    tenantSlug: string,
    hookKey: string,
    method: string,
    headers: Record<string, string>,
    raw: unknown,
  ) {
    const [tenant] = await this.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, tenantSlug))
      .limit(1);
    if (!tenant) throw new NotFoundException("سازمان موردنظر یافت نشد.");

    return this.databaseService.withTenantTransaction(
      { tenantId: tenant.id, actorMembershipId: ZERO_UUID },
      async (tx) => {
        const { config } = await this.readBrandingConfig(tx, tenant.id);
        const webhook = findWebhook(config, hookKey);
        if (!webhook || !webhook.enabled) throw new NotFoundException("وبهوک یافت نشد.");

        const normalizedMethod = method.toUpperCase() as HttpMethod;
        if (!webhook.methods.includes(normalizedMethod)) {
          throw new BadRequestException("متد درخواست برای این وبهوک مجاز نیست.");
        }

        // Optional HMAC verification: the signing secret lives in the vault.
        if (webhook.hmacSecretRef) {
          const secret = await resolveNoroLinkSecret(tx, tenant.id, hookKey, webhook.hmacSecretRef);
          if (secret) {
            const provided = headers[webhook.signatureHeader.toLowerCase()] ?? "";
            const expected = createHmac("sha256", secret)
              .update(JSON.stringify(raw ?? {}))
              .digest("hex");
            if (!safeEqual(provided, expected)) {
              throw new BadRequestException("امضای وبهوک نامعتبر است.");
            }
          }
        }

        const receipt = await this.persistPublicSubmission(
          tenant.id,
          webhook.targetFormId,
          raw,
          tx,
        );

        return { ...receipt, hookKey };
      },
    );
  }

  /** Public share link (derived slug + URL) for the Form Builder share box. */
  publicFormLink(schemaId: string) {
    return { slug: deriveFormSlug(schemaId), url: publicFormUrl(schemaId) };
  }

  /**
   * Shared zero-auth submission writer. Runs on the caller's `tx` when one is
   * supplied so the webhook path stays inside its own transaction.
   */
  private async persistPublicSubmission(
    tenantId: string,
    schemaId: string,
    raw: unknown,
    existingTx?: DbTransaction,
  ): Promise<DigitalReceipt> {
    const run = async (tx: DbTransaction): Promise<DigitalReceipt> => {
      const [schema] = await tx
        .select({
          id: noroformSchemas.id,
          title: noroformSchemas.title,
          fieldsSchema: noroformSchemas.fieldsSchema,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
          multimodalConfig: noroformSchemas.multimodalConfig,
          status: noroformSchemas.status,
          createdByMembershipId: noroformSchemas.createdByMembershipId,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const config = parseMultimodalConfig(schema.multimodalConfig);
      if (schema.status !== "PUBLISHED" || config.visibility === "INTERNAL") {
        throw new NotFoundException("این فرم در دسترس عمومی نیست.");
      }

      const body = (raw ?? {}) as Record<string, unknown>;
      const payload =
        body.submissionPayload && typeof body.submissionPayload === "object"
          ? (body.submissionPayload as Record<string, unknown>)
          : body;

      const fields = parseFieldsSchema(schema.fieldsSchema);
      const { errors, normalized } = validateSubmission(fields, payload);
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
        tenantId,
        schemaId: schema.id,
        submittedByMembershipId: null,
        submissionPayload: normalized,
        captureChannel: "API",
        createdAt: submittedAt,
      });

      const ctx: SecurityContext = { tenantId, actorMembershipId: schema.createdByMembershipId };
      const event: { type: "form.submitted"; ctx: SecurityContext; payload: FormSubmittedPayload } =
        {
          type: "form.submitted",
          ctx,
          payload: {
            submissionId,
            schemaId: schema.id,
            linkedTableId: schema.linkedTableId ?? null,
            linkedFlowId: schema.linkedFlowId ?? null,
            submissionPayload: normalized,
            captureChannel: "API",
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
        captureChannel: "API",
      };
    };

    if (existingTx) return run(existingTx);
    return this.databaseService.withTenantTransaction(
      { tenantId, actorMembershipId: ZERO_UUID },
      (tx) => run(tx),
    );
  }
}

/** Constant-time string comparison for webhook signatures. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}


