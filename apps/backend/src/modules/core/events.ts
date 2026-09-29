import type { DbTransaction, SecurityContext } from '@noroset/db';

export type DomainEventType =
  | 'form.submitted'
  | 'record.mutated'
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

/** Payload of `record.mutated` — dispatched by NoroData after a record write. */
export interface RecordMutatedPayload {
  recordId: string;
  tableId: string;
  sourceSubmissionId: string | null;
  version: number;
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
