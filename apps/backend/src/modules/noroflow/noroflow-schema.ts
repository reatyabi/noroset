/**
 * NoroFlow — Entity-Driven Workflow JSONB contract (Vertical Slice 6C).
 *
 * The 27-table PostgreSQL schema is FROZEN, so entity bindings, stage
 * definitions, SLA rules and stage history all ride inside the EXISTING JSONB
 * columns — zero new tables, zero new columns:
 *
 *   noroflow_definitions.nodes_config  : FlowStage[]              (stages)
 *   noroflow_definitions.sla_config    : DefinitionSlaConfig      (entity binding)
 *   noroflow_instances.context_state   : InstanceContextState     (history + snapshot)
 *   noroflow_tasks.decision_payload    : TaskDecisionPayload      (AI output + review)
 *
 * All parsers here are tolerant: unknown/legacy shapes degrade to safe defaults
 * so pre-6C rows keep working with zero data migration.
 */

/** Who owns a stage — a role, a specific human member, a hired AI agent, or an external API call. */
export type StageAssigneeType = "ROLE" | "MEMBER" | "AI_AGENT" | "EXTERNAL_API";
export type StageAssigneeRole = "OWNER" | "ADMIN" | "MEMBER";
export type ConditionOp = "gt" | "lt" | "eq";

/**
 * Outbound side-effect executed by an `EXTERNAL_API` stage (Slice 11, Pillar 3).
 * The endpoint definition + secret names live in
 * `tenants.branding_tokens.norolink.endpoints[]`; the secret VALUE lives in the
 * encrypted unified vault and is never persisted here.
 */
export interface ExternalApiStageConfig {
  /** Logical id → `branding_tokens.norolink.endpoints[].id`. */
  endpointId: string;
  /** `{{record.mobile}}` / `{{record.order_id}}` style template. */
  payloadTemplate: string;
  /** Optional header overrides as `Name: template` lines (secrets excluded). */
  headerTemplate?: string;
  /** When set, a `2xx` response patches this `data` key before advancing. */
  responsePatchField?: string;
  /** Response body key copied into `responsePatchField` (defaults to body). */
  responsePatchPath?: string;
  /** When `false` (default) a failed call is recorded but the flow advances. */
  failFlowOnError?: boolean;
}


export interface StageConditionRule {
  /** A `norodata_records.data` key evaluated against `value`. */
  field: string;
  op: ConditionOp;
  value: string | number;
}

/** One node of `noroflow_definitions.nodes_config`. */
export interface FlowStage {
  id: string;
  order: number;
  title: string;
  /**
   * The value written into the bound entity's status column
   * (`noroflow_definitions.sla_config.entityStatusField`) when this stage is
   * entered — this is what makes `NoroFlow` entity-driven.
   */
  targetStatusValue: string;
  assigneeType: StageAssigneeType;
  assigneeRole?: StageAssigneeRole;
  assigneeMembershipId?: string;
  /** Stage deadline in hours from entry (drives the SLA Radar). */
  slaHours: number;
  conditionRule?: StageConditionRule;
  /** Persian guidance shown to the assignee in the cartable. */
  instructions?: string;
  /**
   * Outbound call configuration — REQUIRED when `assigneeType` is
   * `EXTERNAL_API` (Slice 11). Tolerantly parsed; unknown shapes are ignored.
   */
  externalApi?: ExternalApiStageConfig;
}

/**
 * Entity binding + entry trigger, stored in
 * `noroflow_definitions.sla_config` (a JSONB object, so this is additive).
 */
export interface DefinitionSlaConfig {
  /** Logical UUID → `norodata_tables.id` (no cross-spoke FK by design). */
  linkedTableId?: string | null;
  /** Column key in the bound table holding the entity's state, e.g. `status`. */
  entityStatusField?: string | null;
  /**
   * When a `record.mutated` event carries this status value in
   * `entityStatusField`, the engine auto-spawns an instance.
   */
  entryStatusValue?: string | null;
  /** Status written to the entity when the instance is rejected/terminated. */
  rejectedStatusValue?: string | null;
  /** Status written when the instance completes (optional). */
  completedStatusValue?: string | null;
  /** Default SLA (hours) applied when a stage declares none. */
  defaultSlaHours?: number;
}

/** A single audit entry in `noroflow_instances.context_state.history[]`. */
export interface StageHistoryEntry {
  stageKey: string;
  stageTitle: string;
  /** `SYSTEM` = auto-triggered spawn, otherwise the deciding membership id. */
  actorMembershipId: string | null;
  decision: "STARTED" | "APPROVE" | "SEND_BACK" | "REJECT";
  fromStatusValue: string | null;
  toStatusValue: string | null;
  note?: string;
  at: string;
}

/** Shape of `noroflow_instances.context_state`. */
export interface InstanceContextState {
  /** Snapshot of the bound entity's data at spawn time. */
  recordPayload?: Record<string, unknown>;
  /** Bound entity coordinates (logical UUIDs — no cross-spoke FK). */
  entityTableId?: string | null;
  entityStatusField?: string | null;
  /** Ordered audit trail (append-only). */
  history?: StageHistoryEntry[];
  [key: string]: unknown;
}

/** Shape of `noroflow_tasks.decision_payload`. */
export interface TaskDecisionPayload {
  /** Deterministic Stage Agent output awaiting human review. */
  aiSuggestedOutput?: Record<string, unknown>;
  /** `1x` AI case summary + suggested administrative referral note. */
  aiSummary?: {
    summary: string[];
    referralNote: string;
    generatedAt: string;
    /** Provenance (Vertical Slice 9): live LLM gateway or deterministic fallback. */
    source?: "llm-gateway" | "deterministic-engine";
    model?: string | null;
  };
  /** Human correction captured during review (feeds `ai_feedback_memory`). */
  humanReview?: { decision: string; note?: string; at: string };
  [key: string]: unknown;
}


// ---------------------------------------------------------------------------
// Tolerant parsers (untrusted JSONB -> typed contract)
// ---------------------------------------------------------------------------

export const ASSIGNEE_TYPES: StageAssigneeType[] = ["ROLE", "MEMBER", "AI_AGENT", "EXTERNAL_API"];
export const ASSIGNEE_ROLES: StageAssigneeRole[] = ["OWNER", "ADMIN", "MEMBER"];
export const CONDITION_OPS: ConditionOp[] = ["gt", "lt", "eq"];
export const DEFAULT_STAGE_SLA_HOURS = 24;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toPositiveHours(value: unknown, fallback: number): number {
  const hours = typeof value === "number" ? value : Number(value);
  return Number.isFinite(hours) && hours > 0 ? Math.min(hours, 24 * 365) : fallback;
}

/** Parses a stage's optional `EXTERNAL_API` outbound configuration. */
function parseExternalApi(raw: unknown): ExternalApiStageConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const endpointId = toText(raw.endpointId) || toText(raw.endpoint_id);
  if (!endpointId) return undefined;
  const payloadTemplate =
    typeof raw.payloadTemplate === "string"
      ? raw.payloadTemplate
      : typeof raw.payload_template === "string"
        ? raw.payload_template
        : "";
  const headerTemplate =
    typeof raw.headerTemplate === "string"
      ? raw.headerTemplate
      : typeof raw.header_template === "string"
        ? raw.header_template
        : undefined;
  const responsePatchField = toText(raw.responsePatchField) || undefined;
  const responsePatchPath = toText(raw.responsePatchPath) || undefined;

  return {
    endpointId,
    payloadTemplate,
    ...(headerTemplate !== undefined ? { headerTemplate } : {}),
    ...(responsePatchField ? { responsePatchField } : {}),
    ...(responsePatchPath ? { responsePatchPath } : {}),
    ...(raw.failFlowOnError === true ? { failFlowOnError: true } : {}),
  };
}

/** Parses a single stage, returning `null` when it has no usable identity. */
function parseStage(raw: unknown, index: number, defaultSlaHours: number): FlowStage | null {
  if (!isRecord(raw)) return null;

  const id = toText(raw.id) || toText(raw.stage) || toText(raw.key) || `stage_${index + 1}`;
  const title = toText(raw.title) || toText(raw.name) || id;
  const targetStatusValue = toText(raw.targetStatusValue) || toText(raw.statusValue);
  const assigneeType = ASSIGNEE_TYPES.includes(raw.assigneeType as StageAssigneeType)
    ? (raw.assigneeType as StageAssigneeType)
    : "ROLE";
  const assigneeRole = ASSIGNEE_ROLES.includes(raw.assigneeRole as StageAssigneeRole)
    ? (raw.assigneeRole as StageAssigneeRole)
    : undefined;
  const assigneeMembershipId = toText(raw.assigneeMembershipId) || undefined;

  let conditionRule: StageConditionRule | undefined;
  if (isRecord(raw.conditionRule)) {
    const field = toText(raw.conditionRule.field);
    const op = raw.conditionRule.op;
    const value = raw.conditionRule.value;
    if (
      field &&
      CONDITION_OPS.includes(op as ConditionOp) &&
      (typeof value === "string" || typeof value === "number")
    ) {
      conditionRule = { field, op: op as ConditionOp, value };
    }
  }

  const externalApi = parseExternalApi(raw.externalApi ?? raw.external_api);

  return {
    id,
    order: typeof raw.order === "number" ? raw.order : index,
    title,
    targetStatusValue,
    assigneeType,
    ...(assigneeRole ? { assigneeRole } : {}),
    ...(assigneeMembershipId ? { assigneeMembershipId } : {}),
    slaHours: toPositiveHours(raw.slaHours, defaultSlaHours),
    ...(conditionRule ? { conditionRule } : {}),
    ...(toText(raw.instructions) ? { instructions: toText(raw.instructions) } : {}),
    ...(externalApi ? { externalApi } : {}),
  };
}

/**
 * Parses `noroflow_definitions.nodes_config` into an ordered, de-duplicated
 * stage list. `defaultSlaHours` comes from `sla_config.defaultSlaHours`.
 */
export function parseStages(raw: unknown, defaultSlaHours = DEFAULT_STAGE_SLA_HOURS): FlowStage[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const stages: FlowStage[] = [];

  raw.forEach((entry, index) => {
    const stage = parseStage(entry, index, defaultSlaHours);
    if (!stage) return;
    let id = stage.id;
    while (seen.has(id)) id = `${stage.id}_${index + 1}`;
    seen.add(id);
    stages.push({ ...stage, id });
  });

  return stages
    .sort((a, b) => a.order - b.order)
    .map((stage, index) => ({ ...stage, order: index }));
}

/** Parses the entity binding + SLA defaults out of `sla_config`. */
export function parseSlaConfig(raw: unknown): DefinitionSlaConfig {
  const source = isRecord(raw) ? raw : {};
  const linkedTableId = toText(source.linkedTableId);
  const entityStatusField = toText(source.entityStatusField);

  return {
    linkedTableId: linkedTableId || null,
    entityStatusField: entityStatusField || null,
    entryStatusValue: toText(source.entryStatusValue) || null,
    rejectedStatusValue: toText(source.rejectedStatusValue) || null,
    completedStatusValue: toText(source.completedStatusValue) || null,
    defaultSlaHours: toPositiveHours(source.defaultSlaHours, DEFAULT_STAGE_SLA_HOURS),
  };
}

/** Writes the entity binding + SLA defaults back into `sla_config` JSONB. */
export function writeSlaConfig(config: DefinitionSlaConfig): Record<string, unknown> {
  return {
    linkedTableId: config.linkedTableId ?? null,
    entityStatusField: config.entityStatusField ?? null,
    entryStatusValue: config.entryStatusValue ?? null,
    rejectedStatusValue: config.rejectedStatusValue ?? null,
    completedStatusValue: config.completedStatusValue ?? null,
    defaultSlaHours: config.defaultSlaHours ?? DEFAULT_STAGE_SLA_HOURS,
  };
}

/** Reads the append-only stage audit trail from `context_state`. */
export function parseHistory(raw: unknown): StageHistoryEntry[] {
  const source = isRecord(raw) ? raw : {};
  if (!Array.isArray(source.history)) return [];
  return source.history.filter(
    (entry): entry is StageHistoryEntry => isRecord(entry) && typeof entry.stageKey === "string",
  );
}

/** Evaluates a stage's `conditionRule` against the bound entity's payload. */
export function evaluateCondition(
  rule: StageConditionRule | undefined,
  payload: Record<string, unknown>,
): boolean {
  if (!rule) return true;
  const actual = payload[rule.field];
  if (actual === undefined || actual === null) return false;

  if (rule.op === "eq") return String(actual) === String(rule.value);

  const left = Number(actual);
  const right = Number(rule.value);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  return rule.op === "gt" ? left > right : left < right;
}

/** Finds a stage by its `id` (the stage key stored on `noroflow_tasks`). */
export function findStage(stages: FlowStage[], stageKey: string | null | undefined): FlowStage | null {
  if (!stageKey) return null;
  return stages.find((stage) => stage.id === stageKey) ?? null;
}

/** The ordered successor of `stageKey`, or `null` when it is the last stage. */
export function nextStage(stages: FlowStage[], stageKey: string): FlowStage | null {
  const index = stages.findIndex((stage) => stage.id === stageKey);
  if (index < 0) return null;
  return stages[index + 1] ?? null;
}

// ---------------------------------------------------------------------------
// SLA math (shared by list endpoints + the frontend radar)
// ---------------------------------------------------------------------------

export type SlaStatus = "ON_TRACK" | "AT_RISK" | "BREACHED";

export interface SlaMetrics {
  dueAt: string | null;
  remainingHours: number | null;
  slaStatus: SlaStatus;
  /** 0–100 elapsed fraction of the stage's SLA window. */
  elapsedPercent: number;
}

/**
 * Computes SLA metrics for a task row. A task with no `due_at` (legacy rows)
 * reports `ON_TRACK` with null metrics rather than a false breach.
 */
export function computeSla(dueAt: Date | null, createdAt: Date, now = new Date()): SlaMetrics {
  if (!dueAt) {
    return { dueAt: null, remainingHours: null, slaStatus: "ON_TRACK", elapsedPercent: 0 };
  }

  const totalMs = dueAt.getTime() - createdAt.getTime();
  const remainingMs = dueAt.getTime() - now.getTime();
  const remainingHours = Math.round((remainingMs / 3_600_000) * 10) / 10;
  const elapsedPercent =
    totalMs <= 0 ? (remainingMs <= 0 ? 100 : 0) : Math.min(100, Math.max(0, ((totalMs - remainingMs) / totalMs) * 100));

  const slaStatus: SlaStatus =
    remainingMs <= 0 ? "BREACHED" : elapsedPercent >= 75 ? "AT_RISK" : "ON_TRACK";

  return {
    dueAt: dueAt.toISOString(),
    remainingHours,
    slaStatus,
    elapsedPercent: Math.round(elapsedPercent),
  };
}

