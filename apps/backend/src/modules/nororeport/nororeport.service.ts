import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  aiTenantSettings,
  coreStrategicGoals,
  norodataRecords,
  norodataTables,
  noroflowInstances,
  noroflowTasks,
  noroformSubmissions,
  nororeportDashboards,
  nororeportRcaInsights,
  tenantMemberships,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { LlmConfigService } from "../ai-fabric/llm-config.service";
import { LlmGatewayService } from "../ai-fabric/llm-gateway.service";
import { llmRcaSchema, llmReportDraftSchema, safeParse } from "../ai-fabric/llm-contracts";
import { PiiRedactorService, type PiiCategory } from "../ai-fabric/pii-redactor.service";
import {
  effectiveClearance,
  isSensitivityVisible,
  readClearance,
  type SensitivityLevel,
} from "../core/clearance";
import { readColumnsSchema } from "../core/column-schema";
import { domainEventBus, type GoalKpiDriftedPayload } from "../core/events";

import {
  aggregateRows,
  computeDrift,
  computeGoalDrift,
  computeSlaSnapshot,
  flattenRecordValues,
  matchesReportFilters,
  round2,
  toNumeric,
  type GoalDrift,
  type ReportBucket,
  type SlaSnapshot,
} from "./nororeport-analytics.engine";
import { diagnose, type Diagnosis, type TableVelocity } from "./nororeport-rca.engine";
import { draftReportFromPrompt, type DraftTableOption } from "./nororeport-report-ai.engine";
import {
  CANONICAL_DASHBOARD_TITLE,
  parseDashboardConfig,
  parseReportInput,
  writeDashboardConfig,
  type ReportDefinition,
} from "./report-schema";

export type DriftStatus = "ON_TRACK" | "AT_RISK" | "OFF_TRACK" | "ACHIEVED";

export interface EvaluateGoalBody {
  currentValue: number;
  bottleneckModule?: string;
  bottleneckEntityId?: string;
  findingSummary?: string;
  suggestedAction?: Record<string, unknown>;
}

interface TableRow {
  id: string;
  name: string;
  columnsSchema: unknown;
  isShadow: boolean;
}

const DAY_MS = 86_400_000;

/**
 * System prompts for the live gateway. Both demand a single strict JSON object;
 * the gateway extracts the first balanced `{...}` and Zod-validates it.
 */
const NOROREPORT_RCA_SYSTEM_PROMPT = [
  "شما تحلیلگر ریشه‌ای (RCA) نوروست هستید و یافته‌های عملیاتی را تفسیر می‌کنید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر برگردانید با این ساختار:",
  '{"findingSummary": string (تحلیل علت ریشه‌ای فارسی، حداکثر ۳ جمله),',
  '"severity": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL",',
  '"recommendations": [{"title": string, "detail": string}]}',
  "حداکثر ۳ توصیه اجرایی ارائه دهید و به توکن‌های ماسک‌شده اشاره نکنید.",
].join("\n");

const NOROREPORT_DRAFT_SYSTEM_PROMPT = [
  "شما طراح گزارش سازمانی نوروست هستید.",
  "بر پایه درخواست کاربر و فهرست جداول مجاز، یک تعریف گزارش پیشنهاد دهید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر برگردانید با این ساختار:",
  '{"title": string, "sourceModule": "NORODATA"|"NOROFLOW"|"NOROFORM",',
  '"sourceTableId": string|null (فقط از میان شناسه‌های مجاز), "groupByField": string|null,',
  '"aggregation": "SUM"|"AVG"|"COUNT"|"MIN"|"MAX", "metricField": string|null,',
  '"chartType": "BAR"|"LINE"|"PIE"|"KPI"|"TABLE", "rationale": string}',
  "هرگز شناسه جدولی خارج از فهرست مجاز برنگردانید.",
].join("\n");

/** Provenance of an AI result — the live gateway or the deterministic fallback. */
export type ReportAiSource = "llm-gateway" | "deterministic-engine";


@Injectable()
export class NoroReportService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
    private readonly llmGateway: LlmGatewayService,
    private readonly llmConfig: LlmConfigService,
    private readonly redactor: PiiRedactorService,
  ) {}

  private get db() {
    return this.databaseService.db;
  }

  async overview(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      const now = Date.now();

      const goals = await tx
        .select({
          id: coreStrategicGoals.id,
          title: coreStrategicGoals.title,
          metricUnit: coreStrategicGoals.metricUnit,
          targetValue: coreStrategicGoals.targetValue,
          currentValue: coreStrategicGoals.currentValue,
          evaluationQueryConfig: coreStrategicGoals.evaluationQueryConfig,
          periodStart: coreStrategicGoals.periodStart,
          periodEnd: coreStrategicGoals.periodEnd,
          status: coreStrategicGoals.status,
          createdAt: coreStrategicGoals.createdAt,
        })
        .from(coreStrategicGoals)
        .where(eq(coreStrategicGoals.tenantId, ctx.tenantId))
        .orderBy(coreStrategicGoals.createdAt);

      const dashboards = await tx
        .select({
          id: nororeportDashboards.id,
          strategicGoalId: nororeportDashboards.strategicGoalId,
          title: nororeportDashboards.title,
          widgetsConfig: nororeportDashboards.widgetsConfig,
          createdAt: nororeportDashboards.createdAt,
        })
        .from(nororeportDashboards)
        .where(eq(nororeportDashboards.tenantId, ctx.tenantId))
        .orderBy(nororeportDashboards.createdAt);

      const insights = await tx
        .select({
          id: nororeportRcaInsights.id,
          strategicGoalId: nororeportRcaInsights.strategicGoalId,
          bottleneckModule: nororeportRcaInsights.bottleneckModule,
          bottleneckEntityId: nororeportRcaInsights.bottleneckEntityId,
          findingSummary: nororeportRcaInsights.findingSummary,
          suggestedActionPayload: nororeportRcaInsights.suggestedActionPayload,
          isApplied: nororeportRcaInsights.isApplied,
          createdAt: nororeportRcaInsights.createdAt,
        })
        .from(nororeportRcaInsights)
        .where(eq(nororeportRcaInsights.tenantId, ctx.tenantId))
        .orderBy(desc(nororeportRcaInsights.createdAt));

      const counters = await this.liveCounters(tx, ctx.tenantId);
      const metrics = await this.operationalMetrics(tx, ctx.tenantId, now);
      const goalDrift = goals.map((goal) => computeGoalDrift(goal, now));

      return {
        goals,
        dashboards: dashboards.map((d) => ({
          id: d.id,
          strategicGoalId: d.strategicGoalId,
          title: d.title,
          widgetsConfig: d.widgetsConfig,
          reportCount: parseDashboardConfig(d.widgetsConfig).length,
          createdAt: d.createdAt,
        })),
        insights,
        counters,
        metrics,
        goalDrift,
        clearance,
        reports: this.flattenReports(dashboards),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Dynamic Report & Chart Builder (Vertical Slice 7)
  // -------------------------------------------------------------------------

  /** `GET /nororeport/reports` — every custom report across the tenant. */
  async listReports(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      const dashboards = await this.dashboardRows(tx, ctx.tenantId);
      const reports = this.flattenReports(dashboards);
      const tables = await this.visibleTableOptions(tx, ctx.tenantId, clearance);
      return { reports, tables, clearance };
    });
  }

  /** `POST /nororeport/reports` — persists a report into the canonical dashboard. */
  async createReport(ctx: SecurityContext, raw: unknown) {
    const definition = parseReportInput(raw, () => randomUUID());

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const saved = await this.saveReport(tx, ctx.tenantId, definition);
      const clearance = await this.resolveClearance(tx, ctx);
      return {
        report: saved.definition,
        dashboardId: saved.dashboardId,
        tables: await this.visibleTableOptions(tx, ctx.tenantId, clearance),
      };
    });
  }

  /**
   * `GET /nororeport/reports/:id/execute` — runs a stored report inside the
   * tenant transaction against live spoke tables. A classified-out source is
   * reported as `blocked` (never a hard 403) so the UI renders its disabled
   * clearance-locked state.
   */
  async executeReport(ctx: SecurityContext, reportId: string, rawQuery: unknown) {
    const query = (rawQuery ?? {}) as Record<string, unknown>;
    const limit = this.readBoundedInt(query.limit, 25, 1, 200);
    const page = this.readBoundedInt(query.page, 1, 1, 1000);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const clearance = await this.resolveClearance(tx, ctx);
      const dashboards = await this.dashboardRows(tx, ctx.tenantId);
      const match = this.flattenReports(dashboards).find((entry) => entry.report.id === reportId);
      if (!match) throw new NotFoundException("گزارش درخواستی یافت نشد.");

      return this.runReport(tx, ctx, match.report, { clearance, page, limit });
    });
  }

  /** Runs a stored definition against live spoke tables (clearance-aware). */
  private async runReport(
    tx: DbTransaction,
    ctx: SecurityContext,
    definition: ReportDefinition,
    options: { clearance: SensitivityLevel; page: number; limit: number },
  ) {
    const base = {
      reportId: definition.id,
      title: definition.title,
      chartType: definition.chartType,
      aggregation: definition.aggregation,
      sourceModule: definition.sourceModule,
      metricField: definition.metricField ?? null,
      groupByField: definition.groupByField ?? null,
      clearance: options.clearance,
      generatedAt: new Date().toISOString(),
    };

    const blocked = (reason: string) => ({
      ...base,
      blocked: true,
      blockedReason: reason,
      labels: [] as string[],
      values: [] as number[],
      dataset: [] as Array<ReportBucket & { share: number }>,
      sampleRows: [] as Array<{ id: string; values: Record<string, unknown> }>,
      total: 0,
      rowCount: 0,
      kpi: {
        value: 0,
        rowCount: 0,
        metricField: definition.metricField ?? null,
        aggregation: definition.aggregation,
        unit: null as string | null,
      },
      page: options.page,
      limit: options.limit,
    });

    if (definition.sourceModule === "NORODATA") {
      if (!definition.sourceTableId) {
        return blocked("برای گزارش‌های نورودیتا انتخاب جدول مبدأ لازم است.");
      }
      const [table] = await tx
        .select({
          id: norodataTables.id,
          name: norodataTables.name,
          columnsSchema: norodataTables.columnsSchema,
        })
        .from(norodataTables)
        .where(
          and(
            eq(norodataTables.id, definition.sourceTableId),
            eq(norodataTables.tenantId, ctx.tenantId),
          ),
        )
        .limit(1);
      if (!table) return blocked("جدول مبدأ این گزارش یافت نشد.");

      const parsed = readColumnsSchema(table.columnsSchema);
      if (!isSensitivityVisible(options.clearance, parsed.__classification.sensitivityLevel)) {
        return blocked(
          `جدول «${table.name}» در سطح طبقه‌بندی ${parsed.__classification.sensitivityLevel} قرار دارد و سطح دسترسی شما ${options.clearance} است.`,
        );
      }

      const recordRows = await tx
        .select({ id: norodataRecords.id, data: norodataRecords.data })
        .from(norodataRecords)
        .where(
          and(eq(norodataRecords.tenantId, ctx.tenantId), eq(norodataRecords.tableId, table.id)),
        );

      const usable = recordRows
        .map((row) => flattenRecordValues(row.data))
        .filter((values) => matchesReportFilters(values, definition.filters));

      this.assertMetric(definition, usable[0] ?? {});
      const { buckets, rowCount, total } = aggregateRows(usable, definition);
      const labels = new Map(parsed.columns.map((column) => [column.key, column.label]));

      return {
        ...base,
        blocked: false,
        ...this.shapeResult(buckets, rowCount, total, definition),
        sampleRows: recordRows
          .slice(0, options.limit)
          .map((row) => ({ id: row.id, values: flattenRecordValues(row.data) })),
        tableName: table.name,
        metricLabel: definition.metricField ? labels.get(definition.metricField) ?? null : null,
        groupLabel: definition.groupByField ? labels.get(definition.groupByField) ?? null : null,
      };
    }

    if (definition.sourceModule === "NOROFLOW") {
      return this.runFlowReport(tx, ctx, definition, options, base, blocked);
    }

    return this.runFormReport(tx, ctx, definition, options, base, blocked);
  }

  /** NOROFLOW branch: real aggregates over instances + tasks. */
  private async runFlowReport(
    tx: DbTransaction,
    ctx: SecurityContext,
    definition: ReportDefinition,
    options: { page: number; limit: number },
    base: Record<string, unknown>,
    blocked: (reason: string) => Record<string, unknown>,
  ) {
    const groupByField = definition.groupByField ?? "status";
    if (!["status", "stage", "definition"].includes(groupByField)) {
      return blocked("گروه‌بندی معتبر برای فرآیندها یکی از status، stage یا definition است.");
    }

    const instanceRows = await tx
      .select({
        id: noroflowInstances.id,
        status: noroflowInstances.status,
        stage: noroflowInstances.currentStageKey,
        definitionId: noroflowInstances.flowDefinitionId,
      })
      .from(noroflowInstances)
      .where(eq(noroflowInstances.tenantId, ctx.tenantId));

    const taskRows = await tx
      .select({
        id: noroflowTasks.id,
        status: noroflowTasks.status,
        stage: noroflowTasks.stageKey,
        instanceId: noroflowTasks.instanceId,
        confidence: noroflowTasks.confidenceScore,
        createdAt: noroflowTasks.createdAt,
        completedAt: noroflowTasks.completedAt,
      })
      .from(noroflowTasks)
      .where(eq(noroflowTasks.tenantId, ctx.tenantId));

    const byInstance = new Map(instanceRows.map((row) => [row.id, row]));
    const rows: Array<Record<string, unknown>> = taskRows.map((task) => {
      const instance = byInstance.get(task.instanceId);
      return {
        id: task.id,
        status: task.status,
        stage: task.stage,
        definition: instance?.definitionId ?? "نامشخص",
        instance_status: instance?.status ?? "نامشخص",
        dwell_hours:
          task.completedAt === null
            ? 0
            : round2((task.completedAt.getTime() - task.createdAt.getTime()) / 3_600_000),
        confidence: toNumeric(task.confidence) ?? 0,
      };
    });

    this.assertMetric(definition, rows[0] ?? {});
    const { buckets, rowCount, total } = aggregateRows(rows, {
      aggregation: definition.aggregation,
      groupByField,
      metricField: definition.metricField,
    });

    return {
      ...base,
      blocked: false,
      ...this.shapeResult(buckets, rowCount, total, definition),
      instanceStatusBreakdown: this.countBy(instanceRows.map((row) => row.status)),
      sampleRows: rows
        .slice(0, options.limit)
        .map((values) => ({ id: String(values.id), values })),
    };
  }

  /** NOROFORM branch: submission counts by form / channel / day. */
  private async runFormReport(
    tx: DbTransaction,
    ctx: SecurityContext,
    definition: ReportDefinition,
    options: { page: number; limit: number },
    base: Record<string, unknown>,
    blocked: (reason: string) => Record<string, unknown>,
  ) {
    const groupByField = definition.groupByField ?? "schema";
    if (!["schema", "channel", "day"].includes(groupByField)) {
      return blocked("گروه‌بندی معتبر برای فرم‌ها یکی از schema، channel یا day است.");
    }

    const formRows = await tx
      .select({
        id: noroformSubmissions.id,
        schemaId: noroformSubmissions.schemaId,
        channel: noroformSubmissions.captureChannel,
        createdAt: noroformSubmissions.createdAt,
      })
      .from(noroformSubmissions)
      .where(
        definition.sourceTableId
          ? and(
              eq(noroformSubmissions.tenantId, ctx.tenantId),
              eq(noroformSubmissions.schemaId, definition.sourceTableId),
            )
          : eq(noroformSubmissions.tenantId, ctx.tenantId),
      );

    const rows: Array<Record<string, unknown>> = formRows.map((row) => ({
      id: row.id,
      schema: row.schemaId,
      channel: row.channel,
      day: row.createdAt.toISOString().slice(0, 10),
    }));

    const { buckets, rowCount, total } = aggregateRows(rows, {
      aggregation: "COUNT",
      groupByField,
      metricField: undefined,
    });

    return {
      ...base,
      blocked: false,
      ...this.shapeResult(buckets, rowCount, total, definition),
      sampleRows: rows
        .slice(0, options.limit)
        .map((values) => ({ id: String(values.id), values })),
    };
  }

  /** Chart-ready dataset + KPI total shared by every report source. */
  private shapeResult(
    buckets: ReportBucket[],
    rowCount: number,
    total: number,
    definition: ReportDefinition,
  ) {
    const grandTotal = buckets.reduce((sum, bucket) => sum + bucket.value, 0);
    return {
      labels: buckets.map((bucket) => bucket.label),
      values: buckets.map((bucket) => bucket.value),
      dataset: buckets.map((bucket) => ({
        ...bucket,
        share: grandTotal === 0 ? 0 : round2((bucket.value / grandTotal) * 100),
      })),
      total,
      rowCount,
      kpi: {
        value: total,
        rowCount,
        metricField: definition.metricField ?? null,
        aggregation: definition.aggregation,
        unit: null as string | null,
      },
    };
  }

  private countBy(values: string[]): Array<{ label: string; value: number }> {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts.entries()].map(([label, value]) => ({ label, value }));
  }

  private assertMetric(definition: ReportDefinition, sample: Record<string, unknown>) {
    if (definition.aggregation === "COUNT" || !definition.metricField) return;
    const keys = Object.keys(sample);
    if (keys.length > 0 && !keys.includes(definition.metricField)) {
      throw new BadRequestException(
        `ستون عددی «${definition.metricField}» در منبع انتخاب‌شده وجود ندارد.`,
      );
    }
  }

  private readBoundedInt(raw: unknown, fallback: number, min: number, max: number): number {
    const parsed = toNumeric(raw);
    if (parsed === null) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(parsed)));
  }

  // -------------------------------------------------------------------------
  // AI Analytics & Root Cause Analysis (`1x` General Skills, INTERACTIVE)
  // -------------------------------------------------------------------------

  /** `POST /nororeport/ai/analyze-metric` — diagnostics + persisted RCA row. */
  async analyzeMetric(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const goalId = typeof body.goalId === "string" ? body.goalId : null;
    const tableId = typeof body.tableId === "string" ? body.tableId : null;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const charge = await this.chargeGeneralSkill(tx, ctx);
      if (!charge.allowed) return { allowed: false, reason: charge.reason };

      const clearance = await this.resolveClearance(tx, ctx);
      const now = Date.now();
      const sla = await this.slaSnapshot(tx, ctx.tenantId);
      const tables = await this.tableVelocity(tx, ctx.tenantId, clearance, now);
      const metrics = await this.operationalMetrics(tx, ctx.tenantId, now);
      const goalDrift = await this.driftForGoal(tx, ctx.tenantId, goalId, now);

      const diagnosis: Diagnosis = diagnose({
        tables,
        sla,
        goalDrift,
        submissions: {
          last7: metrics.submissionVelocity.last7,
          prev7: metrics.submissionVelocity.prev7,
        },
        focusTableId: tableId,
        focusGoalId: goalId,
      });

      // Live LLM path: enrich the deterministic RCA with a redacted narrative.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: ReportAiSource = "deterministic-engine";
      let model: string | null = null;
      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            metric: diagnosis.metric,
            severity: diagnosis.severity,
            bottleneckModule: diagnosis.bottleneckModule,
            driftPct: diagnosis.driftPct,
            sla,
            goalDrift,
            tables,
            heuristicFinding: diagnosis.findingSummary,
            heuristicRecommendations: diagnosis.recommendations,
          },
          rules,
        );
        const llm = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROREPORT_RCA_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmRcaSchema, json),
          maxTokens: 1200,
        });
        if (llm.ok && llm.data) {
          source = "llm-gateway";
          model = llm.model;
          diagnosis.findingSummary = llm.data.findingSummary;
          if (llm.data.recommendations && llm.data.recommendations.length > 0) {
            diagnosis.recommendations = llm.data.recommendations.map((rec, index) => ({
              key: `llm_${index + 1}`,
              title: rec.title,
              detail: rec.detail ?? "",
            }));
          }
        }
      }

      const strategicGoalId = await this.ensureStrategicGoal(tx, ctx, goalId);
      if (!strategicGoalId) {
        throw new BadRequestException("ثبت تحلیل ریشه‌ای ممکن نشد؛ فضای کاری بدون هدف استراتژیک است.");
      }

      const agentMembershipId = await this.resolveAgentMembership(
        tx,
        ctx,
        (await this.goalOwner(tx, ctx.tenantId, goalId)) ?? ctx.actorMembershipId,
      );

      const insightId = randomUUID();
      await tx.insert(nororeportRcaInsights).values({
        id: insightId,
        tenantId: ctx.tenantId,
        strategicGoalId,
        agentMembershipId: agentMembershipId ?? ctx.actorMembershipId,
        bottleneckModule: diagnosis.bottleneckModule,
        bottleneckEntityId: diagnosis.bottleneckEntityId,
        findingSummary: diagnosis.findingSummary,
        suggestedActionPayload: diagnosis.suggestedAction,
        isApplied: false,
      });

      return {
        allowed: true,
        insightId,
        strategicGoalId,
        charged: charge.charged,
        creditMultiplier: 1,
        clearance,
        diagnosis,
        tables,
        metrics,
        source,
        model,
      };
    });
  }

  /** `POST /nororeport/ai/generate-report` — Persian prompt → report draft. */
  async generateReport(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 3) {
      throw new BadRequestException("برای طراحی هوشمند گزارش، توضیح درخواست خود را وارد کنید.");
    }
    const persist = body.persist !== false;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const charge = await this.chargeGeneralSkill(tx, ctx);
      if (!charge.allowed) return { allowed: false, reason: charge.reason };

      const clearance = await this.resolveClearance(tx, ctx);
      const tables = await this.visibleTableOptions(tx, ctx.tenantId, clearance);
      const { definition, rationale } = draftReportFromPrompt({
        prompt,
        tables,
        idFactory: () => randomUUID(),
      });

      // Live LLM path: refine the draft's field choices on a redacted context.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: ReportAiSource = "deterministic-engine";
      let model: string | null = null;
      let finalDefinition = definition;
      let finalRationale = rationale;

      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            prompt,
            availableTables: tables.map((t) => ({
              id: t.id,
              name: t.name,
              numericFields: t.numericFields.map((f) => f.label),
              groupFields: t.groupFields.map((f) => f.label),
            })),
            heuristicDraft: definition,
          },
          rules,
        );
        const llm = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROREPORT_DRAFT_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmReportDraftSchema, json),
          maxTokens: 900,
        });
        if (llm.ok && llm.data) {
          const validTableId =
            llm.data.sourceTableId && tables.some((t) => t.id === llm.data.sourceTableId)
              ? llm.data.sourceTableId
              : definition.sourceTableId ?? null;

          source = "llm-gateway";
          model = llm.model;
          finalDefinition = {
            id: definition.id,
            title: llm.data.title,
            sourceModule: llm.data.sourceModule,
            sourceTableId: validTableId ?? undefined,
            groupByField: llm.data.groupByField ?? definition.groupByField,
            aggregation: llm.data.aggregation === "MIN" || llm.data.aggregation === "MAX" ? "COUNT" : llm.data.aggregation,
            metricField: llm.data.aggregation === "COUNT" ? undefined : (llm.data.metricField ?? definition.metricField),
            chartType: llm.data.chartType,
          };
          finalRationale = llm.data.rationale || rationale;
        }
      }

      let dashboardId: string | null = null;
      if (persist) {
        const saved = await this.saveReport(tx, ctx.tenantId, finalDefinition);
        dashboardId = saved.dashboardId;
      }

      return {
        allowed: true,
        charged: charge.charged,
        creditMultiplier: 1,
        prompt,
        rationale: finalRationale,
        report: finalDefinition,
        dashboardId,
        tables,
        source,
        model,
      };
    });
  }

  /** Base NoroAI General Skill: strictly `1x` on the INTERACTIVE channel. */
  private async chargeGeneralSkill(tx: DbTransaction, ctx: SecurityContext) {
    const result = await this.creditMeter.charge(tx, {
      ctx,
      channel: "INTERACTIVE",
      baseCost: 1,
      creditMultiplier: 1,
    });
    return {
      allowed: result.allowed,
      charged: result.charged,
      reason: result.reason ?? "شارژ اعتبار ممکن نیست (سقف اعتبار ماهانه یا دسترسی غیرفعال).",
    };
  }

  // -------------------------------------------------------------------------
  // Report persistence + shared read helpers
  // -------------------------------------------------------------------------

  /** Upserts a report into the first canonical dashboard (lazily created). */
  private async saveReport(
    tx: DbTransaction,
    tenantId: string,
    definition: ReportDefinition,
  ): Promise<{ definition: ReportDefinition; dashboardId: string }> {
    const dashboards = await this.dashboardRows(tx, tenantId);
    const canonical =
      dashboards.find((d) => parseDashboardConfig(d.widgetsConfig).length > 0) ?? dashboards[0];

    if (!canonical) {
      const dashboardId = randomUUID();
      await tx.insert(nororeportDashboards).values({
        id: dashboardId,
        tenantId,
        title: CANONICAL_DASHBOARD_TITLE,
        widgetsConfig: writeDashboardConfig([definition]),
      });
      return { definition, dashboardId };
    }

    const existing = parseDashboardConfig(canonical.widgetsConfig);
    const next = existing.some((r) => r.id === definition.id)
      ? existing.map((r) => (r.id === definition.id ? definition : r))
      : [...existing, definition];

    await tx
      .update(nororeportDashboards)
      .set({ widgetsConfig: writeDashboardConfig(next) })
      .where(and(eq(nororeportDashboards.id, canonical.id), eq(nororeportDashboards.tenantId, tenantId)));

    return { definition, dashboardId: canonical.id };
  }

  private async dashboardRows(tx: DbTransaction, tenantId: string) {
    return tx
      .select({
        id: nororeportDashboards.id,
        strategicGoalId: nororeportDashboards.strategicGoalId,
        title: nororeportDashboards.title,
        widgetsConfig: nororeportDashboards.widgetsConfig,
        createdAt: nororeportDashboards.createdAt,
      })
      .from(nororeportDashboards)
      .where(eq(nororeportDashboards.tenantId, tenantId))
      .orderBy(nororeportDashboards.createdAt);
  }

  private flattenReports(
    dashboards: Array<{ id: string; title: string; widgetsConfig: unknown; createdAt: Date }>,
  ) {
    return dashboards.flatMap((dashboard) =>
      parseDashboardConfig(dashboard.widgetsConfig).map((report) => ({
        report,
        dashboardId: dashboard.id,
        dashboardTitle: dashboard.title,
        createdAt: dashboard.createdAt,
      })),
    );
  }

  /** Clearance-visible tables plus the fields the builder may aggregate on. */
  private async visibleTableOptions(
    tx: DbTransaction,
    tenantId: string,
    clearance: SensitivityLevel,
  ): Promise<DraftTableOption[]> {
    const rows = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
        isShadow: norodataTables.isShadow,
      })
      .from(norodataTables)
      .where(eq(norodataTables.tenantId, tenantId))
      .orderBy(norodataTables.name);

    return rows
      .filter((table) =>
        isSensitivityVisible(clearance, readColumnsSchema(table.columnsSchema).__classification.sensitivityLevel),
      )
      .map((table) => {
        const parsed = readColumnsSchema(table.columnsSchema);
        return {
          id: table.id,
          name: table.name,
          isShadow: table.isShadow,
          sensitivityLevel: parsed.__classification.sensitivityLevel,
          numericFields: parsed.columns
            .filter((column) =>
              ["number", "currency_irr", "formula"].includes(column.type),
            )
            .map((column) => ({ key: column.key, label: column.label })),
          groupFields: parsed.columns.map((column) => ({ key: column.key, label: column.label })),
        };
      });
  }

  /** Effective `data_sensitivity_clearance` of the calling member. */
  private async resolveClearance(tx: DbTransaction, ctx: SecurityContext): Promise<SensitivityLevel> {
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

    if (!member) return readClearance(null);
    return effectiveClearance(member);
  }

  /**
   * Reads the tenant's `pii_redaction_rules` (existing Zone 4 JSONB column) to
   * decide which categories the redactor masks before any outbound LLM call.
   */
  private async readRedactionRules(tx: DbTransaction, tenantId: string): Promise<PiiCategory[]> {
    const [settings] = await tx
      .select({ piiRedactionRules: aiTenantSettings.piiRedactionRules })
      .from(aiTenantSettings)
      .where(eq(aiTenantSettings.tenantId, tenantId))
      .limit(1);
    return this.redactor.rulesFrom(settings?.piiRedactionRules);
  }

  // -------------------------------------------------------------------------
  // Operational metrics (cross-spoke overview — read-only Drizzle objects)
  // -------------------------------------------------------------------------

  /** Submission velocity, active records, SLA compliance and drift counters. */
  private async operationalMetrics(tx: DbTransaction, tenantId: string, now: number) {
    const last7From = new Date(now - 7 * DAY_MS);
    const prev7From = new Date(now - 14 * DAY_MS);
    const last30From = new Date(now - 30 * DAY_MS);

    const [last7] = await tx
      .select({ value: count() })
      .from(noroformSubmissions)
      .where(
        and(eq(noroformSubmissions.tenantId, tenantId), gte(noroformSubmissions.createdAt, last7From)),
      );

    const [prev7] = await tx
      .select({ value: count() })
      .from(noroformSubmissions)
      .where(
        and(
          eq(noroformSubmissions.tenantId, tenantId),
          gte(noroformSubmissions.createdAt, prev7From),
          lt(noroformSubmissions.createdAt, last7From),
        ),
      );

    const [last30] = await tx
      .select({ value: count() })
      .from(noroformSubmissions)
      .where(
        and(eq(noroformSubmissions.tenantId, tenantId), gte(noroformSubmissions.createdAt, last30From)),
      );

    const [activeRecords] = await tx
      .select({ value: count() })
      .from(norodataRecords)
      .where(eq(norodataRecords.tenantId, tenantId));

    const sla = await this.slaSnapshot(tx, tenantId);

    const goals = await tx
      .select({
        id: coreStrategicGoals.id,
        title: coreStrategicGoals.title,
        status: coreStrategicGoals.status,
        currentValue: coreStrategicGoals.currentValue,
        targetValue: coreStrategicGoals.targetValue,
        periodStart: coreStrategicGoals.periodStart,
        periodEnd: coreStrategicGoals.periodEnd,
      })
      .from(coreStrategicGoals)
      .where(eq(coreStrategicGoals.tenantId, tenantId));

    const goalDrift = goals.map((goal) => computeGoalDrift(goal, now));
    const last7Count = Number(last7?.value ?? 0);
    const prev7Count = Number(prev7?.value ?? 0);

    return {
      submissionVelocity: {
        last7: last7Count,
        prev7: prev7Count,
        last30: Number(last30?.value ?? 0),
        ...computeDrift(last7Count, prev7Count),
      },
      activeRecords: Number(activeRecords?.value ?? 0),
      slaComplianceRate: sla.complianceRate,
      slaBreachRate: sla.breachRate,
      taskBreakdown: {
        pending: sla.pending,
        review: sla.review,
        approved: sla.approved,
        rejected: sla.rejected,
        avgDwellHours: sla.avgDwellHours,
      },
      goalDrift: {
        totals: goals.length,
        byStatus: this.countBy(goals.map((goal) => goal.status)),
        atRiskOrOffTrack: goalDrift.filter(
          (goal) => goal.status === "AT_RISK" || goal.status === "OFF_TRACK",
        ).length,
        worstPaceDriftPct:
          goalDrift.length === 0 ? 0 : Math.min(...goalDrift.map((goal) => goal.paceDriftPct)),
      },
    };
  }

  /** Task/instance SLA snapshot used by both the overview and the RCA engine. */
  private async slaSnapshot(tx: DbTransaction, tenantId: string): Promise<SlaSnapshot> {
    const tasks = await tx
      .select({
        status: noroflowTasks.status,
        createdAt: noroflowTasks.createdAt,
        completedAt: noroflowTasks.completedAt,
      })
      .from(noroflowTasks)
      .where(eq(noroflowTasks.tenantId, tenantId));

    const instances = await tx
      .select({ status: noroflowInstances.status })
      .from(noroflowInstances)
      .where(eq(noroflowInstances.tenantId, tenantId));

    return computeSlaSnapshot(tasks, instances);
  }

  /** Per-table record volume + recency (clearance-filtered). */
  private async tableVelocity(
    tx: DbTransaction,
    tenantId: string,
    clearance: SensitivityLevel,
    now: number,
  ): Promise<Array<TableVelocity & { sensitivityLevel: SensitivityLevel }>> {
    const tables = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
      })
      .from(norodataTables)
      .where(eq(norodataTables.tenantId, tenantId));

    const visible = tables.filter((table) =>
      isSensitivityVisible(
        clearance,
        readColumnsSchema(table.columnsSchema).__classification.sensitivityLevel,
      ),
    );

    const records = await tx
      .select({ tableId: norodataRecords.tableId, createdAt: norodataRecords.createdAt })
      .from(norodataRecords)
      .where(eq(norodataRecords.tenantId, tenantId));

    return visible.map((table) => {
      const rows = records.filter((record) => record.tableId === table.id);
      const last7 = rows.filter((record) => record.createdAt.getTime() >= now - 7 * DAY_MS).length;
      const prev7 = rows.filter(
        (record) =>
          record.createdAt.getTime() >= now - 14 * DAY_MS &&
          record.createdAt.getTime() < now - 7 * DAY_MS,
      ).length;
      const latest = rows.reduce<number>(
        (max, record) => Math.max(max, record.createdAt.getTime()),
        0,
      );

      return {
        tableId: table.id,
        tableName: table.name,
        total: rows.length,
        last7,
        prev7,
        staleDays: latest === 0 ? 0 : Math.floor((now - latest) / DAY_MS),
        sensitivityLevel: readColumnsSchema(table.columnsSchema).__classification.sensitivityLevel,
      };
    });
  }

  /** Goal drift for an explicit goal, else the tenant's worst drifting goal. */
  private async driftForGoal(
    tx: DbTransaction,
    tenantId: string,
    goalId: string | null,
    now: number,
  ): Promise<GoalDrift | null> {
    const columns = {
      id: coreStrategicGoals.id,
      title: coreStrategicGoals.title,
      status: coreStrategicGoals.status,
      currentValue: coreStrategicGoals.currentValue,
      targetValue: coreStrategicGoals.targetValue,
      periodStart: coreStrategicGoals.periodStart,
      periodEnd: coreStrategicGoals.periodEnd,
    };

    const [goal] = goalId
      ? await tx
          .select(columns)
          .from(coreStrategicGoals)
          .where(and(eq(coreStrategicGoals.id, goalId), eq(coreStrategicGoals.tenantId, tenantId)))
          .limit(1)
      : await tx
          .select(columns)
          .from(coreStrategicGoals)
          .where(
            and(
              eq(coreStrategicGoals.tenantId, tenantId),
              sql`${coreStrategicGoals.status} in ('AT_RISK', 'OFF_TRACK')`,
            ),
          )
          .orderBy(coreStrategicGoals.periodEnd)
          .limit(1);

    return goal ? computeGoalDrift(goal, now) : null;
  }

  private async firstGoalId(tx: DbTransaction, tenantId: string): Promise<string | null> {
    const [goal] = await tx
      .select({ id: coreStrategicGoals.id })
      .from(coreStrategicGoals)
      .where(eq(coreStrategicGoals.tenantId, tenantId))
      .orderBy(coreStrategicGoals.createdAt)
      .limit(1);
    return goal?.id ?? null;
  }

  /**
   * Resolves the strategic goal an RCA insight must reference, provisioning a
   * default "operational SLA compliance" goal for tenants that have none. The
   * 27-table schema is frozen, so this reuses `core_strategic_goals` — the same
   * row the AI diagnostics then measures — instead of inventing a new table.
   */
  private async ensureStrategicGoal(
    tx: DbTransaction,
    ctx: SecurityContext,
    goalId: string | null,
  ): Promise<string | null> {
    if (goalId) return goalId;

    const existing = await this.firstGoalId(tx, ctx.tenantId);
    if (existing) return existing;

    const id = randomUUID();
    const periodStart = new Date();
    const periodEnd = new Date(periodStart.getTime() + 90 * DAY_MS);

    await tx.insert(coreStrategicGoals).values({
      id,
      tenantId: ctx.tenantId,
      ownerMembershipId: ctx.actorMembershipId,
      title: "انطباق SLA عملیات (پایش خودکار)",
      metricUnit: "درصد",
      targetValue: "95",
      currentValue: "0",
      evaluationQueryConfig: {
        source_module: "NOROREPORT",
        metric: "sla_compliance",
        auto_provisioned: true,
      },
      periodStart: periodStart.toISOString().slice(0, 10),
      periodEnd: periodEnd.toISOString().slice(0, 10),
      status: "ON_TRACK",
    });

    return id;
  }

  private async goalOwner(
    tx: DbTransaction,
    tenantId: string,
    goalId: string | null,
  ): Promise<string | null> {
    if (!goalId) return null;
    const [goal] = await tx
      .select({ ownerMembershipId: coreStrategicGoals.ownerMembershipId })
      .from(coreStrategicGoals)
      .where(and(eq(coreStrategicGoals.id, goalId), eq(coreStrategicGoals.tenantId, tenantId)))
      .limit(1);
    return goal?.ownerMembershipId ?? null;
  }

  async evaluateGoal(ctx: SecurityContext, goalId: string, raw: unknown) {
    const body = this.parseEvaluateBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [goal] = await tx
        .select({
          id: coreStrategicGoals.id,
          title: coreStrategicGoals.title,
          targetValue: coreStrategicGoals.targetValue,
          ownerMembershipId: coreStrategicGoals.ownerMembershipId,
        })
        .from(coreStrategicGoals)
        .where(eq(coreStrategicGoals.id, goalId))
        .limit(1);
      if (!goal) throw new NotFoundException("هدف استراتژیک موردنظر یافت نشد.");

      const currentValue = body.currentValue;
      const targetValue = Number(goal.targetValue);
      const status = computeStatus(currentValue, targetValue);

      await tx
        .update(coreStrategicGoals)
        .set({ currentValue: String(currentValue), status })
        .where(eq(coreStrategicGoals.id, goalId));

      let rcaId: string | null = null;
      if (status === "AT_RISK" || status === "OFF_TRACK") {
        const agentMembershipId = await this.resolveAgentMembership(tx, ctx, goal.ownerMembershipId);
        const bottleneckModule = body.bottleneckModule ?? "NORODATA";
        const bottleneckEntityId = body.bottleneckEntityId ?? goalId;

        await domainEventBus.dispatch(
          {
            type: "goal.kpi_drifted",
            ctx,
            payload: {
              goalId,
              driftStatus: status,
              currentValue: String(currentValue),
              targetValue: String(targetValue),
              bottleneckModule,
              bottleneckEntityId,
            } satisfies GoalKpiDriftedPayload,
          },
          tx,
        );

        await this.creditMeter.charge(tx, {
          ctx,
          channel: "TRIGGER",
          baseCost: 1,
          agentMembershipId: agentMembershipId ?? undefined,
        });

        rcaId = randomUUID();
        await tx.insert(nororeportRcaInsights).values({
          id: rcaId,
          tenantId: ctx.tenantId,
          strategicGoalId: goalId,
          agentMembershipId: agentMembershipId ?? goal.ownerMembershipId,
          bottleneckModule,
          bottleneckEntityId,
          findingSummary:
            body.findingSummary ??
            `هدف «${goal.title}» دچار انحراف شده است (وضعیت ${status}؛ پیشرفت ${currentValue} از ${targetValue}).`,
          suggestedActionPayload: body.suggestedAction ?? {
            action: "review_bottleneck",
            module: bottleneckModule,
            entityId: bottleneckEntityId,
            goalId,
          },
          isApplied: false,
        });
      }

      return { goalId, status, currentValue, targetValue, rcaInsightId: rcaId };
    });
  }

  async applyInsight(ctx: SecurityContext, insightId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [insight] = await tx
        .select({
          id: nororeportRcaInsights.id,
          strategicGoalId: nororeportRcaInsights.strategicGoalId,
          bottleneckModule: nororeportRcaInsights.bottleneckModule,
          bottleneckEntityId: nororeportRcaInsights.bottleneckEntityId,
          suggestedActionPayload: nororeportRcaInsights.suggestedActionPayload,
        })
        .from(nororeportRcaInsights)
        .where(eq(nororeportRcaInsights.id, insightId))
        .limit(1);
      if (!insight) throw new NotFoundException("تحلیل ریشه‌ای موردنظر یافت نشد.");

      await tx
        .update(nororeportRcaInsights)
        .set({ isApplied: true })
        .where(eq(nororeportRcaInsights.id, insightId));

      const payload = (insight.suggestedActionPayload ?? {}) as Record<string, unknown>;
      const action = typeof payload.action === "string" ? payload.action : "review_bottleneck";

      return {
        insightId,
        applied: true,
        appliedAt: new Date().toISOString(),
        action: {
          key: action,
          module: insight.bottleneckModule,
          entityId: insight.bottleneckEntityId,
          goalId: insight.strategicGoalId,
          deepLink: this.deepLinkFor(insight.bottleneckModule, insight.bottleneckEntityId),
        },
      };
    });
  }

  /** Workspace deep link for one-click corrective action navigation. */
  private deepLinkFor(module: string, entityId: string): string {
    switch (module) {
      case "NOROFLOW":
        return `/flow?tab=inbox&record=${entityId}`;
      case "NORODATA":
        return `/data?table=${entityId}`;
      case "NOROFORM":
        return `/form?form=${entityId}`;
      default:
        return `/report?tab=overview&goal=${entityId}`;
    }
  }

  /** Resolve an active AI_AGENT membership, else the goal owner, else the actor. */
  private async resolveAgentMembership(
    tx: DbTransaction,
    ctx: SecurityContext,
    ownerMembershipId: string,
  ): Promise<string | null> {
    const [agent] = await tx
      .select({ id: tenantMemberships.id })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.tenantId, ctx.tenantId),
          eq(tenantMemberships.memberType, "AI_AGENT"),
          eq(tenantMemberships.status, "ACTIVE"),
        ),
      )
      .limit(1);
    return agent?.id ?? ownerMembershipId ?? ctx.actorMembershipId ?? null;
  }

  private async liveCounters(tx: DbTransaction, tenantId: string) {
    const [records] = await tx
      .select({ count: count() })
      .from(norodataRecords)
      .where(eq(norodataRecords.tenantId, tenantId));
    const [submissions] = await tx
      .select({ count: count() })
      .from(noroformSubmissions)
      .where(eq(noroformSubmissions.tenantId, tenantId));
    const [pendingTasks] = await tx
      .select({ count: count() })
      .from(noroflowTasks)
      .where(
        and(eq(noroflowTasks.tenantId, tenantId), eq(noroflowTasks.status, "PENDING")),
      );
    const [openInsights] = await tx
      .select({ count: count() })
      .from(nororeportRcaInsights)
      .where(
        and(eq(nororeportRcaInsights.tenantId, tenantId), eq(nororeportRcaInsights.isApplied, false)),
      );

    return {
      records: Number(records?.count ?? 0),
      submissions: Number(submissions?.count ?? 0),
      pendingTasks: Number(pendingTasks?.count ?? 0),
      openInsights: Number(openInsights?.count ?? 0),
    };
  }

  private parseEvaluateBody(raw: unknown): EvaluateGoalBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const currentValue = typeof body.currentValue === "number" ? body.currentValue : NaN;
    if (Number.isNaN(currentValue)) {
      throw new BadRequestException("مقدار جاری (currentValue) عددی لازم است.");
    }
    const bottleneckModule =
      typeof body.bottleneckModule === "string" ? body.bottleneckModule : undefined;
    const bottleneckEntityId =
      typeof body.bottleneckEntityId === "string" ? body.bottleneckEntityId : undefined;
    const findingSummary =
      typeof body.findingSummary === "string" ? body.findingSummary : undefined;
    const suggestedAction =
      body.suggestedAction && typeof body.suggestedAction === "object"
        ? (body.suggestedAction as Record<string, unknown>)
        : undefined;
    return { currentValue, bottleneckModule, bottleneckEntityId, findingSummary, suggestedAction };
  }
}

function computeStatus(current: number, target: number): DriftStatus {
  if (target <= 0) return current >= target ? "ACHIEVED" : "OFF_TRACK";
  if (current >= target) return "ACHIEVED";
  const ratio = current / target;
  if (ratio >= 0.8) return "ON_TRACK";
  if (ratio >= 0.5) return "AT_RISK";
  return "OFF_TRACK";
}
