import { getJson, postJson } from "@/lib/auth-client";

export type NoroFlowTask = {
  id: string;
  instanceId: string;
  stageKey: string;
  assigneeMembershipId: string;
  status: string;
  confidenceScore: string | null;
  reasoningSummary: string | null;
  decisionPayload: Record<string, unknown> | null;
  createdAt: string;
  completedAt: string | null;
};

export type ReviewResult = {
  taskId: string;
  status: string;
};

export function listTasks() {
  return getJson<NoroFlowTask[]>("/noroflow/tasks");
}

export function reviewTask(
  taskId: string,
  body: { approved: boolean; correctedOutput?: Record<string, unknown>; extractedRule?: string },
) {
  return postJson<ReviewResult>(`/noroflow/tasks/${taskId}/review`, body);
}
