import type { DbTransaction, SecurityContext } from '@noroset/db';

export type DomainEventType =
  | 'form.submitted'
  | 'record.created'
  | 'record.mutated'
  | 'record.status_updated'
  | 'flow.stage_entered'
  | 'goal.kpi_drifted';

/** Payload of `form.submitted` — dispatched by NoroForm, handled by NoroData/NoroFlow. */
export interface FormSubmittedPayload {
  submissionId: string;
  schemaId: string;
  linkedTableId: string | null;
  linkedFlowId: string | null;
  submissionPayload: Record<string, unknown>;
  captureChannel: 'WEB' | 'VOICE_AI' | 'VISION_OCR' | 'API';
  submittedByMembershipId: string | null;
}

/**
 * Payload of `record.created` — dispatched by NoroData when a brand-new row is
 * inserted (as opposed to an update). Slice 11 carves this out of
 * `record.mutated` so public-gateway automations can subscribe to *creation*
 * without re-firing on later edits.
 */
export interface RecordCreatedPayload {
  recordId: string;
  tableId: string;
  sourceSubmissionId: string | null;
  /** Snapshot of the freshly created `norodata_records.data`. */
  data?: Record<string, unknown>;
}

/** Payload of `record.mutated` — dispatched by NoroData after a record write. */
export interface RecordMutatedPayload {
  recordId: string;
  tableId: string;
  sourceSubmissionId: string | null;
  version: number;
  /** Snapshot of the record's JSONB data at mutation time (added by slice 6C). */
  data?: Record<string, unknown>;
}

/**
 * Payload of `record.status_updated` — the INBOUND command NoroFlow uses to ask
 * NoroData to write a new entity status without importing it directly.
 *
 * `domainEventBus.dispatch()` runs handlers synchronously inside the caller's
 * ACID transaction, so NoroData's handler performs the JSONB patch on the very
 * same `tx`. This is the canonical cross-spoke write path (ARCHITECTURE §6.3).
 */
export interface RecordStatusUpdatedPayload {
  recordId: string;
  tableId: string;
  /** Column key inside `norodata_records.data` holding the state, e.g. `status`. */
  statusField: string;
  /** The value to write (a stage's `targetStatusValue`). */
  statusValue: string;
  /** Membership whose action caused the change (for audit/`updated_by`). */
  actorMembershipId: string | null;
  /** Logical UUID → `noroflow_instances.id` for traceability. */
  flowInstanceId?: string | null;
}

/** Payload of `flow.stage_entered` — emitted after a stage transition commits. */
export interface FlowStageEnteredPayload {
  instanceId: string;
  definitionId: string;
  recordId: string | null;
  tableId: string | null;
  stageKey: string;
  stageTitle: string;
  targetStatusValue: string | null;
  assigneeMembershipId: string;
  /**
   * Who the stage belongs to. `EXTERNAL_API` stages (Slice 11) own no cartable
   * task, so `assigneeMembershipId` is carried purely for traceability.
   */
  assigneeType: 'ROLE' | 'MEMBER' | 'AI_AGENT' | 'EXTERNAL_API';
}


/** Payload of `goal.kpi_drifted` — dispatched by NoroReport when a strategic goal drifts. */
export interface GoalKpiDriftedPayload {
  goalId: string;
  driftStatus: 'AT_RISK' | 'OFF_TRACK';
  currentValue: string;
  targetValue: string;
  bottleneckModule: string;
  bottleneckEntityId: string;
}

export interface DomainEvent<TPayload> {
  type: DomainEventType;
  ctx: SecurityContext;
  payload: TPayload;
}

type EventHandler = (event: DomainEvent<unknown>, tx: DbTransaction) => Promise<void>;

/**
 * In-process ACID event dispatcher. Cross-module chains execute synchronously
 * inside the same PostgreSQL transaction — no external message brokers.
 * Spoke modules MUST communicate through this bus, never via direct imports
 * of another spoke's services or tables.
 */
class InProcessEventBus {
  private handlers: Map<DomainEventType, EventHandler[]> = new Map();

  register(type: DomainEventType, handler: EventHandler): void {
    const existing = this.handlers.get(type) ?? [];
    this.handlers.set(type, [...existing, handler]);
  }

  async dispatch(event: DomainEvent<unknown>, tx: DbTransaction): Promise<void> {
    const listeners = this.handlers.get(event.type) ?? [];
    for (const handler of listeners) {
      await handler(event, tx);
    }
  }
}

export const domainEventBus = new InProcessEventBus();
