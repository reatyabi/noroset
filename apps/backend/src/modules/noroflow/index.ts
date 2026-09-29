/**
 * NoroFlow — Spoke 3: workflow engine, unified inbox (human & agent tasks), SLA tracker.
 *
 * Listens to `form.submitted` to spawn instances + `NEEDS_HUMAN_REVIEW` tasks,
 * and records human corrections into `ai_feedback_memory` on review.
 */
export { NoroFlowModule } from "./noroflow.module";
export { NoroFlowService } from "./noroflow.service";

