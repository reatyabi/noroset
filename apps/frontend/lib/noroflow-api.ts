import { getJson, patchJson, postJson } from "@/lib/auth-client";

// ---------------------------------------------------------------------------
// Entity-driven workflow contract (Vertical Slice 6C)
// ---------------------------------------------------------------------------

export type StageAssigneeType = "ROLE" | "MEMBER" | "AI_AGENT";
export type StageAssigneeRole = "OWNER" | "ADMIN" | "MEMBER";
export type ConditionOp = "gt" | "lt" | "eq";
export type SlaStatus = "ON_TRACK" | "AT_RISK" | "BREACHED";
export type ReviewDecision = "APPROVE" | "REJECT" | "SEND_BACK";

export const ASSIGNEE_TYPE_LABELS: Record<StageAssigneeType, string> = {
  ROLE: "نقش سازمانی",
  MEMBER: "کاربر مشخص",
  AI_AGENT: "ایجنت هوش مصنوعی",
};

export const ASSIGNEE_ROLE_LABELS: Record<StageAssigneeRole, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  MEMBER: "عضو",
};

export const SLA_STATUS_LABELS: Record<SlaStatus, string> = {
  ON_TRACK: "در محدوده مجاز",
  AT_RISK: "در آستانه نقض",
  BREACHED: "نقض مهلت",
};

/** Full Tailwind badge classes per SLA state (workspace, light + dark). */
export const SLA_BADGE_CLASS: Record<SlaStatus, string> = {
  ON_TRACK: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  AT_RISK: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  BREACHED: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

export const INSTANCE_STATUS_LABELS: Record<string, string> = {
  RUNNING: "در جریان",
  COMPLETED: "تکمیل‌شده",
  REJECTED: "رد‌شده",
  SLA_BREACHED: "نقض مهلت",
};

export type StageConditionRule = {
  field: string;
  op: ConditionOp;
  value: string | number;
};

export type FlowStage = {
  id: string;
  order: number;
  title: string;
  targetStatusValue: string;
  assigneeType: StageAssigneeType;
  assigneeRole?: StageAssigneeRole;
  assigneeMembershipId?: string;
  slaHours: number;
  conditionRule?: StageConditionRule;
  instructions?: string;
};

export type StageProgressItem = {
  key: string;
  title: string;
  order: number;
  targetStatusValue: string;
  assigneeType: StageAssigneeType;
  slaHours: number;
  isCurrent: boolean;
  isComplete: boolean;
};

export type StageAgentOutput = {
  recommendation: "APPROVE" | "NEEDS_HUMAN_REVIEW";
  summary: string;
  checklist: string[];
  examinedFields: string[];
  confidence: number;
};

export type AiCaseSummary = {
  summary: string[];
  referralNote: string;
  generatedAt: string;
};

export type EmbeddedRecord = {
  id: string;
  tableId: string;
  data: Record<string, unknown>;
  updatedAt: string;
};

export type NoroFlowTask = {
  id: string;
  instanceId: string;
  stageKey: string;
  stageTitle: string;
  stageInstructions: string | null;
  stageTargetStatus: string | null;
  assigneeMembershipId: string;
  assigneeName: string | null;
  assigneeType: string | null;
  status: string;
  confidenceScore: string | null;
  reasoningSummary: string | null;
  decisionPayload: Record<string, unknown> | null;
  aiSuggestedOutput: StageAgentOutput | null;
  aiSummary: AiCaseSummary | null;
  createdAt: string;
  completedAt: string | null;
  dueAt: string | null;
  remainingHours: number | null;
  slaStatus: SlaStatus;
  elapsedPercent: number;
  definitionId: string | null;
  definitionTitle: string | null;
  entityStatusField: string | null;
  recordId: string | null;
  tableId: string | null;
  stageProgress: StageProgressItem[];
  record: EmbeddedRecord | null;
};

export type FlowDefinition = {
  id: string;
  title: string;
  isActive: boolean;
  alignedGoalId: string | null;
  createdAt: string;
  linkedTableId: string | null;
  linkedTableName: string | null;
  entityStatusField: string | null;
  entryStatusValue: string | null;
  rejectedStatusValue: string | null;
  completedStatusValue: string | null;
  defaultSlaHours: number;
  stages: FlowStage[];
  source: "TEMPLATE" | "AI" | "MANUAL" | "MARKETPLACE";
  activeInstances: number;
};

export type FlowTemplateSummary = {
  key: string;
  title: string;
  description: string;
  suggestedTableName: string;
  entityStatusField: string;
  entryStatusValue: string;
  completedStatusValue: string;
  stageCount: number;
  stageTitles: string[];
};

export type FlowTableCandidate = {
  id: string;
  name: string;
  columns: Array<{ key: string; label: string; type: string; options: string[] }>;
  suggestedStatusField: string | null;
  statusOptions: string[];
};

export type FlowTemplatesResult = {
  templates: FlowTemplateSummary[];
  tables: FlowTableCandidate[];
};

export type FlowInstance = {
  id: string;
  definitionId: string;
  definitionTitle: string | null;
  currentStageKey: string;
  currentStageTitle: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  dueAt: string | null;
  remainingHours: number | null;
  slaStatus: SlaStatus;
  elapsedPercent: number;
  entityStatusField: string | null;
  entityStatusValue: string | null;
  recordId: string | null;
  tableId: string | null;
  stageProgress: StageProgressItem[];
  history: Array<{
    stageKey: string;
    stageTitle: string;
    decision: string;
    fromStatusValue: string | null;
    toStatusValue: string | null;
    note?: string;
    at: string;
  }>;
  record: EmbeddedRecord | null;
};

/** Result of a 4-way review (`APPROVE` / `SEND_BACK` / `REJECT`). */
export type ReviewResult = {
  taskId: string;
  decision: ReviewDecision;
  status: string;
  nextStageKey: string | null;
  nextStageTitle: string | null;
  targetStatusValue: string | null;
  stageAgentRan: boolean;
  nextTaskId?: string;
};

export type GeneratedFlowResult = {
  prompt: string;
  title: string;
  description: string;
  entityStatusField: string;
  entryStatusValue: string;
  completedStatusValue: string;
  stages: FlowStage[];
  linkedTableId: string | null;
  linkedTableName: string | null;
  availableStatusOptions: string[];
  charged: number;
  creditMultiplier: number;
  source: string;
};

export type TaskSummaryResult = {
  taskId: string;
  instanceId: string;
  stageTitle: string;
  summary: string[];
  referralNote: string;
  charged: number;
  creditMultiplier: number;
  source: string;
};

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export function listDefinitions() {
  return getJson<FlowDefinition[]>("/noroflow/definitions");
}

export function listFlowTemplates() {
  return getJson<FlowTemplatesResult>("/noroflow/definitions/templates");
}

export function createDefinition(input: {
  title?: string;
  templateKey?: string;
  linkedTableId?: string | null;
  entityStatusField?: string | null;
  entryStatusValue?: string | null;
  completedStatusValue?: string | null;
  rejectedStatusValue?: string | null;
  defaultSlaHours?: number;
  stages?: FlowStage[];
  source?: "AI" | "MANUAL";
}) {
  return postJson<{
    definitionId: string;
    title: string;
    stageCount: number;
    source: string;
  }>("/noroflow/definitions", input);
}

export function updateDefinition(
  definitionId: string,
  input: {
    title?: string;
    stages?: FlowStage[];
    linkedTableId?: string | null;
    entityStatusField?: string | null;
    entryStatusValue?: string | null;
    completedStatusValue?: string | null;
    rejectedStatusValue?: string | null;
    defaultSlaHours?: number;
    isActive?: boolean;
  },
) {
  return patchJson<{ definitionId: string; title: string; stageCount: number }>(
    `/noroflow/definitions/${definitionId}`,
    input,
  );
}

/** Manual start of an entity-bound flow for a specific record. */
export function startDefinition(definitionId: string, recordId: string) {
  return postJson<{ instanceId: string; stageKey: string; definitionTitle: string }>(
    `/noroflow/definitions/${definitionId}/start`,
    { recordId },
  );
}

// ---------------------------------------------------------------------------
// Cartable + SLA Radar
// ---------------------------------------------------------------------------

export function listTasks() {
  return getJson<NoroFlowTask[]>("/noroflow/tasks");
}

export function listInstances() {
  return getJson<FlowInstance[]>("/noroflow/instances");
}

export function reviewTask(
  taskId: string,
  body: {
    decision: ReviewDecision;
    correctedOutput?: Record<string, unknown>;
    extractedRule?: string;
    note?: string;
  },
) {
  return postJson<ReviewResult>(`/noroflow/tasks/${taskId}/review`, body);
}

// ---------------------------------------------------------------------------
// General AI Skills (`1x`)
// ---------------------------------------------------------------------------

export function aiGenerateFlow(prompt: string, linkedTableId?: string | null) {
  return postJson<GeneratedFlowResult>(
    "/noroflow/ai/generate-flow",
    linkedTableId ? { prompt, linkedTableId } : { prompt },
  );
}

export function aiSummarizeTask(taskId: string) {
  return postJson<TaskSummaryResult>(`/noroflow/ai/summarize-task/${taskId}`, {});
}

