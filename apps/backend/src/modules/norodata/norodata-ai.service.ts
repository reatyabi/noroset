import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import {
  norodataRecords,
  norodataTables,
  tenantMemberships,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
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

/**
 * NoroData General AI Skills — always charged at `1x` (base NoroAI, no
 * specialized agent multiplier) through the INTERACTIVE channel, which checks
 * the per-member quota in `tenant_memberships.permissions`.
 *
 * Every read path is clearance-filtered: a caller can only query tables at or
 * below their `data_sensitivity_clearance`.
 */
@Injectable()
export class NoroDataAiService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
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
      const definition = generateTableDefinition(prompt);

      return {
        prompt,
        name: definition.name,
        classification: definition.classification,
        columns: definition.columns,
        charged: charge.charged,
        creditMultiplier: 1,
        source: "deterministic-engine",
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
        answer: buildAnalyticalAnswer(parsed.aggregate, aggregates, answerTableName),
        charged: charge.charged,
        creditMultiplier: 1,
        source: "deterministic-engine",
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
