/**
 * NoroReport — deterministic analytics engine (`1x` base NoroAI).
 *
 * Mirrors `norodata-ai.engine.ts`: the LLM gateway is not wired in the MVP, so
 * every skill resolves deterministically. The credit deduction performed by
 * `NoroReportService` is real and happens inside the caller's ACID transaction.
 *
 * Everything here is PURE logic over already-fetched rows — no DB access, no new
 * tables/columns, so the frozen 27-table schema stays intact.
 */
import type { ReportDefinition } from "./report-schema";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const RESERVED_LINKS_KEY = "__links";

/**
 * Flattens a `norodata_records.data` payload into user-facing values.
 * Records written by NoroForm land as `{ values: {...} }`, so the envelope is
 * unwrapped before the reserved `__links` key is stripped.
 */
export function flattenRecordValues(data: unknown): Record<string, unknown> {
  if (!isRecord(data)) return {};
  const inner = isRecord(data.values) ? data.values : data;
  const clone: Record<string, unknown> = { ...inner };
  delete clone[RESERVED_LINKS_KEY];
  delete clone.values;
  return clone;
}

/** Persian-digit tolerant numeric coercion; `null` when not a finite number. */
export function toNumeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const digits = value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s\u066C]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(digits)) return null;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Equality filter test used by `ReportDefinition.filters`. */
export function matchesReportFilters(
  values: Record<string, unknown>,
  filters: Record<string, unknown> | undefined,
): boolean {
  if (!filters) return true;
  return Object.entries(filters).every(([key, expected]) => {
    const actual = values[key];
    if (Array.isArray(expected)) return expected.some((candidate) => candidate === actual);
    return String(actual ?? "") === String(expected ?? "");
  });
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// ---------------------------------------------------------------------------
// Grouping / aggregation
// ---------------------------------------------------------------------------

export interface ReportBucket {
  label: string;
  value: number;
}

const UNGROUPED_LABEL = "کل";

/**
 * Buckets rows by `groupByField` (or a single `کل` bucket when absent) and
 * aggregates via COUNT / SUM / AVG. Empty / missing group values fall into
 * «نامشخص» so the bucket totals always reconcile with the row count.
 */
export function aggregateRows(
  rows: Array<Record<string, unknown>>,
  definition: Pick<ReportDefinition, "aggregation" | "groupByField" | "metricField">,
): { buckets: ReportBucket[]; rowCount: number; total: number } {
  const groups = new Map<string, { count: number; sum: number; numeric: number }>();
  const groupByField = definition.groupByField;

  for (const row of rows) {
    const rawLabel = groupByField ? row[groupByField] : UNGROUPED_LABEL;
    const label =
      rawLabel === undefined || rawLabel === null || String(rawLabel).trim() === ""
        ? "نامشخص"
        : String(rawLabel);
    const bucket = groups.get(label) ?? { count: 0, sum: 0, numeric: 0 };
    bucket.count += 1;
    if (definition.metricField) {
      const metric = toNumeric(row[definition.metricField]);
      if (metric !== null) {
        bucket.sum += metric;
        bucket.numeric += 1;
      }
    }
    groups.set(label, bucket);
  }

  const buckets: ReportBucket[] = [...groups.entries()]
    .map(([label, bucket]) => {
      if (definition.aggregation === "SUM") return { label, value: round2(bucket.sum) };
      if (definition.aggregation === "AVG") {
        return { label, value: bucket.numeric === 0 ? 0 : round2(bucket.sum / bucket.numeric) };
      }
      return { label, value: bucket.count };
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "fa"));

  const total = round2(buckets.reduce((sum, bucket) => sum + bucket.value, 0));
  return { buckets, rowCount: rows.length, total };
}

// ---------------------------------------------------------------------------
// SLA + drift analytics used by the AI diagnostics / RCA skill
// ---------------------------------------------------------------------------

export interface SlaSnapshot {
  total: number;
  approved: number;
  rejected: number;
  pending: number;
  review: number;
  breachRate: number;
  complianceRate: number;
  avgDwellHours: number;
}

export function computeSlaSnapshot(
  tasks: Array<{ status: string; createdAt: Date; completedAt: Date | null }>,
  instances: Array<{ status: string }>,
): SlaSnapshot {
  const approved = tasks.filter((t) => t.status === "APPROVED").length;
  const rejected = tasks.filter((t) => t.status === "REJECTED").length;
  const pending = tasks.filter((t) => t.status === "PENDING" || t.status === "IN_PROGRESS").length;
  const review = tasks.filter((t) => t.status === "NEEDS_HUMAN_REVIEW").length;

  const closed = tasks.filter((t) => t.completedAt !== null);
  const avgDwellHours =
    closed.length === 0
      ? 0
      : round2(
          closed.reduce(
            (sum, t) => sum + ((t.completedAt as Date).getTime() - t.createdAt.getTime()),
            0,
          ) /
            closed.length /
            3_600_000,
        );

  const breached = instances.filter((i) => i.status === "SLA_BREACHED").length;
  const breachRate = instances.length === 0 ? 0 : round2((breached / instances.length) * 100);

  return {
    total: tasks.length,
    approved,
    rejected,
    pending,
    review,
    breachRate,
    complianceRate: round2(100 - breachRate),
    avgDwellHours,
  };
}

/** Growth / drift percentages between two comparable magnitudes. */
export function computeDrift(current: number, previous: number): { delta: number; driftPct: number } {
  const delta = round2(current - previous);
  if (previous === 0) return { delta, driftPct: current === 0 ? 0 : 100 };
  return { delta, driftPct: round2(((current - previous) / previous) * 100) };
}

export interface GoalDrift {
  goalId: string;
  title: string;
  status: string;
  currentValue: number;
  targetValue: number;
  progressPct: number;
  expectedPct: number;
  paceDriftPct: number;
  daysRemaining: number;
}

/** Expected-vs-actual pace for a strategic goal (OKR drift watchdog). */
export function computeGoalDrift(
  goal: {
    id: string;
    title: string;
    status: string;
    currentValue: string | number;
    targetValue: string | number;
    periodStart: string | Date;
    periodEnd: string | Date;
  },
  now: number = Date.now(),
): GoalDrift {
  const currentValue = toNumeric(goal.currentValue) ?? 0;
  const targetValue = toNumeric(goal.targetValue) ?? 0;
  const start = new Date(goal.periodStart).getTime();
  const end = new Date(goal.periodEnd).getTime();

  const progressPct = targetValue === 0 ? 0 : round2((currentValue / targetValue) * 100);
  const span = end - start;
  const expectedPct = span <= 0 ? 100 : clamp(round2(((now - start) / span) * 100), 0, 100);

  return {
    goalId: goal.id,
    title: goal.title,
    status: goal.status,
    currentValue,
    targetValue,
    progressPct,
    expectedPct,
    paceDriftPct: round2(progressPct - expectedPct),
    daysRemaining: Math.max(0, Math.ceil((end - now) / 86_400_000)),
  };
}
