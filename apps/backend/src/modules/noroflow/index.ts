/**
 * NoroFlow — Spoke 3: workflow engine, unified inbox (human & agent tasks), SLA tracker.
 *
 * Vertical Slice 6C — ENTITY-DRIVEN WORKFLOWS:
 *   • `form.submitted`      → spawns an instance (legacy NoroForm handoff).
 *   • `record.mutated`      → the entry trigger: a NoroData status change that
 *                             matches a definition's `entryStatusValue` spawns an
 *                             instance automatically.
 *   • 4-way review          → APPROVE advances the stage AND writes the new
 *                             `targetStatusValue` back onto the bound record via
 *                             the `record.status_updated` bus command;
 *                             SEND_BACK reworks the stage; REJECT terminates and
 *                             sets the entity's rejected status.
 *
 * Zero cross-spoke imports: entity writes travel through `modules/core/events.ts`.
 */
export { NoroFlowModule } from "./noroflow.module";
export { NoroFlowService, type DefinitionView, type ReviewDecision } from "./noroflow.service";
export { NoroFlowAiService } from "./noroflow-ai.service";
export {
  FLOW_TEMPLATES,
  findFlowTemplate,
  templateSlaConfig,
  templateStages,
  type FlowTemplate,
} from "./noroflow-templates";
export {
  computeSla,
  evaluateCondition,
  findStage,
  nextStage,
  parseHistory,
  parseSlaConfig,
  parseStages,
  writeSlaConfig,
  type DefinitionSlaConfig,
  type FlowStage,
  type InstanceContextState,
  type SlaMetrics,
  type SlaStatus,
  type StageAssigneeRole,
  type StageAssigneeType,
  type StageConditionRule,
  type StageHistoryEntry,
} from "./noroflow-schema";


