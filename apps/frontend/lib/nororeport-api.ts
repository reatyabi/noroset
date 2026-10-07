import { getJson, postJson } from "@/lib/auth-client";

export type StrategicGoal = {
  id: string;
  title: string;
  metricUnit: string;
  targetValue: string;
  currentValue: string;
  evaluationQueryConfig: Record<string, unknown>;
  periodStart: string;
  periodEnd: string;
  status: string;
  createdAt: string;
};

export type RcaInsight = {
  id: string;
  strategicGoalId: string;
  bottleneckModule: string;
  bottleneckEntityId: string;
  findingSummary: string;
  suggestedActionPayload: Record<string, unknown>;
  isApplied: boolean;
  createdAt: string;
};

export type ReportDashboard = {
  id: string;
  strategicGoalId: string | null;
  title: string;
  widgetsConfig: unknown[];
  createdAt: string;
};

export type ReportOverview = {
  goals: StrategicGoal[];
  dashboards: ReportDashboard[];
  insights: RcaInsight[];
  counters: {
    records: number;
    submissions: number;
    pendingTasks: number;
    openInsights: number;
  };
  metrics: ReportOverviewMetrics;
  goalDrift: GoalDrift[];
  clearance: string;
  reports: ReportListItem[];
};

export type ReportOverviewMetrics = {
  submissionVelocity: {
    last7: number;
    prev7: number;
    last30: number;
    delta: number;
    driftPct: number;
  };
  activeRecords: number;
  slaComplianceRate: number;
  slaBreachRate: number;
  taskBreakdown: {
    pending: number;
    review: number;
    approved: number;
    rejected: number;
    avgDwellHours: number;
  };
  goalDrift: {
    totals: number;
    byStatus: Array<{ label: string; value: number }>;
    atRiskOrOffTrack: number;
    worstPaceDriftPct: number;
  };
};

export type GoalDrift = {
  goalId: string;
  title: string;
  status: string;
  currentValue: number;
  targetValue: number;
  progressPct: number;
  expectedPct: number;
  paceDriftPct: number;
  daysRemaining: number;
};

export type RcaRecommendation = { key: string; title: string; detail: string };

export type MetricDiagnosis = {
  metric: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  bottleneckModule: string;
  bottleneckEntityId: string;
  bottleneckEntityLabel: string;
  findingSummary: string;
  driftPct: number;
  sla: {
    total: number;
    approved: number;
    rejected: number;
    pending: number;
    review: number;
    breachRate: number;
    complianceRate: number;
    avgDwellHours: number;
  };
  goalDrift: GoalDrift | null;
  recommendations: RcaRecommendation[];
  suggestedAction: Record<string, unknown>;
};

export type AnalyzeMetricResult =
  | { allowed: false; reason: string }
  | {
      allowed: true;
      insightId: string;
      strategicGoalId: string;
      charged: number;
      creditMultiplier: number;
      clearance: string;
      diagnosis: MetricDiagnosis;
      tables: Array<TableVelocity>;
      metrics: ReportOverviewMetrics;
      source: string;
    };

export type TableVelocity = {
  tableId: string;
  tableName: string;
  total: number;
  last7: number;
  prev7: number;
  staleDays: number;
  sensitivityLevel: string;
};

export type GenerateReportResult =
  | { allowed: false; reason: string }
  | {
      allowed: true;
      charged: number;
      creditMultiplier: number;
      prompt: string;
      rationale: string;
      report: ReportDefinition;
      dashboardId: string | null;
      tables: ReportTableOption[];
      source: string;
    };

export type ApplyInsightResult = {
  insightId: string;
  applied: boolean;
  appliedAt: string;
  action: {
    key: string;
    module: string;
    entityId: string;
    goalId: string;
    deepLink: string;
  };
};

export type EvaluateResult = {
  goalId: string;
  status: string;
  currentValue: number;
  targetValue: number;
  rcaInsightId: string | null;
};

// ---------------------------------------------------------------------------
// Dynamic Report & Chart Builder (Vertical Slice 7)
// ---------------------------------------------------------------------------

export type ReportSourceModule = "NORODATA" | "NOROFLOW" | "NOROFORM";
export type ReportAggregation = "SUM" | "AVG" | "COUNT";
export type ReportChartType = "BAR" | "LINE" | "PIE" | "KPI";

export const REPORT_SOURCE_LABELS: Record<ReportSourceModule, string> = {
  NORODATA: "نورودیتا (جدول داده)",
  NOROFLOW: "نوروفلو (فرآیند و کارتابل)",
  NOROFORM: "نوروفرم (ثبت‌های فرم)",
};

export const REPORT_AGGREGATION_LABELS: Record<ReportAggregation, string> = {
  COUNT: "تعداد (COUNT)",
  SUM: "جمع (SUM)",
  AVG: "میانگین (AVG)",
};

export const REPORT_CHART_LABELS: Record<ReportChartType, string> = {
  BAR: "ستونی (Bar)",
  LINE: "روندی (Line)",
  PIE: "سهمی (Pie)",
  KPI: "شاخص کلیدی (KPI)",
};

export type ReportDefinition = {
  id: string;
  title: string;
  sourceModule: ReportSourceModule;
  sourceTableId?: string;
  groupByField?: string;
  aggregation: ReportAggregation;
  metricField?: string;
  chartType: ReportChartType;
  filters?: Record<string, unknown>;
};

export type ReportListItem = {
  report: ReportDefinition;
  dashboardId: string;
  dashboardTitle: string;
  createdAt: string;
};

export type ReportFieldOption = { key: string; label: string };

/** Clearance-visible table option offered by the builder. */
export type ReportTableOption = {
  id: string;
  name: string;
  isShadow: boolean;
  sensitivityLevel: string;
  numericFields: ReportFieldOption[];
  groupFields: ReportFieldOption[];
};

export type ReportExecution = {
  reportId: string;
  title: string;
  chartType: ReportChartType;
  aggregation: ReportAggregation;
  sourceModule: ReportSourceModule;
  metricField: string | null;
  groupByField: string | null;
  clearance: string;
  generatedAt: string;
  blocked: boolean;
  blockedReason?: string;
  labels: string[];
  values: number[];
  dataset: Array<{ label: string; value: number; share: number }>;
  sampleRows: Array<{ id: string; values: Record<string, unknown> }>;
  total: number;
  rowCount: number;
  kpi: {
    value: number;
    rowCount: number;
    metricField: string | null;
    aggregation: ReportAggregation;
    unit: string | null;
  };
  page: number;
  limit: number;
  tableName?: string;
  metricLabel?: string | null;
  groupLabel?: string | null;
  instanceStatusBreakdown?: Array<{ label: string; value: number }>;
};

export type ReportListResult = {
  reports: ReportListItem[];
  tables: ReportTableOption[];
  clearance: string;
};

export function getReportOverview() {
  return getJson<ReportOverview>("/nororeport/overview");
}

export function evaluateGoal(goalId: string, body: { currentValue: number }) {
  return postJson<EvaluateResult>(`/nororeport/goals/${goalId}/evaluate`, body);
}

export function applyInsight(insightId: string) {
  return postJson<ApplyInsightResult>(`/nororeport/insights/${insightId}/apply`, {});
}

// ---------------------------------------------------------------------------
// Dynamic Report & Chart Builder
// ---------------------------------------------------------------------------

export function listReports() {
  return getJson<ReportListResult>("/nororeport/reports");
}

export function createReport(input: {
  title: string;
  sourceModule: ReportSourceModule;
  sourceTableId?: string;
  aggregation: ReportAggregation;
  groupByField?: string;
  metricField?: string;
  chartType: ReportChartType;
  filters?: Record<string, unknown>;
}) {
  return postJson<{ report: ReportDefinition; dashboardId: string; tables: ReportTableOption[] }>(
    "/nororeport/reports",
    input,
  );
}

/** URL state is ASCII (`?page=1&limit=25`); Persian numerals render in the UI. */
export function executeReport(reportId: string, options?: { page?: number; limit?: number }) {
  const params = new URLSearchParams();
  if (options?.page) params.set("page", String(options.page));
  if (options?.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  return getJson<ReportExecution>(
    `/nororeport/reports/${reportId}/execute${query ? `?${query}` : ""}`,
  );
}

// ---------------------------------------------------------------------------
// AI Analytics & RCA (`1x` General Skills)
// ---------------------------------------------------------------------------

export function aiAnalyzeMetric(input: { goalId?: string; tableId?: string } = {}) {
  return postJson<AnalyzeMetricResult>("/nororeport/ai/analyze-metric", input);
}

export function aiGenerateReport(prompt: string, persist = true) {
  return postJson<GenerateReportResult>("/nororeport/ai/generate-report", { prompt, persist });
}
