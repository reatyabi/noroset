import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import {
  aiTenantSettings,
  norodataRecords,
  norodataTables,
  tenantMemberships,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { LlmConfigService } from "../ai-fabric/llm-config.service";
import { LlmGatewayService } from "../ai-fabric/llm-gateway.service";
import { llmQueryAnswerSchema, llmTableDefinitionSchema, safeParse } from "../ai-fabric/llm-contracts";
import { PiiRedactorService, type PiiCategory } from "../ai-fabric/pii-redactor.service";
import { effectiveClearance, isSensitivityVisible, type SensitivityLevel } from "../core/clearance";
import {
  buildAnalyticalAnswer,
  cleanseRecord,
  computeAggregates,
  generateTableDefinition,
  matchesFilter,
  parseNaturalLanguageQuery,
} from "./norodata-ai.engine";
import { readRecordLinks, readRecordValues, withRecordLinks } from "./record-links";
import { readColumnsSchema, type NoroDataColumn } from "./schema";

/** Provenance of an AI result — the live gateway or the deterministic fallback. */
export type AiSource = "llm-gateway" | "deterministic-engine";

/**
 * System prompts for the live gateway. Both demand a single strict JSON object
 * (the gateway parses the first balanced `{...}` and Zod-validates it). The
 * prompts are Persian-first because every Noroset artifact is Persian.
 */
const NORODATA_TABLE_SYSTEM_PROMPT = [
  "شما معمار داده سازمانی نوروست هستید.",
  "بر پایه درخواست کاربر، یک جدول داده پیشنهاد دهید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر و بدون هیچ متن اضافه برگردانید با این ساختار:",
  '{"name": string (نام جدول به فارسی), "sensitivityLevel": "PUBLIC"|"INTERNAL"|"CONFIDENTIAL"|"RESTRICTED",',
  '"domainCategory": "FINANCE"|"HR"|"SALES"|"OPERATIONS"|"QUALITY_ISO"|"STRATEGY"|"GENERAL",',
  '"columns": [{"key": string (انگلیسی snake_case), "label": string (فارسی), "type": one of',
  '"text"|"textarea"|"number"|"currency_irr"|"jalali_date"|"select"|"checkbox"|"mobile_ir"|"national_id"|"iban_sheba"|"province_city"|"file",',
  '"required": boolean, "options": string[] (فقط برای select)}]}',
  "حداکثر ۲۰ ستون پیشنهاد دهید و کلیدها را یکتا نگه دارید.",
].join("\n");

const NORODATA_QUERY_SYSTEM_PROMPT = [
  "شما تحلیلگر داده نوروست هستید.",
  "به پرسش کاربر بر پایه تجمیع‌ها و نمونه رکوردهای مجاز (که پیش‌تر ناشناس‌سازی شده‌اند) پاسخ دهید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر با این ساختار برگردانید:",
  '{"answer": string (پاسخ تحلیلی فارسی، حداکثر ۳ جمله)}',
  "هرگز داده‌ای خارج از ورودی ارائه‌شده استنباط نکنید و به توکن‌های ماسک‌شده مانند [MASKED_NID] اشاره نکنید.",
].join("\n");


/**
 * NoroData General AI Skills — always charged at `1x` (base NoroAI, no
 * specialized agent multiplier) through the INTERACTIVE channel, which checks
 * the per-member quota in `tenant_memberships.permissions`.
 *
 * Vertical Slice 9: generation and Q&A now run against the live
 * `LlmGatewayService` with every payload redacted by `PiiRedactorService` first.
 * If the tenant/platform has no LLM configured, or the model call fails, the
 * deterministic engine transparently serves the same response shape.
 *
 * Every read path is clearance-filtered: a caller can only query tables at or
 * below their `data_sensitivity_clearance`.
 */
@Injectable()
export class NoroDataAiService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
    private readonly llmGateway: LlmGatewayService,
    private readonly llmConfig: LlmConfigService,
    private readonly redactor: PiiRedactorService,
  ) {}


  /** `1x` Persian prompt → classified, ready-to-create table definition. */
  async generateTable(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 3) {
      throw new BadRequestException("برای طراحی هوشمند، توضیح جدول موردنیاز را وارد کنید.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const charge = await this.chargeInteractive(tx, ctx);
      const deterministic = generateTableDefinition(prompt);

      // Live LLM path (PII-redacted); deterministic result is the fallback.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: AiSource = "deterministic-engine";
      let model: string | null = null;
      let llmColumns = deterministic.columns;
      let name = deterministic.name;
      let classification = deterministic.classification;

      if (endpoint) {
        const { rules } = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked({ prompt }, rules);
        const result = await this.llmGateway.completeJson({
          ...endpoint,
          system: NORODATA_TABLE_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmTableDefinitionSchema, json),
          maxTokens: 1800,
        });
        const parsed = result.ok ? result.data : null;
        if (parsed) {
          source = "llm-gateway";
          model = result.ok ? result.model : null;
          name = parsed.name;
          llmColumns = parsed.columns.map((column, index) => ({
            key: column.key || `field_${index + 1}`,
            label: column.label,
            type: column.type,
            required: column.required ?? false,
            ...(column.options ? { options: column.options } : {}),
          })) as NoroDataColumn[];
          classification = {
            ...deterministic.classification,
            ...(parsed.sensitivityLevel ? { sensitivityLevel: parsed.sensitivityLevel } : {}),
            ...(parsed.domainCategory ? { domainCategory: parsed.domainCategory } : {}),
          };
        }
      }

      return {
        prompt,
        name,
        classification,
        columns: llmColumns,
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
      };
    });
  }

  /**
   * `1x` Natural-language filter / Q&A across the tenant's classified tables.
   * Only tables visible to the caller's clearance are considered.
   */
  async query(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const requestedTableId = typeof body.tableId === "string" ? body.tableId : null;
    if (question.length < 2) {
      throw new BadRequestException("متن پرسش برای جست‌وجوی هوشمند لازم است.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      const charge = await this.chargeInteractive(tx, ctx);

      const tables = await tx
        .select({
          id: norodataTables.id,
          name: norodataTables.name,
          columnsSchema: norodataTables.columnsSchema,
        })
        .from(norodataTables)
        .where(
          requestedTableId
            ? and(eq(norodataTables.tenantId, ctx.tenantId), eq(norodataTables.id, requestedTableId))
            : eq(norodataTables.tenantId, ctx.tenantId),
        );

      const scoped = tables.filter((t) =>
        isSensitivityVisible(
          clearance,
          readColumnsSchema(t.columnsSchema).__classification.sensitivityLevel,
        ),
      );
      if (requestedTableId && scoped.length === 0) {
        throw new ForbiddenException("دسترسی به این جدول طبقه‌بندی‌شده مجاز نیست.");
      }

      const parsed = parseNaturalLanguageQuery(question);
      const matches: Array<{
        tableId: string;
        tableName: string;
        sensitivityLevel: SensitivityLevel;
        recordId: string;
        data: Record<string, unknown>;
        linkCount: number;
      }> = [];

      let answerTableName = scoped[0]?.name ?? "—";
      let scopedRows: Array<Record<string, unknown>> = [];

      for (const table of scoped) {
        const parsedSchema = readColumnsSchema(table.columnsSchema);
        const rows = await tx
          .select({ id: norodataRecords.id, data: norodataRecords.data })
          .from(norodataRecords)
          .where(eq(norodataRecords.tableId, table.id));

        const filtered = rows.filter((row) => {
          if (parsed.filters.length === 0) return true;
          const values = readRecordValues(row.data);
          return parsed.filters.some((filter) =>
            Object.values(values).some((value) => matchesFilter(value, filter)),
          );
        });

        if (requestedTableId && table.id === requestedTableId) {
          answerTableName = table.name;
          scopedRows = filtered.map((row) => readRecordValues(row.data));
        }

        for (const row of filtered.slice(0, 50)) {
          matches.push({
            tableId: table.id,
            tableName: table.name,
            sensitivityLevel: parsedSchema.__classification.sensitivityLevel,
            recordId: row.id,
            data: readRecordValues(row.data),
            linkCount: readRecordLinks(row.data).length,
          });
        }
      }

      const aggregateScope = scopedRows.length > 0 ? scopedRows : matches.map((m) => m.data);
      const aggregates = computeAggregates(aggregateScope);
      const deterministicAnswer = buildAnalyticalAnswer(parsed.aggregate, aggregates, answerTableName);

      // Live LLM narrative grounded in redacted, clearance-scoped rows only.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: AiSource = "deterministic-engine";
      let model: string | null = null;
      let answer = deterministicAnswer;

      if (endpoint) {
        const { rules } = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            question,
            focusTable: answerTableName,
            aggregates,
            sampleRows: matches.slice(0, 20).map((m) => m.data),
            heuristicAnswer: deterministicAnswer,
          },
          rules,
        );
        const result = await this.llmGateway.completeJson({
          ...endpoint,
          system: NORODATA_QUERY_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmQueryAnswerSchema, json),
          maxTokens: 900,
        });
        if (result.ok && result.data) {
          source = "llm-gateway";
          model = result.model;
          answer = result.data.answer;
        }
      }

      return {
        question,
        parsed,
        clearance,
        visibleTables: scoped.map((t) => ({
          id: t.id,
          name: t.name,
          sensitivityLevel: readColumnsSchema(t.columnsSchema).__classification.sensitivityLevel,
        })),
        matches: matches.slice(0, 100),
        aggregates,
        answer,
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
      };
    });
  }

  /** `1x` Persian data cleanse (digits, ک/ی, mobile `09xx`, Sheba `IR…`). */
  async cleanse(ctx: SecurityContext, tableId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireVisibleTable(tx, ctx, tableId);
      const charge = await this.chargeInteractive(tx, ctx);

      const rows = await tx
        .select({ id: norodataRecords.id, data: norodataRecords.data })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId));

      let changedRecords = 0;
      let changedFields = 0;
      const fieldTotals = new Map<
        string,
        { columnLabel: string; columnType: string; changed: number }
      >();

      for (const row of rows) {
        const links = readRecordLinks(row.data);
        const { cleaned, changes, changedCount } = cleanseRecord(
          readRecordValues(row.data),
          table.columns,
        );
        if (changedCount === 0) continue;

        changedRecords += 1;
        changedFields += changedCount;

        for (const change of changes) {
          const existing = fieldTotals.get(change.columnKey);
          fieldTotals.set(change.columnKey, {
            columnLabel: change.columnLabel,
            columnType: change.columnType,
            changed: (existing?.changed ?? 0) + change.changed,
          });
        }

        await tx
          .update(norodataRecords)
          .set({ data: withRecordLinks(cleaned, links), updatedAt: new Date() })
          .where(eq(norodataRecords.id, row.id));
      }

      return {
        tableId,
        tableName: table.name,
        scanned: rows.length,
        changedRecords,
        changedFields,
        changes: [...fieldTotals.entries()].map(([columnKey, value]) => ({ columnKey, ...value })),
        charged: charge.charged,
        creditMultiplier: 1,
        source: "deterministic-engine",
      };
    });
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  /**
   * Reads the tenant's `pii_redaction_rules` (Zone 4, existing JSONB column) to
   * decide which categories the redactor masks before any outbound LLM call.
   */
  private async readRedactionRules(
    tx: DbTransaction,
    tenantId: string,
  ): Promise<{ rules: PiiCategory[] }> {
    const [settings] = await tx
      .select({ piiRedactionRules: aiTenantSettings.piiRedactionRules })
      .from(aiTenantSettings)
      .where(eq(aiTenantSettings.tenantId, tenantId))
      .limit(1);
    return { rules: this.redactor.rulesFrom(settings?.piiRedactionRules) };
  }

  private async chargeInteractive(tx: DbTransaction, ctx: SecurityContext) {
    const charge = await this.creditMeter.charge(tx, {
      ctx,
      channel: "INTERACTIVE",
      baseCost: 1,
    });
    if (!charge.allowed) {
      throw new ForbiddenException(charge.reason ?? "شارژ اعتبار برای این عملیات ممکن نیست.");
    }
    return charge;
  }

  private async resolveClearance(tx: DbTransaction, ctx: SecurityContext) {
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

  private async requireVisibleTable(
    tx: DbTransaction,
    ctx: SecurityContext,
    tableId: string,
  ): Promise<{ id: string; name: string; columns: NoroDataColumn[] }> {
    const [table] = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
        isShadow: norodataTables.isShadow,
      })
      .from(norodataTables)
      .where(and(eq(norodataTables.id, tableId), eq(norodataTables.tenantId, ctx.tenantId)))
      .limit(1);
    if (!table) throw new NotFoundException("جدول موردنظر یافت نشد.");
    if (table.isShadow) {
      throw new BadRequestException("این جدول در حالت سایه است و قابل پاک‌سازی نیست.");
    }

    const clearance = await this.resolveClearance(tx, ctx);
    const parsed = readColumnsSchema(table.columnsSchema);
    if (!isSensitivityVisible(clearance, parsed.__classification.sensitivityLevel)) {
      throw new ForbiddenException("دسترسی به این جدول طبقه‌بندی‌شده مجاز نیست.");
    }

    return { id: table.id, name: table.name, columns: parsed.columns };
  }
}
