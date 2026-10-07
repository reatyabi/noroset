/**
 * Pure, dependency-free real-time message contracts and helpers.
 *
 * Kept free of NestJS / database imports so the verification script can
 * exercise the envelope mapping and ring-buffer logic entirely offline.
 */
import type {
  DomainEvent,
  FlowStageEnteredPayload,
  FormSubmittedPayload,
  GoalKpiDriftedPayload,
  RecordCreatedPayload,
  RecordMutatedPayload,
  RecordStatusUpdatedPayload,
} from '../core/events';

/** PostgreSQL channel every real-time event is broadcast on. */
export const NOTIFICATION_CHANNEL = 'realtime_events';

/** Maximum unread alerts kept per membership ring-buffer. */
export const MAX_NOTIFICATIONS = 20;

/**
 * An unread alert stored in `tenant_memberships.permissions.notifications` and
 * streamed over SSE. `id` is deterministic per event instance so duplicate
 * deliveries (multiple tabs / reconnects) collapse into a single entry.
 */
export interface RealtimeNotification {
  id: string;
  type: string;
  tenantId: string;
  module: string;
  entityId: string;
  title: string;
  message: string;
  ts: string;
  read?: boolean;
  /**
   * When the event targets a specific human member (e.g. a flow task assigned
   * to a role/member), this is that member's `tenant_memberships.id`. Targeted
   * alerts are persisted inside the emitting ACID transaction (offline-safe);
   * `null`/`undefined` means the event is ambient (tenant-wide) and is only
   * persisted opportunistically to connected members.
   */
  targetMembershipId?: string | null;
}

/**
 * Maps a domain event to a notification envelope, or `null` when the event
 * should not be broadcast. The `id` is derived from event-instance fields so
 * the ring-buffer dedupe is stable across redundant deliveries.
 */
export function buildNotificationEnvelope(event: DomainEvent<unknown>): RealtimeNotification | null {
  const tenantId = event.ctx.tenantId;
  const ts = new Date().toISOString();

  switch (event.type) {
    case 'form.submitted': {
      const p = event.payload as FormSubmittedPayload;
      return {
        id: `sub:${p.submissionId}`,
        type: event.type,
        tenantId,
        module: 'NOROFORM',
        entityId: p.submissionId,
        title: 'ثبت فرم جدید',
        message: 'یک پاسخ جدید برای فرم دریافت شد.',
        ts,
      };
    }
    case 'record.created': {
      const p = event.payload as RecordCreatedPayload;
      return {
        id: `rec:${p.recordId}`,
        type: event.type,
        tenantId,
        module: 'NORODATA',
        entityId: p.recordId,
        title: 'رکورد جدید',
        message: 'یک رکورد جدید ایجاد شد.',
        ts,
      };
    }
    case 'record.mutated': {
      const p = event.payload as RecordMutatedPayload;
      return {
        id: `rec:${p.recordId}:v${p.version}`,
        type: event.type,
        tenantId,
        module: 'NORODATA',
        entityId: p.recordId,
        title: 'به‌روزرسانی رکورد',
        message: 'یک رکورد تغییر کرد.',
        ts,
      };
    }
    case 'record.status_updated': {
      const p = event.payload as RecordStatusUpdatedPayload;
      return {
        id: `rec:${p.recordId}:${p.statusField}:${p.statusValue}`,
        type: event.type,
        tenantId,
        module: 'NORODATA',
        entityId: p.recordId,
        title: 'تغییر وضعیت رکورد',
        message: 'وضعیت یک رکورد به‌روزرسانی شد.',
        ts,
      };
    }
    case 'flow.stage_entered': {
      const p = event.payload as FlowStageEnteredPayload;
      // A task assigned to a human (role/member) is a *targeted* alert that
      // must survive an offline window — so it is persisted inside the emitting
      // transaction. AI-agent / external-API stages carry no human assignee and
      // stay ambient (broadcast transiently only).
      const isHumanAssignee = p.assigneeType === 'ROLE' || p.assigneeType === 'MEMBER';
      return {
        id: `flow:${p.instanceId}:${p.stageKey}`,
        type: event.type,
        tenantId,
        module: 'NOROFLOW',
        entityId: p.instanceId,
        title: 'وظیفه جدید در کارتابل',
        message: p.stageTitle ? `مرحله «${p.stageTitle}» وارد شد.` : 'یک مرحله جدید از فرایند آغاز شد.',
        ts,
        targetMembershipId: isHumanAssignee ? p.assigneeMembershipId : null,
      };
    }
    case 'goal.kpi_drifted': {
      const p = event.payload as GoalKpiDriftedPayload;
      return {
        id: `goal:${p.goalId}:${p.driftStatus}`,
        type: event.type,
        tenantId,
        module: 'NOROREPORT',
        entityId: p.goalId,
        title: 'هشدار انحراف شاخص',
        message: 'یک هدف استراتژیک از مسیر خارج شد.',
        ts,
      };
    }
    default:
      return null;
  }
}

/** Coerces an unknown JSONB value into a valid notification array. */
export function readNotificationList(value: unknown): RealtimeNotification[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (n): n is RealtimeNotification =>
      !!n && typeof n === 'object' && typeof (n as RealtimeNotification).id === 'string',
  );
}

/**
 * Prepends `next` to the ring-buffer, deduping by `id` and capping the list at
 * `MAX_NOTIFICATIONS` (newest first).
 */
export function appendNotification(
  current: RealtimeNotification[],
  next: RealtimeNotification,
): RealtimeNotification[] {
  const withoutDuplicate = current.filter((n) => n.id !== next.id);
  return [next, ...withoutDuplicate].slice(0, MAX_NOTIFICATIONS);
}

/**
 * Marks notifications as read. When `ids` is omitted (or empty) every entry is
 * marked read; otherwise only the matching ids.
 */
export function markNotificationsRead(
  current: RealtimeNotification[],
  ids?: string[],
): RealtimeNotification[] {
  if (!ids || ids.length === 0) return current.map((n) => ({ ...n, read: true }));
  const idSet = new Set(ids);
  return current.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n));
}

/** Formats a single Server-Sent Event `data:` frame (default `message` event). */
export function formatSseEvent(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}
