/**
 * NoroReport — Dynamic Report & Chart Builder JSONB contract.
 *
 * The 27-table PostgreSQL schema is FROZEN, so custom report definitions do NOT
 * get their own table. They live inside the existing
 * `nororeport_dashboards.widgets_config` JSONB column as a canonical envelope:
 *
 *   widgets_config = [
 *     { "__nororeport": true,
 *       "reports": [ { id, title, sourceModule, sourceTableId, aggregation,
 *                      groupByField, metricField, chartType, filters } ] }
 *   ]
 *
 * `widgets_config` is declared as a JSONB **array**, so the envelope is wrapped
 * in a single-element array. `parseDashboardConfig()` is legacy-tolerant: it
 * accepts a bare `ReportDefinition[]`, a bare envelope object, and skips any
 * pre-existing widget entries that are not NoroReport reports — nothing needs a
 * data migration.
 */
import { BadRequestException } from "@nestjs/common";

export const REPORT_SOURCE_MODULES = ["NORODATA", "NOROFLOW", "NOROFORM"] as const;
export type ReportSourceModule = (typeof REPORT_SOURCE_MODULES)[number];

export const REPORT_AGGREGATIONS = ["SUM", "AVG", "COUNT"] as const;
export type ReportAggregation = (typeof REPORT_AGGREGATIONS)[number];

export const REPORT_CHART_TYPES = ["BAR", "LINE", "PIE", "KPI"] as const;
export type ReportChartType = (typeof REPORT_CHART_TYPES)[number];

/** Reserved envelope key stored inside `nororeport_dashboards.widgets_config`. */
export const DASHBOARD_CONFIG_KEY = "__nororeport";

/** Title of the lazily created canonical dashboard that owns custom reports. */
export const CANONICAL_DASHBOARD_TITLE = "گزارش‌های پویا";

export interface ReportDefinition {
  id: string;
  title: string;
  sourceModule: ReportSourceModule;
  /** NORODATA: table UUID. NOROFORM: optional form (schema) UUID filter. */
  sourceTableId?: string;
  /**
   * Non-NORODATA group keys:
   *   NOROFLOW: `status` | `stage` | `definition`
   *   NOROFORM : `schema` | `channel` | `day`
   */
  groupByField?: string;
  aggregation: ReportAggregation;
  /** Numeric JSONB field aggregated by SUM/AVG (`data.<metricField>`). */
  metricField?: string;
  chartType: ReportChartType;
  /** Equality filters applied against the flattened record values / columns. */
  filters?: Record<string, unknown>;
}

export interface DashboardConfig {
  __nororeport: true;
  reports: ReportDefinition[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isReportSourceModule(value: unknown): value is ReportSourceModule {
  return typeof value === "string" && (REPORT_SOURCE_MODULES as readonly string[]).includes(value);
}

export function isReportAggregation(value: unknown): value is ReportAggregation {
  return typeof value === "string" && (REPORT_AGGREGATIONS as readonly string[]).includes(value);
}

export function isReportChartType(value: unknown): value is ReportChartType {
  return typeof value === "string" && (REPORT_CHART_TYPES as readonly string[]).includes(value);
}

function parseFilters(raw: unknown): Record<string, unknown> | undefined {
  if (!isRecord(raw)) return undefined;
  const entries = Object.entries(raw).filter(([key]) => key.length > 0);
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries);
}

/** Defensively parses one untrusted report object; `null` when unusable. */
export function parseReportDefinition(raw: unknown): ReportDefinition | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "string" && raw.id ? raw.id : null;
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!id || !title) return null;

  return {
    id,
    title: title.slice(0, 200),
    sourceModule: isReportSourceModule(raw.sourceModule) ? raw.sourceModule : "NORODATA",
    sourceTableId:
      typeof raw.sourceTableId === "string" && raw.sourceTableId ? raw.sourceTableId : undefined,
    groupByField:
      typeof raw.groupByField === "string" && raw.groupByField ? raw.groupByField : undefined,
    aggregation: isReportAggregation(raw.aggregation) ? raw.aggregation : "COUNT",
    metricField: typeof raw.metricField === "string" && raw.metricField ? raw.metricField : undefined,
    chartType: isReportChartType(raw.chartType) ? raw.chartType : "BAR",
    filters: parseFilters(raw.filters),
  };
}

/**
 * Reads the report list out of a raw `widgets_config` value, tolerating the
 * envelope shape, a bare array of reports, and unrelated legacy widgets.
 */
export function parseDashboardConfig(raw: unknown): ReportDefinition[] {
  const candidates: unknown[] = Array.isArray(raw) ? raw : [raw];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      const reports = candidate
        .map(parseReportDefinition)
        .filter((r): r is ReportDefinition => r !== null);
      if (reports.length > 0) return reports;
      continue;
    }
    if (!isRecord(candidate) || !Array.isArray(candidate.reports)) continue;
    return candidate.reports
      .map(parseReportDefinition)
      .filter((r): r is ReportDefinition => r !== null);
  }

  return [];
}

/** Serializes back to the canonical single-element envelope array. */
export function writeDashboardConfig(reports: ReportDefinition[]): DashboardConfig[] {
  return [{ [DASHBOARD_CONFIG_KEY]: true, reports }];
}

/**
 * Validates an incoming `POST /nororeport/reports` body. `id` is optional so the
 * API can mint one server-side; `title` is always required.
 */
export function parseReportInput(raw: unknown, idFactory: () => string): ReportDefinition {
  if (!isRecord(raw)) throw new BadRequestException("بدنه درخواست گزارش نامعتبر است.");

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (title.length < 2) throw new BadRequestException("عنوان گزارش لازم است.");

  if (raw.sourceModule !== undefined && !isReportSourceModule(raw.sourceModule)) {
    throw new BadRequestException("منبع گزارش باید یکی از NORODATA، NOROFLOW یا NOROFORM باشد.");
  }
  if (raw.aggregation !== undefined && !isReportAggregation(raw.aggregation)) {
    throw new BadRequestException("نوع تجمیع باید یکی از SUM، AVG یا COUNT باشد.");
  }
  if (raw.chartType !== undefined && !isReportChartType(raw.chartType)) {
    throw new BadRequestException("نوع نمودار باید یکی از BAR، LINE، PIE یا KPI باشد.");
  }

  const aggregation = isReportAggregation(raw.aggregation) ? raw.aggregation : "COUNT";
  if (aggregation !== "COUNT" && !(typeof raw.metricField === "string" && raw.metricField)) {
    throw new BadRequestException("برای تجمیع SUM/AVG انتخاب یک ستون عددی (metricField) لازم است.");
  }

  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : idFactory(),
    title: title.slice(0, 200),
    sourceModule: isReportSourceModule(raw.sourceModule) ? raw.sourceModule : "NORODATA",
    sourceTableId:
      typeof raw.sourceTableId === "string" && raw.sourceTableId ? raw.sourceTableId : undefined,
    groupByField:
      typeof raw.groupByField === "string" && raw.groupByField ? raw.groupByField : undefined,
    aggregation,
    metricField: typeof raw.metricField === "string" && raw.metricField ? raw.metricField : undefined,
    chartType: isReportChartType(raw.chartType) ? raw.chartType : "BAR",
    filters: parseFilters(raw.filters),
  };
}
