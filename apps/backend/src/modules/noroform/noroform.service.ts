import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  agentModuleTriggers,
  norodataRecords,
  norodataTables,
  noroformSchemas,
  noroformSubmissions,
  tenantMemberships,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { domainEventBus, type FormSubmittedPayload } from "../core/events";
import {
  DEFAULT_CLASSIFICATION,
  parseColumns,
  readColumnsSchema,
  writeColumnsSchema,
} from "../core/column-schema";
import { deriveFormSlug, publicFormUrl } from "../core/public-slug";
import {
  DEFAULT_MULTIMODAL_CONFIG,
  deriveTrackingCode,
  parseFieldsSchema,
  parseFieldsSchemaStrict,
  parseFormStatus,
  parseMultimodalConfig,
  toColumnSchema,
  validateSubmission,
  type CaptureChannel,
  type DigitalReceipt,
  type FormField,
  type FormMultimodalConfig,
  type FormStatus,
} from "./form-fields";
import { findFormTemplate } from "./form-templates";

export interface CreateSchemaBody {
  title: string;
  status: FormStatus;
  fieldsSchema: FormField[];
  multimodalConfig: FormMultimodalConfig;
  linkedTableId?: string | null;
  linkedFlowId?: string | null;
  templateKey?: string;
}

export interface UpdateSchemaBody {
  title?: string;
  status?: FormStatus;
  fieldsSchema?: FormField[];
  multimodalConfig?: Partial<FormMultimodalConfig>;
  linkedTableId?: string | null;
  linkedFlowId?: string | null;
}

export interface SubmitFormBody {
  submissionPayload: Record<string, unknown>;
  captureChannel: CaptureChannel;
}

const CAPTURE_CHANNELS: string[] = ["WEB", "VOICE_AI", "VISION_OCR", "API"];

@Injectable()
export class NoroFormService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  // -------------------------------------------------------------------------
  // Schemas
  // -------------------------------------------------------------------------

  /**
   * Lists form schemas with a `submissionCount` and normalized publication
   * metadata. The count comes from one correlated aggregate (no N+1).
   */
  async listSchemas(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: noroformSchemas.id,
          title: noroformSchemas.title,
          fieldsSchema: noroformSchemas.fieldsSchema,
          validationRules: noroformSchemas.validationRules,
          multimodalConfig: noroformSchemas.multimodalConfig,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
          status: noroformSchemas.status,
          createdAt: noroformSchemas.createdAt,
          // Correlated aggregate for the sidebar counter. Written with explicit
          // qualified identifiers because Drizzle's `sql` template emits bare
          // column names for `.select()` fields, which would make the inner
          // comparison self-referential inside `noroform_schemas`.
          submissionCount: sql<number>`(
            select count(*)::int
            from noroform_submissions s
            where s.schema_id = noroform_schemas.id
              and s.tenant_id = ${ctx.tenantId}
          )`,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.tenantId, ctx.tenantId))
        .orderBy(noroformSchemas.createdAt);

      return rows.map((row) => {
        const config = parseMultimodalConfig(row.multimodalConfig);
        return {
          ...row,
          fieldsSchema: parseFieldsSchema(row.fieldsSchema),
          multimodalConfig: config,
          status: parseFormStatus(row.status),
          formType: config.formType,
          visibility: config.visibility,
          voiceAiEnabled: config.voiceAiEnabled,
          visionOcrEnabled: config.visionOcrEnabled,
          // Slice 11: derived public-gateway address (`/f/<slug>`).
          publicSlug: deriveFormSlug(row.id),
          publicUrl: publicFormUrl(row.id),
          submissionCount: Number(row.submissionCount ?? 0),
        };
      });
    });
  }

  /**
   * Creates a form schema. When `linkedTableId` is omitted a companion
   * `norodata_tables` row is created inside the same transaction — shadow
   * (`is_shadow = true`) for standalone NoroForm tenants and active for tenants
   * that already own NoroData, so a `.norodata` file appears in NoroFile /
   * NoroData with zero data migration.
   */
  async createSchema(ctx: SecurityContext, raw: unknown) {
    const body = this.parseCreateBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const schemaId = randomUUID();
      const linkedTableId = body.linkedTableId ?? (await this.ensureCompanionTable(tx, ctx, body));

      await tx.insert(noroformSchemas).values({
        id: schemaId,
        tenantId: ctx.tenantId,
        createdByMembershipId: ctx.actorMembershipId,
        title: body.title,
        fieldsSchema: body.fieldsSchema,
        validationRules: { version: 1, iranianNativeValidation: true },
        multimodalConfig: body.multimodalConfig,
        linkedTableId,
        linkedFlowId: body.linkedFlowId ?? null,
        status: body.status,
      });

      return this.readSchema(tx, ctx.tenantId, schemaId);
    });
  }

  /** Single schema lookup (deep-linkable `/form/builder/[id]` and `/form/results/[id]`). */
  async getSchema(ctx: SecurityContext, schemaId: string) {
    return this.databaseService.withTenantTransaction(ctx, (tx) =>
      this.readSchema(tx, ctx.tenantId, schemaId),
    );
  }

  /** Updates a schema and auto-syncs its companion table / ON_CAPTURE trigger. */
  async updateSchema(ctx: SecurityContext, schemaId: string, raw: unknown) {
    const body = this.parseUpdateBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [existing] = await tx
        .select({
          id: noroformSchemas.id,
          title: noroformSchemas.title,
          fieldsSchema: noroformSchemas.fieldsSchema,
          multimodalConfig: noroformSchemas.multimodalConfig,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
          status: noroformSchemas.status,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!existing) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const nextTitle = body.title ?? existing.title;
      const currentConfig = parseMultimodalConfig(existing.multimodalConfig);
      const nextConfig: FormMultimodalConfig = body.multimodalConfig
        ? { ...currentConfig, ...body.multimodalConfig }
        : currentConfig;

      const updates: Record<string, unknown> = {
        title: nextTitle,
        status: body.status ?? parseFormStatus(existing.status),
        multimodalConfig: nextConfig,
      };
      if (body.fieldsSchema !== undefined) updates.fieldsSchema = body.fieldsSchema;
      if (body.linkedFlowId !== undefined) updates.linkedFlowId = body.linkedFlowId;
      if (body.linkedTableId !== undefined) updates.linkedTableId = body.linkedTableId;

      await tx.update(noroformSchemas).set(updates).where(eq(noroformSchemas.id, schemaId));

      // Auto-sync companion `.norodata` columns for added/renamed/removed fields.
      const nextFields = body.fieldsSchema ?? parseFieldsSchema(existing.fieldsSchema);
      const targetTableId =
        body.linkedTableId !== undefined ? body.linkedTableId : existing.linkedTableId;

      if (targetTableId) {
        // Preserve the table's organizational classification wrapper
        // (`__classification`) while re-syncing the column definitions, so a
        // form edit never wipes `sensitivityLevel` / `domainCategory` /
        // `aiIndexEnabled` / `aiContextNote` set in the NoroData Studio.
        const [existingTable] = await tx
          .select({ columnsSchema: norodataTables.columnsSchema })
          .from(norodataTables)
          .where(
            and(eq(norodataTables.id, targetTableId), eq(norodataTables.tenantId, ctx.tenantId)),
          )
          .limit(1);

        const { __classification } = readColumnsSchema(existingTable?.columnsSchema);

        await tx
          .update(norodataTables)
          .set({
            columnsSchema: writeColumnsSchema(
              parseColumns(toColumnSchema(nextFields)),
              __classification,
            ) as unknown as unknown[],
            ...(body.title ? { name: body.title.slice(0, 150) } : {}),
          })
          .where(
            and(eq(norodataTables.id, targetTableId), eq(norodataTables.tenantId, ctx.tenantId)),
          );
      } else if (body.fieldsSchema !== undefined) {
        const created = await this.ensureCompanionTable(tx, ctx, {
          title: nextTitle,
          fieldsSchema: nextFields,
        });
        if (created) {
          await tx
            .update(noroformSchemas)
            .set({ linkedTableId: created })
            .where(eq(noroformSchemas.id, schemaId));
        }
      }

      await this.syncOnCaptureTrigger(
        tx,
        ctx,
        schemaId,
        nextConfig.onCaptureAgentMembershipId ?? null,
      );

      return this.readSchema(tx, ctx.tenantId, schemaId);
    });
  }

  // -------------------------------------------------------------------------
  // Submissions & digital receipt
  // -------------------------------------------------------------------------

  /** Paginated submissions for one form, each with its digital tracking code. */
  async listSubmissions(
    ctx: SecurityContext,
    schemaId: string,
    query: { page?: number; limit?: number },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 25));

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [schema] = await tx
        .select({ id: noroformSchemas.id, title: noroformSchemas.title })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const where = and(
        eq(noroformSubmissions.tenantId, ctx.tenantId),
        eq(noroformSubmissions.schemaId, schemaId),
      );

      const [totalRow] = await tx.select({ count: count() }).from(noroformSubmissions).where(where);
      const total = Number(totalRow?.count ?? 0);

      const rows = await tx
        .select({
          id: noroformSubmissions.id,
          payload: noroformSubmissions.submissionPayload,
          captureChannel: noroformSubmissions.captureChannel,
          createdRecordId: noroformSubmissions.createdRecordId,
          spawnedFlowInstanceId: noroformSubmissions.spawnedFlowInstanceId,
          submittedAt: noroformSubmissions.createdAt,
        })
        .from(noroformSubmissions)
        .where(where)
        .orderBy(sql`${noroformSubmissions.createdAt} desc`)
        .limit(limit)
        .offset((page - 1) * limit);

      return {
        formTitle: schema.title,
        items: rows.map((row) => ({
          id: row.id,
          trackingCode: deriveTrackingCode(row.id, row.submittedAt),
          payload: row.payload,
          captureChannel: row.captureChannel,
          createdRecordId: row.createdRecordId,
          spawnedFlowInstanceId: row.spawnedFlowInstanceId,
          submittedAt: row.submittedAt,
        })),
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    });
  }

  /**
   * Validates and stores a submission, then returns the Digital Receipt.
   * Iranian native formats (national ID checksum, mobile, Sheba mod-97) are
   * enforced here; the closed loop (record + flow) still runs through the
   * in-process `form.submitted` event inside this same transaction.
   */
  async submit(ctx: SecurityContext, schemaId: string, raw: unknown): Promise<DigitalReceipt> {
    const body = this.parseSubmitBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [schema] = await tx
        .select({
          id: noroformSchemas.id,
          title: noroformSchemas.title,
          fieldsSchema: noroformSchemas.fieldsSchema,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const fields = parseFieldsSchema(schema.fieldsSchema);
      const { errors, normalized } = validateSubmission(fields, body.submissionPayload);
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
        tenantId: ctx.tenantId,
        schemaId: schema.id,
        submittedByMembershipId: ctx.actorMembershipId,
        submissionPayload: normalized,
        captureChannel: body.captureChannel,
        createdAt: submittedAt,
      });

      // Closed loop: NoroData (record) and NoroFlow (instance/task) react
      // synchronously within this same transaction via the in-process bus.
      const event: { type: "form.submitted"; ctx: SecurityContext; payload: FormSubmittedPayload } = {
        type: "form.submitted",
        ctx,
        payload: {
          submissionId,
          schemaId: schema.id,
          linkedTableId: schema.linkedTableId ?? null,
          linkedFlowId: schema.linkedFlowId ?? null,
          submissionPayload: normalized,
          captureChannel: body.captureChannel,
          submittedByMembershipId: ctx.actorMembershipId,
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
        captureChannel: body.captureChannel,
      };
    });
  }

  // -------------------------------------------------------------------------
  // Publication & results
  // -------------------------------------------------------------------------

  /**
   * Publishes a DRAFT form. `EXTERNAL_PUBLIC` forms get their deterministic
   * public slug (the "external hash") derived from the immutable schema UUID —
   * no tenant IDs are ever exposed.
   */
  async publishSchema(ctx: SecurityContext, schemaId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [existing] = await tx
        .select({
          id: noroformSchemas.id,
          status: noroformSchemas.status,
          multimodalConfig: noroformSchemas.multimodalConfig,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!existing) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const status = parseFormStatus(existing.status);
      if (status === "ARCHIVED") {
        throw new BadRequestException("فرم بایگانی‌شده قابل انتشار نیست.");
      }

      await tx.update(noroformSchemas).set({ status: "PUBLISHED" }).where(eq(noroformSchemas.id, schemaId));

      const config = parseMultimodalConfig(existing.multimodalConfig);
      return {
        id: existing.id,
        status: "PUBLISHED" as const,
        formType: config.formType,
        publicSlug: config.formType === "EXTERNAL_PUBLIC" ? deriveFormSlug(existing.id) : null,
        publicUrl: config.formType === "EXTERNAL_PUBLIC" ? publicFormUrl(existing.id) : null,
      };
    });
  }

  /**
   * Lists records strictly linked to this form — proxied to NoroData through
   * `@noroset/db` table objects (logical `linked_table_id` → `norodata_records`),
   * never through a cross-spoke service import.
   */
  async listResults(
    ctx: SecurityContext,
    schemaId: string,
    query: { page?: number; limit?: number },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 25));

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [schema] = await tx
        .select({ id: noroformSchemas.id, linkedTableId: noroformSchemas.linkedTableId })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      if (!schema.linkedTableId) {
        return { items: [], page, limit, total: 0, totalPages: 0 };
      }

      const where = and(
        eq(norodataRecords.tenantId, ctx.tenantId),
        eq(norodataRecords.tableId, schema.linkedTableId),
      );

      const [totalRow] = await tx.select({ total: count() }).from(norodataRecords).where(where);
      const total = Number(totalRow?.total ?? 0);

      const rows = await tx
        .select({
          id: norodataRecords.id,
          data: norodataRecords.data,
          version: norodataRecords.version,
          createdAt: norodataRecords.createdAt,
          updatedAt: norodataRecords.updatedAt,
        })
        .from(norodataRecords)
        .where(where)
        .orderBy(desc(norodataRecords.createdAt))
        .limit(limit)
        .offset((page - 1) * limit);

      return {
        items: rows.map((r) => ({
          id: r.id,
          data: r.data,
          version: r.version,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  /** Creates the companion `.norodata` table (shadow unless NoroData active). */
  private async ensureCompanionTable(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: { title: string; fieldsSchema: FormField[] },
  ): Promise<string | null> {
    if (input.fieldsSchema.length === 0) return null;

    const [tenant] = await tx
      .select({ activeModules: tenants.activeModules })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId))
      .limit(1);

    const activeModules = Array.isArray(tenant?.activeModules) ? tenant.activeModules : [];
    const isShadow = !activeModules.includes("NORODATA");

    const tableId = randomUUID();
    await tx.insert(norodataTables).values({
      id: tableId,
      tenantId: ctx.tenantId,
      createdByMembershipId: ctx.actorMembershipId,
      name: input.title.slice(0, 150),
      // Wrapper shape with the classification header, so a form-created table
      // is immediately classifiable / AI-ready in the NoroData Studio.
      columnsSchema: writeColumnsSchema(
        parseColumns(toColumnSchema(input.fieldsSchema)),
        DEFAULT_CLASSIFICATION,
      ) as unknown as unknown[],
      viewsConfig: [],
      isShadow,
      visibilityScope: "*",
    });

    return tableId;
  }

  /** Upserts the `ON_CAPTURE` agent trigger binding for a form. */
  private async syncOnCaptureTrigger(
    tx: DbTransaction,
    ctx: SecurityContext,
    schemaId: string,
    agentMembershipId: string | null,
  ): Promise<void> {
    await tx
      .update(agentModuleTriggers)
      .set({ isActive: false })
      .where(
        and(
          eq(agentModuleTriggers.tenantId, ctx.tenantId),
          eq(agentModuleTriggers.targetModule, "NOROFORM"),
          eq(agentModuleTriggers.targetEntityId, schemaId),
        ),
      );

    if (!agentMembershipId) return;

    const [agent] = await tx
      .select({ id: tenantMemberships.id })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.id, agentMembershipId),
          eq(tenantMemberships.tenantId, ctx.tenantId),
          eq(tenantMemberships.memberType, "AI_AGENT"),
        ),
      )
      .limit(1);
    if (!agent) throw new BadRequestException("ایجنت انتخاب‌شده برای این فضای کاری معتبر نیست.");

    await tx.insert(agentModuleTriggers).values({
      id: randomUUID(),
      tenantId: ctx.tenantId,
      agentMembershipId: agent.id,
      targetModule: "NOROFORM",
      targetEntityId: schemaId,
      triggerEvent: "ON_CAPTURE",
      executionMode: "EMPLOYEE_BOUNDED",
      isActive: true,
    });
  }

  private async readSchema(tx: DbTransaction, tenantId: string, schemaId: string) {
    const [row] = await tx
      .select({
        id: noroformSchemas.id,
        title: noroformSchemas.title,
        fieldsSchema: noroformSchemas.fieldsSchema,
        validationRules: noroformSchemas.validationRules,
        multimodalConfig: noroformSchemas.multimodalConfig,
        linkedTableId: noroformSchemas.linkedTableId,
        linkedFlowId: noroformSchemas.linkedFlowId,
        status: noroformSchemas.status,
        createdAt: noroformSchemas.createdAt,
      })
      .from(noroformSchemas)
      .where(and(eq(noroformSchemas.id, schemaId), eq(noroformSchemas.tenantId, tenantId)))
      .limit(1);
    if (!row) throw new NotFoundException("فرم موردنظر یافت نشد.");

    const config = parseMultimodalConfig(row.multimodalConfig);
    let linkedTableIsShadow: boolean | null = null;
    if (row.linkedTableId) {
      const [table] = await tx
        .select({ isShadow: norodataTables.isShadow })
        .from(norodataTables)
        .where(eq(norodataTables.id, row.linkedTableId))
        .limit(1);
      linkedTableIsShadow = table?.isShadow ?? null;
    }

    return {
      ...row,
      fieldsSchema: parseFieldsSchema(row.fieldsSchema),
      multimodalConfig: config,
      status: parseFormStatus(row.status),
      formType: config.formType,
      visibility: config.visibility,
      voiceAiEnabled: config.voiceAiEnabled,
      visionOcrEnabled: config.visionOcrEnabled,
      linkedTableIsShadow,
      // Slice 11: the deterministic public-gateway address for this form.
      publicSlug: deriveFormSlug(row.id),
      publicUrl: publicFormUrl(row.id),
      submissionCount: 0,
    };
  }

  private parseCreateBody(raw: unknown): CreateSchemaBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const template =
      typeof body.templateKey === "string" ? findFormTemplate(body.templateKey) : undefined;
    if (typeof body.templateKey === "string" && !template) {
      throw new BadRequestException("قالب انتخاب‌شده یافت نشد.");
    }

    const title = (typeof body.title === "string" && body.title.trim()) || template?.title || "";
    if (!title) throw new BadRequestException("عنوان فرم لازم است.");

    const fieldsSource = body.fieldsSchema !== undefined ? body.fieldsSchema : template?.fields;
    const { fields, error } = parseFieldsSchemaStrict(fieldsSource);
    if (error) throw new BadRequestException(error);

    const status = body.status === undefined ? "DRAFT" : parseFormStatus(body.status);
    const config = parseMultimodalConfig(
      body.multimodalConfig !== undefined ? body.multimodalConfig : DEFAULT_MULTIMODAL_CONFIG,
    );
    if (body.multimodalConfig === undefined && template) config.description = template.description;

    return {
      title: title.slice(0, 200),
      status,
      fieldsSchema: fields,
      multimodalConfig: config,
      linkedTableId:
        typeof body.linkedTableId === "string"
          ? body.linkedTableId
          : body.linkedTableId === null
            ? null
            : undefined,
      linkedFlowId:
        typeof body.linkedFlowId === "string"
          ? body.linkedFlowId
          : body.linkedFlowId === null
            ? null
            : undefined,
      templateKey: template?.key,
    };
  }

  private parseUpdateBody(raw: unknown): UpdateSchemaBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const result: UpdateSchemaBody = {};

    if (typeof body.title === "string") {
      const title = body.title.trim();
      if (!title) throw new BadRequestException("عنوان فرم نمی‌تواند خالی باشد.");
      result.title = title.slice(0, 200);
    }
    if (body.status !== undefined) result.status = parseFormStatus(body.status);
    if (body.linkedFlowId !== undefined) {
      result.linkedFlowId = typeof body.linkedFlowId === "string" ? body.linkedFlowId : null;
    }
    if (body.linkedTableId !== undefined) {
      result.linkedTableId = typeof body.linkedTableId === "string" ? body.linkedTableId : null;
    }
    if (body.fieldsSchema !== undefined) {
      const { fields, error } = parseFieldsSchemaStrict(body.fieldsSchema);
      if (error) throw new BadRequestException(error);
      result.fieldsSchema = fields;
    }
    if (body.multimodalConfig !== undefined && typeof body.multimodalConfig === "object") {
      result.multimodalConfig = parseMultimodalConfig(body.multimodalConfig as Record<string, unknown>);
    }

    return result;
  }

  private parseSubmitBody(raw: unknown): SubmitFormBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const submissionPayload =
      body.submissionPayload && typeof body.submissionPayload === "object"
        ? (body.submissionPayload as Record<string, unknown>)
        : null;
    if (!submissionPayload) throw new BadRequestException("محتوای فرم (submissionPayload) لازم است.");

    const captureChannel: CaptureChannel =
      typeof body.captureChannel === "string" && CAPTURE_CHANNELS.includes(body.captureChannel)
        ? (body.captureChannel as CaptureChannel)
        : "WEB";

    return { submissionPayload, captureChannel };
  }
}

