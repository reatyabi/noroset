import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  agentModuleTriggers,
  aiKnowledgeChunks,
  norodataRecords,
  norodataTables,
  noroformSchemas,
  noroformSubmissions,
  tenantMemberships,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { placeholderEmbedding } from "../../common/embeddings";
import { DatabaseService } from "../../database/database.service";
import {
  effectiveClearance,
  isSensitivityVisible,
  sensitivityVisibilityScope,
  visibleSensitivityLevels,
  type SensitivityLevel,
} from "../core/clearance";
import { domainEventBus, type FormSubmittedPayload, type RecordCreatedPayload, type RecordMutatedPayload, type RecordStatusUpdatedPayload } from "../core/events";
import { csvRowsToRecords, parseCsv, recordsToCsv } from "./norodata-ai.engine";
import {
  classificationOf,
  explicitClassification,
  parseClassification,
  parseColumns,
  readColumnsSchema,
  writeColumnsSchema,
  type NoroDataColumn,
  type TableClassification,
} from "./schema";
import {
  readRecordLinks,
  readRecordValues,
  withRecordLinks,
  type RecordLink,
  type RecordLinkType,
} from "./record-links";
import { findTableTemplate, TABLE_TEMPLATES, templateColumnsSchema } from "./table-templates";

interface TableRow {
  id: string;
  name: string;
  columnsSchema: unknown;
  classification: TableClassification;
  columns: NoroDataColumn[];
  isShadow: boolean;
}

@Injectable()
export class NoroDataService {
  constructor(private readonly databaseService: DatabaseService) {
    domainEventBus.register("form.submitted", async (event, tx) => {
      const payload = event.payload as FormSubmittedPayload;
      if (!payload.linkedTableId) return;

      const recordId = randomUUID();
      await tx.insert(norodataRecords).values({
        id: recordId,
        tenantId: event.ctx.tenantId,
        tableId: payload.linkedTableId,
        updatedByMembershipId: payload.submittedByMembershipId,
        sourceSubmissionId: payload.submissionId,
        data: payload.submissionPayload,
        version: 1,
      });
      await tx
        .update(noroformSubmissions)
        .set({ createdRecordId: recordId })
        .where(eq(noroformSubmissions.id, payload.submissionId));

      // Live AI knowledge grounding for AI-enabled tables.
      await this.syncKnowledgeChunk(tx, event.ctx.tenantId, payload.linkedTableId, recordId);

      // Slice 11, Pillar 2: a brand-new row is announced separately from later
      // edits so public-gateway automations can fire on creation only.
      await domainEventBus.dispatch(
        {
          type: "record.created",
          ctx: event.ctx,
          payload: {
            recordId,
            tableId: payload.linkedTableId,
            sourceSubmissionId: payload.submissionId,
            data: payload.submissionPayload,
          } satisfies RecordCreatedPayload,
        },
        tx,
      );

      await domainEventBus.dispatch(
        {
          type: "record.mutated",
          ctx: event.ctx,
          payload: {
            recordId,
            tableId: payload.linkedTableId,
            sourceSubmissionId: payload.submissionId,
            version: 1,
            data: payload.submissionPayload,
          } satisfies RecordMutatedPayload,
        },
        tx,
      );
    });

    /**
     * Inbound command from NoroFlow (`record.status_updated`): patches the
     * bound entity's status field in `norodata_records.data` so a workflow stage
     * transition is reflected on the `NoroData` row.
     *
     * Runs on the CALLER's transaction via the in-process bus — NoroFlow never
     * imports this module, and no cross-spoke FK exists (ARCHITECTURE §6.3).
     */
    domainEventBus.register("record.status_updated", async (event, tx) => {
      const payload = event.payload as RecordStatusUpdatedPayload;
      const [record] = await tx
        .select({ data: norodataRecords.data, version: norodataRecords.version })
        .from(norodataRecords)
        .where(
          and(
            eq(norodataRecords.id, payload.recordId),
            eq(norodataRecords.tableId, payload.tableId),
          ),
        )
        .limit(1);
      if (!record) return;

      const current = readRecordValues(record.data);
      await tx
        .update(norodataRecords)
        .set({
          data: { ...current, [payload.statusField]: payload.statusValue },
          version: record.version + 1,
          updatedByMembershipId: payload.actorMembershipId,
          updatedAt: new Date(),
        })
        .where(eq(norodataRecords.id, payload.recordId));
    });
  }

  private get db() {
    return this.databaseService.db;
  }


  /** Clearance-aware table list, enriched with unwrapped classification. */
  async listTables(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);

      const rows = await tx
        .select({
          id: norodataTables.id,
          name: norodataTables.name,
          columnsSchema: norodataTables.columnsSchema,
          viewsConfig: norodataTables.viewsConfig,
          isShadow: norodataTables.isShadow,
          visibilityScope: norodataTables.visibilityScope,
          createdAt: norodataTables.createdAt,
        })
        .from(norodataTables)
        .where(eq(norodataTables.tenantId, ctx.tenantId))
        .orderBy(norodataTables.createdAt);

      return rows
        .map((row) => this.decorateTable(row))
        .filter((row) => isSensitivityVisible(clearance, row.sensitivityLevel));
    });
  }

  /** Table templates + the caller's effective clearance (dialog bootstrap). */
  async listTemplates(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      return {
        clearance,
        templates: TABLE_TEMPLATES.map((template) => ({
          key: template.key,
          title: template.title,
          description: template.description,
          classification: template.classification,
          columnCount: template.columns.length,
        })),
      };
    });
  }

  /**
   * Creates an ACTIVE (non-shadow) table from scratch, from one of the 4
   * business templates, or from an AI-generated definition.
   */
  async createTable(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const templateKey = typeof body.templateKey === "string" ? body.templateKey : null;
    const template = templateKey ? findTableTemplate(templateKey) : undefined;
    if (templateKey && !template) throw new BadRequestException("قالب انتخاب‌شده یافت نشد.");

    const columns = template ? template.columns : parseColumns(body.columns ?? body.columnsSchema);
    if (columns.length === 0) {
      throw new BadRequestException("برای ساخت جدول، حداقل یک ستون لازم است.");
    }

    const rawName =
      typeof body.name === "string" && body.name.trim() ? body.name.trim() : (template?.title ?? "");
    const name = (rawName || "جدول بدون نام").slice(0, 150);

    const classification = this.mergeClassification(
      template?.classification,
      {
        ...explicitClassification(body.classification),
        ...explicitClassification(body),
      },
    );

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      if (!isSensitivityVisible(clearance, classification.sensitivityLevel)) {
        throw new ForbiddenException(
          "سطح طبقه‌بندی انتخابی بالاتر از دسترسی شماست و امکان ساخت این جدول وجود ندارد.",
        );
      }

      const id = randomUUID();
      await tx.insert(norodataTables).values({
        id,
        tenantId: ctx.tenantId,
        createdByMembershipId: ctx.actorMembershipId,
        name,
        columnsSchema: writeColumnsSchema(columns, classification) as unknown as unknown[],
        viewsConfig: [],
        isShadow: false,
        visibilityScope: "*",
      });

      await this.syncOnMutateTrigger(tx, ctx, id, body.onMutateAgentMembershipId);

      return {
        tableId: id,
        name,
        columns,
        ...classification,
        aiReady: classification.aiIndexEnabled,
      };
    });
  }

  /** Updates name, classification, columns and the `ON_MUTATE` agent trigger. */
  async updateTable(ctx: SecurityContext, tableId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      if (table.isShadow) {
        throw new ConflictException(
          "این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.",
        );
      }

      const clearance = await this.resolveClearance(tx, ctx);
      if (!isSensitivityVisible(clearance, table.classification.sensitivityLevel)) {
        throw new ForbiddenException("دسترسی کافی برای ویرایش این جدول طبقه‌بندی‌شده وجود ندارد.");
      }

      const incoming = explicitClassification(body.classification ?? body);
      const nextClassification = this.mergeClassification(table.classification, {
        sensitivityLevel:
          typeof body.sensitivityLevel === "string"
            ? parseClassification({ sensitivityLevel: body.sensitivityLevel }).sensitivityLevel
            : incoming.sensitivityLevel,
        domainCategory:
          typeof body.domainCategory === "string"
            ? parseClassification({ domainCategory: body.domainCategory }).domainCategory
            : incoming.domainCategory,
        aiIndexEnabled:
          typeof body.aiIndexEnabled === "boolean" ? body.aiIndexEnabled : incoming.aiIndexEnabled,
        aiContextNote:
          typeof body.aiContextNote === "string"
            ? body.aiContextNote.slice(0, 2000)
            : incoming.aiContextNote,
      });

      if (!isSensitivityVisible(clearance, nextClassification.sensitivityLevel)) {
        throw new ForbiddenException("سطح طبقه‌بندی جدید بالاتر از دسترسی شماست.");
      }

      const nextColumns =
        body.columns !== undefined || body.columnsSchema !== undefined
          ? parseColumns(body.columns ?? body.columnsSchema)
          : table.columns;
      if (nextColumns.length === 0) {
        throw new BadRequestException("جدول باید حداقل یک ستون داشته باشد.");
      }

      await tx
        .update(norodataTables)
        .set({
          ...(typeof body.name === "string" && body.name.trim()
            ? { name: body.name.trim().slice(0, 150) }
            : {}),
          columnsSchema: writeColumnsSchema(nextColumns, nextClassification) as unknown as unknown[],
        })
        .where(and(eq(norodataTables.id, tableId), eq(norodataTables.tenantId, ctx.tenantId)));

      await this.syncOnMutateTrigger(
        tx,
        ctx,
        tableId,
        body.onMutateAgentMembershipId === undefined ? undefined : body.onMutateAgentMembershipId,
      );

      // Turning AI indexing off must purge the grounded knowledge chunks.
      if (!nextClassification.aiIndexEnabled) {
        await tx
          .delete(aiKnowledgeChunks)
          .where(
            and(
              eq(aiKnowledgeChunks.tenantId, ctx.tenantId),
              eq(aiKnowledgeChunks.sourceModule, "NORODATA"),
              eq(aiKnowledgeChunks.sourceEntityId, tableId),
            ),
          );
      }

      return {
        tableId,
        columns: nextColumns,
        ...nextClassification,
        aiReady: nextClassification.aiIndexEnabled,
      };
    });
  }

  /** Records for a table, gated by the caller's `data_sensitivity_clearance`. */
  async listRecords(ctx: SecurityContext, tableId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      const clearance = await this.requireTableClearance(tx, ctx, table);

      const rows = await tx
        .select({
          id: norodataRecords.id,
          tableId: norodataRecords.tableId,
          sourceSubmissionId: norodataRecords.sourceSubmissionId,
          data: norodataRecords.data,
          version: norodataRecords.version,
          createdAt: norodataRecords.createdAt,
          updatedAt: norodataRecords.updatedAt,
        })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId))
        .orderBy(desc(norodataRecords.createdAt));

      return {
        table: {
          id: table.id,
          name: table.name,
          columns: table.columns,
          isShadow: table.isShadow,
          ...table.classification,
          aiReady: table.classification.aiIndexEnabled,
        },
        clearance,
        records: rows,
      };
    });
  }

  async createRecord(ctx: SecurityContext, tableId: string, data: Record<string, unknown>) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }
      await this.requireTableClearance(tx, ctx, table);

      const id = randomUUID();
      await tx.insert(norodataRecords).values({
        id,
        tenantId: ctx.tenantId,
        tableId,
        updatedByMembershipId: ctx.actorMembershipId,
        data,
        version: 1,
      });

      await this.syncKnowledgeChunk(tx, ctx.tenantId, tableId, id);

      await domainEventBus.dispatch(
        {
          type: "record.mutated",
          ctx,
          payload: {
            recordId: id,
            tableId,
            sourceSubmissionId: null,
            version: 1,
            data,
          } satisfies RecordMutatedPayload,
        },
        tx,
      );

      return { recordId: id, aiGrounded: table.classification.aiIndexEnabled };
    });
  }

  async updateRecord(ctx: SecurityContext, recordId: string, data: Record<string, unknown>) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [record] = await tx
        .select({ tableId: norodataRecords.tableId, version: norodataRecords.version })
        .from(norodataRecords)
        .where(eq(norodataRecords.id, recordId))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const table = await this.requireTable(tx, record.tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }
      await this.requireTableClearance(tx, ctx, table);

      const version = record.version + 1;
      await tx
        .update(norodataRecords)
        .set({ data, version, updatedByMembershipId: ctx.actorMembershipId, updatedAt: new Date() })
        .where(eq(norodataRecords.id, recordId));

      await this.syncKnowledgeChunk(tx, ctx.tenantId, record.tableId, recordId);

      await domainEventBus.dispatch(
        {
          type: "record.mutated",
          ctx,
          payload: {
            recordId,
            tableId: record.tableId,
            sourceSubmissionId: null,
            version,
            data,
          } satisfies RecordMutatedPayload,
        },
        tx,
      );

      return { recordId, version };
    });
  }

  async deleteRecord(ctx: SecurityContext, recordId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [record] = await tx
        .select({ tableId: norodataRecords.tableId })
        .from(norodataRecords)
        .where(eq(norodataRecords.id, recordId))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const table = await this.requireTable(tx, record.tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }
      await this.requireTableClearance(tx, ctx, table);

      await tx.delete(norodataRecords).where(eq(norodataRecords.id, recordId));
      await this.removeKnowledgeChunk(tx, ctx.tenantId, recordId);
      return { deleted: true };
    });
  }


  async activate(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [tenantRow] = await tx
        .select({ activeModules: tenants.activeModules, shadowModules: tenants.shadowModules })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);

      const active = new Set<string>(tenantRow?.activeModules ?? []);
      const shadow = new Set<string>(tenantRow?.shadowModules ?? []);
      active.add("NORODATA");
      shadow.delete("NORODATA");

      await tx
        .update(tenants)
        .set({ activeModules: [...active], shadowModules: [...shadow] })
        .where(eq(tenants.id, ctx.tenantId));

      await tx
        .update(norodataTables)
        .set({ isShadow: false })
        .where(eq(norodataTables.tenantId, ctx.tenantId));

      return { activeModules: [...active], shadowModules: [...shadow], activated: true };
    });
  }

  // -------------------------------------------------------------------------
  // Record links (stored inside `norodata_records.data.__links`)
  // -------------------------------------------------------------------------

  async listLinks(ctx: SecurityContext, tableId: string, recordId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      const clearance = await this.requireTableClearance(tx, ctx, table);

      const [record] = await tx
        .select({ data: norodataRecords.data })
        .from(norodataRecords)
        .where(and(eq(norodataRecords.id, recordId), eq(norodataRecords.tableId, tableId)))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      return {
        recordId,
        links: await this.decorateLinks(tx, ctx.tenantId, clearance, readRecordLinks(record.data)),
      };
    });
  }

  async addLink(ctx: SecurityContext, tableId: string, recordId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const linkType = (
      typeof body.linkType === "string" ? body.linkType : "RELATES_TO"
    ) as RecordLinkType;
    const targetTableId = typeof body.targetTableId === "string" ? body.targetTableId : "";
    const targetRecordId = typeof body.targetRecordId === "string" ? body.targetRecordId : "";
    if (!targetTableId || !targetRecordId) {
      throw new BadRequestException("جدول و رکورد مقصد برای ایجاد پیوند لازم است.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      const clearance = await this.requireTableClearance(tx, ctx, table);
      const targetTable = await this.requireTable(tx, targetTableId);
      if (!isSensitivityVisible(clearance, targetTable.classification.sensitivityLevel)) {
        throw new ForbiddenException("دسترسی به جدول مقصد این پیوند مجاز نیست.");
      }

      const [record] = await tx
        .select({ data: norodataRecords.data })
        .from(norodataRecords)
        .where(and(eq(norodataRecords.id, recordId), eq(norodataRecords.tableId, tableId)))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const [target] = await tx
        .select({ id: norodataRecords.id })
        .from(norodataRecords)
        .where(
          and(eq(norodataRecords.id, targetRecordId), eq(norodataRecords.tableId, targetTableId)),
        )
        .limit(1);
      if (!target) throw new NotFoundException("رکورد مقصد پیوند یافت نشد.");

      const values = readRecordValues(record.data);
      const links = readRecordLinks(record.data);
      if (links.some((l) => l.targetRecordId === targetRecordId && l.linkType === linkType)) {
        throw new ConflictException("این پیوند پیش‌تر ثبت شده است.");
      }

      const link: RecordLink = {
        linkId: randomUUID(),
        linkType,
        targetTableId,
        targetRecordId,
        label: typeof body.label === "string" ? body.label.slice(0, 200) : "",
        createdAt: new Date().toISOString(),
      };

      await tx
        .update(norodataRecords)
        .set({ data: withRecordLinks(values, [...links, link]), updatedAt: new Date() })
        .where(eq(norodataRecords.id, recordId));

      return {
        link,
        links: await this.decorateLinks(tx, ctx.tenantId, clearance, [...links, link]),
      };
    });
  }

  private async requireTable(tx: DbTransaction, tableId: string) {
    const [table] = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
        isShadow: norodataTables.isShadow,
      })
      .from(norodataTables)
      .where(eq(norodataTables.id, tableId))
      .limit(1);
    if (!table) throw new NotFoundException("جدول موردنظر یافت نشد.");

    const parsed = readColumnsSchema(table.columnsSchema);
    return {
      id: table.id,
      name: table.name,
      columnsSchema: table.columnsSchema,
      isShadow: table.isShadow,
      classification: parsed.__classification,
      columns: parsed.columns,
    } satisfies TableRow;
  }

  // -------------------------------------------------------------------------
  // CSV import / export
  // -------------------------------------------------------------------------

  async exportCsv(ctx: SecurityContext, tableId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      await this.requireTableClearance(tx, ctx, table);

      const rows = await tx
        .select({ data: norodataRecords.data })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId))
        .orderBy(desc(norodataRecords.createdAt));

      const values = rows.map((r) => readRecordValues(r.data));
      return {
        fileName: table.name,
        rowCount: values.length,
        csv: recordsToCsv(values, table.columns),
      };
    });
  }

  async importCsv(ctx: SecurityContext, tableId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const csv = typeof body.csv === "string" ? body.csv : "";
    if (!csv.trim()) throw new BadRequestException("محتوای CSV خالی است.");

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }
      await this.requireTableClearance(tx, ctx, table);
      if (table.columns.length === 0) {
        throw new BadRequestException("برای درون‌ریزی، ابتدا ستون‌های جدول را تعریف کنید.");
      }

      const parsed = parseCsv(csv);
      const { records, headerDetected } = csvRowsToRecords(parsed, table.columns);
      if (records.length === 0) throw new BadRequestException("رکورد قابل درون‌ریزی در فایل یافت نشد.");

      const insertedIds: string[] = [];
      for (const record of records) {
        const id = randomUUID();
        insertedIds.push(id);
        await tx.insert(norodataRecords).values({
          id,
          tenantId: ctx.tenantId,
          tableId,
          updatedByMembershipId: ctx.actorMembershipId,
          data: record,
          version: 1,
        });
      }

      if (table.classification.aiIndexEnabled) {
        for (const id of insertedIds) {
          await this.syncKnowledgeChunk(tx, ctx.tenantId, tableId, id);
        }
      }

      return {
        imported: insertedIds.length,
        headerDetected,
        aiGrounded: table.classification.aiIndexEnabled,
        recordIds: insertedIds,
      };
    });
  }

  private async decorateLinks(
    tx: DbTransaction,
    tenantId: string,
    clearance: SensitivityLevel,
    links: RecordLink[],
  ) {
    if (links.length === 0) return [];

    const tableIds = [...new Set(links.map((l) => l.targetTableId))];
    const tableRows = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
      })
      .from(norodataTables)
      .where(and(eq(norodataTables.tenantId, tenantId), inArray(norodataTables.id, tableIds)));

    const tableById = new Map(tableRows.map((row) => [row.id, row]));

    return links
      .flatMap((link) => {
        const target = tableById.get(link.targetTableId);
        if (!target) return [];
        const classification = classificationOf(target.columnsSchema);
        if (!isSensitivityVisible(clearance, classification.sensitivityLevel)) return [];
        return [
          {
            ...link,
            targetTableName: target.name,
            targetSensitivityLevel: classification.sensitivityLevel,
          },
        ];
      });
  }

  /** Upserts/deactivates the `ON_RECORD_MUTATE` agent binding for a table. */
  private async syncOnMutateTrigger(
    tx: DbTransaction,
    ctx: SecurityContext,
    tableId: string,
    agentMembershipId: unknown,
  ): Promise<void> {
    await tx
      .update(agentModuleTriggers)
      .set({ isActive: false })
      .where(
        and(
          eq(agentModuleTriggers.tenantId, ctx.tenantId),
          eq(agentModuleTriggers.targetModule, "NORODATA"),
          eq(agentModuleTriggers.targetEntityId, tableId),
        ),
      );

    if (typeof agentMembershipId !== "string" || !agentMembershipId) return;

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
      targetModule: "NORODATA",
      targetEntityId: tableId,
      triggerEvent: "ON_RECORD_MUTATE",
      executionMode: "EMPLOYEE_BOUNDED",
      isActive: true,
    });
  }

  // -------------------------------------------------------------------------
  // AI knowledge grounding (`ai_knowledge_chunks`)
  // -------------------------------------------------------------------------

  /**
   * `POST /norodata/tables/:id/sync-ai` — rebuilds (or purges) every grounded
   * chunk for the table inside one ACID transaction.
   */
  async syncAi(ctx: SecurityContext, tableId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      await this.requireTableClearance(tx, ctx, table);

      await tx
        .delete(aiKnowledgeChunks)
        .where(
          and(
            eq(aiKnowledgeChunks.tenantId, ctx.tenantId),
            eq(aiKnowledgeChunks.sourceModule, "NORODATA"),
            eq(aiKnowledgeChunks.sourceEntityId, tableId),
          ),
        );

      if (!table.classification.aiIndexEnabled) {
        return { tableId, indexed: 0, removed: true, aiIndexEnabled: false };
      }

      const rows = await tx
        .select({ id: norodataRecords.id })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId));

      for (const row of rows) {
        await this.syncKnowledgeChunk(tx, ctx.tenantId, tableId, row.id);
      }

      return {
        tableId,
        indexed: rows.length,
        removed: false,
        aiIndexEnabled: true,
        sourceDocTitlePrefix: `NoroData:${table.name}#`,
      };
    });
  }

  /** One-click `noroform_schemas` creation from the table's columns. */
  async createFormFromTable(ctx: SecurityContext, tableId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      await this.requireTableClearance(tx, ctx, table);
      if (table.columns.length === 0) {
        throw new BadRequestException("برای ساخت فرم، ابتدا ستون‌های جدول را تعریف کنید.");
      }

      const requested = typeof body.title === "string" ? body.title.trim() : "";
      const title = (requested || `فرم ورودی ${table.name}`).slice(0, 200);

      const formId = randomUUID();
      await tx.insert(noroformSchemas).values({
        id: formId,
        tenantId: ctx.tenantId,
        createdByMembershipId: ctx.actorMembershipId,
        title,
        fieldsSchema: table.columns.map((column, index) => ({
          name: column.key,
          label: column.label,
          type: column.type === "formula" ? "text" : column.type,
          required: column.type === "formula" ? false : column.required,
          ...(column.options ? { options: column.options } : {}),
          ...(column.currencyUnit ? { currencyUnit: column.currencyUnit } : {}),
          order: index,
        })),
        validationRules: {},
        multimodalConfig: { voice_enabled: false, ocr_enabled: false, visibility: "INTERNAL" },
        linkedTableId: tableId,
        linkedFlowId: null,
        status: "PUBLISHED",
      });

      return { formId, title, linkedTableId: tableId, fieldCount: table.columns.length };
    });
  }

  // -------------------------------------------------------------------------
  // Internals — clearance + knowledge chunks
  // -------------------------------------------------------------------------

  private async resolveClearance(
    tx: DbTransaction,
    ctx: SecurityContext,
  ): Promise<SensitivityLevel> {
    const [member] = await tx
      .select({
        roleName: tenantMemberships.roleName,
        memberType: tenantMemberships.memberType,
        permissions: tenantMemberships.permissions,
      })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.id, ctx.actorMembershipId),
          eq(tenantMemberships.tenantId, ctx.tenantId),
        ),
      )
      .limit(1);

    return effectiveClearance(member);
  }

  /** Throws when the caller's clearance is below the table's classification. */
  private async requireTableClearance(
    tx: DbTransaction,
    ctx: SecurityContext,
    table: TableRow,
  ): Promise<SensitivityLevel> {
    const clearance = await this.resolveClearance(tx, ctx);
    if (!isSensitivityVisible(clearance, table.classification.sensitivityLevel)) {
      throw new ForbiddenException(
        "این جدول در سطح طبقه‌بندی بالاتر از دسترسی شماست و قابل مشاهده نیست.",
      );
    }
    return clearance;
  }

  /**
   * Upserts the structured representation of a record into
   * `ai_knowledge_chunks` (Zone 4, RLS-isolated).
   *
   * `source_doc_title` / `sensitivity_level` do NOT exist as columns in the
   * frozen 27-table schema, so they ride in `metadata`, while
   * `visibility_scope` carries `SENSITIVITY:<level>` so clearance filtering
   * happens in SQL (`= ANY(...)`) per ARCHITECTURE §8.5.
   */
  private async syncKnowledgeChunk(
    tx: DbTransaction,
    tenantId: string,
    tableId: string,
    recordId: string,
  ): Promise<void> {
    const [table] = await tx
      .select({
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
      })
      .from(norodataTables)
      .where(and(eq(norodataTables.id, tableId), eq(norodataTables.tenantId, tenantId)))
      .limit(1);
    if (!table) return;

    const parsed = readColumnsSchema(table.columnsSchema);
    if (!parsed.__classification.aiIndexEnabled) return;

    const [record] = await tx
      .select({ data: norodataRecords.data })
      .from(norodataRecords)
      .where(and(eq(norodataRecords.id, recordId), eq(norodataRecords.tableId, tableId)))
      .limit(1);
    if (!record) return;

    const values = readRecordValues(record.data);
    const labelByKey = new Map(parsed.columns.map((c) => [c.key, c.label]));
    const contentText = [
      `جدول: ${table.name}`,
      ...Object.entries(values).map(
        ([key, value]) => `${labelByKey.get(key) ?? key}: ${String(value)}`,
      ),
    ].join("\n");

    const sourceDocTitle = `NoroData:${table.name}#${recordId}`;
    const level = parsed.__classification.sensitivityLevel;

    await this.removeKnowledgeChunk(tx, tenantId, recordId);

    await tx.insert(aiKnowledgeChunks).values({
      id: randomUUID(),
      tenantId,
      sourceModule: "NORODATA",
      sourceEntityId: recordId,
      visibilityScope: sensitivityVisibilityScope(level),
      contentText,
      metadata: {
        source_doc_title: sourceDocTitle,
        sensitivity_level: level,
        domain_category: parsed.__classification.domainCategory,
        ai_context_note: parsed.__classification.aiContextNote,
        table_id: tableId,
        table_name: table.name,
        record_id: recordId,
      },
      embedding: placeholderEmbedding(`${sourceDocTitle}\n${contentText}`),
    });
  }

  private async removeKnowledgeChunk(
    tx: DbTransaction,
    tenantId: string,
    recordId: string,
  ): Promise<void> {
    await tx
      .delete(aiKnowledgeChunks)
      .where(
        and(
          eq(aiKnowledgeChunks.tenantId, tenantId),
          eq(aiKnowledgeChunks.sourceModule, "NORODATA"),
          eq(aiKnowledgeChunks.sourceEntityId, recordId),
        ),
      );
  }

  /** Unwraps `columns_schema` into the flat shape the Studio consumes. */
  private decorateTable(row: {
    id: string;
    name: string;
    columnsSchema: unknown;
    viewsConfig: unknown;
    isShadow: boolean;
    visibilityScope: string;
    createdAt: Date;
  }) {
    const parsed = readColumnsSchema(row.columnsSchema);
    return {
      id: row.id,
      name: row.name,
      columnsSchema: parsed.columns,
      columns: parsed.columns,
      viewsConfig: row.viewsConfig,
      isShadow: row.isShadow,
      visibilityScope: row.visibilityScope,
      createdAt: row.createdAt,
      ...parsed.__classification,
      aiReady: parsed.__classification.aiIndexEnabled,
    };
  }

  /**
   * Merges the template's classification (base) with the caller's explicit
   * overrides (incoming). Explicit values always win, but a field the caller
   * did NOT specify must keep the template's value rather than the parser's
   * default — so only keys actually present in the raw body are treated as
   * overrides.
   */
  private mergeClassification(
    base: TableClassification | undefined,
    incoming: Partial<TableClassification>,
  ): TableClassification {
    return {
      sensitivityLevel: incoming.sensitivityLevel ?? base?.sensitivityLevel ?? "INTERNAL",
      domainCategory: incoming.domainCategory ?? base?.domainCategory ?? "GENERAL",
      aiIndexEnabled: incoming.aiIndexEnabled ?? base?.aiIndexEnabled ?? true,
      aiContextNote: incoming.aiContextNote ?? base?.aiContextNote ?? "",
    };
  }
}
