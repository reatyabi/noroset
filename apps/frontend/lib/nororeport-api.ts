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
};

export type EvaluateResult = {
  goalId: string;
  status: string;
  currentValue: number;
  targetValue: number;
  rcaInsightId: string | null;
};

export function getReportOverview() {
  return getJson<ReportOverview>("/nororeport/overview");
}

export function evaluateGoal(goalId: string, body: { currentValue: number }) {
  return postJson<EvaluateResult>(`/nororeport/goals/${goalId}/evaluate`, body);
}

export function applyInsight(insightId: string) {
  return postJson<{ insightId: string; applied: boolean }>(`/nororeport/insights/${insightId}/apply`, {});
}
