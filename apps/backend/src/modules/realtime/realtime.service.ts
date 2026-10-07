import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { tenantMemberships, type DbTransaction, type SecurityContext } from '@noroset/db';
import { DatabaseService } from '../../database/database.service';
import { domainEventBus, type DomainEventType } from '../core/events';
import {
  NOTIFICATION_CHANNEL,
  appendNotification,
  buildNotificationEnvelope,
  formatSseEvent,
  markNotificationsRead,
  readNotificationList,
  type RealtimeNotification,
} from './realtime-messages';

/** Domain events that are worth broadcasting to the live workspace. */
const BROADCAST_EVENT_TYPES: DomainEventType[] = [
  'form.submitted',
  'record.created',
  'record.mutated',
  'record.status_updated',
  'flow.stage_entered',
  'goal.kpi_drifted',
];

interface SseConnection {
  id: string;
  res: Response;
  tenantId: string;
  membershipId: string;
  heartbeat: NodeJS.Timeout;
}

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger('Realtime');
  private listener: PoolClient | null = null;
  private readonly connections = new Map<string, SseConnection>();

  constructor(private readonly databaseService: DatabaseService) {
    // Registers the NOTIFY broadcast inside the event bus so it runs within the
    // caller's ACID transaction — `pg_notify` is delivered on COMMIT, so only
    // committed changes ever reach the frontend.
    for (const type of BROADCAST_EVENT_TYPES) {
      domainEventBus.register(type, async (event, tx) => {
        const envelope = buildNotificationEnvelope(event);
        if (!envelope) return;
        await tx.execute(
          sql`SELECT pg_notify(${NOTIFICATION_CHANNEL}, ${JSON.stringify(envelope)})`,
        );
        // Offline-safe persistence: a *targeted* alert (e.g. a task assigned to
        // a human) is appended to that member's ring-buffer here, inside the
        // same transaction that emitted the event — so it survives even if the
        // assignee is not connected right now.
        if (envelope.targetMembershipId) {
          await this.appendToMembership(tx, envelope.targetMembershipId, envelope);
        }
      });
    }
  }

  /**
   * Appends a notification to a single membership's bounded ring-buffer within
   * the supplied transaction (RLS already scoped to the caller's tenant).
   */
  private async appendToMembership(
    tx: DbTransaction,
    membershipId: string,
    notification: RealtimeNotification,
  ): Promise<void> {
    const [membership] = await tx
      .select({ permissions: tenantMemberships.permissions })
      .from(tenantMemberships)
      .where(eq(tenantMemberships.id, membershipId))
      .limit(1);
    if (!membership) return;

    const permissions = (membership.permissions ?? {}) as Record<string, unknown>;
    const current = readNotificationList(permissions.notifications);
    const next = appendNotification(current, { ...notification, read: false });
    await tx
      .update(tenantMemberships)
      .set({ permissions: { ...permissions, notifications: next } })
      .where(eq(tenantMemberships.id, membershipId));
  }

  onModuleDestroy(): void {
    this.releaseListener();
  }

  // -------------------------------------------------------------------------
  // SSE gateway
  // -------------------------------------------------------------------------

  attachStream(ctx: SecurityContext, req: Request, res: Response): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    res.write(formatSseEvent({ type: 'connected', tenantId: ctx.tenantId }));

    const connection: SseConnection = {
      id: randomUUID(),
      res,
      tenantId: ctx.tenantId,
      membershipId: ctx.actorMembershipId,
      heartbeat: setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          /* client gone — cleaned up on 'close' */
        }
      }, 15_000),
    };
    this.connections.set(connection.id, connection);

    req.on('close', () => this.detach(connection.id));

    void this.ensureListener().catch((err) => {
      this.logger.warn(`ensureListener failed: ${err instanceof Error ? err.message : 'unknown'}`);
    });
  }

  private detach(id: string): void {
    const connection = this.connections.get(id);
    if (!connection) return;
    clearInterval(connection.heartbeat);
    this.connections.delete(id);
    try {
      connection.res.end();
    } catch {
      /* already closed */
    }
    if (this.connections.size === 0) this.releaseListener();
  }

  private releaseListener(): void {
    if (!this.listener) return;
    const client = this.listener;
    this.listener = null;
    // UNLISTEN before returning the client to the pool so a future borrower of
    // the same pooled connection does not inherit a stale LISTEN subscription.
    void client
      .query(`UNLISTEN ${NOTIFICATION_CHANNEL}`)
      .catch(() => undefined)
      .finally(() => {
        try {
          client.release();
        } catch {
          /* ignore */
        }
      });
  }

  /** Lazily starts the single shared `LISTEN` connection for the process. */
  private async ensureListener(): Promise<void> {
    if (this.listener) return;
    const client = await this.databaseService.connectRealtimeClient();
    client.on('notification', (msg) => {
      if (msg.channel !== NOTIFICATION_CHANNEL || !msg.payload) return;
      void this.onNotify(msg.payload);
    });
    client.on('error', (err) => {
      this.logger.warn(`realtime listener error: ${err instanceof Error ? err.message : 'unknown'}`);
    });
    await client.query(`LISTEN ${NOTIFICATION_CHANNEL}`);
    this.listener = client;
    this.logger.log(`listening on channel "${NOTIFICATION_CHANNEL}"`);
  }

  private async onNotify(raw: string): Promise<void> {
    let envelope: RealtimeNotification;
    try {
      envelope = JSON.parse(raw) as RealtimeNotification;
    } catch {
      return;
    }
    if (!envelope || typeof envelope.tenantId !== 'string') return;

    for (const connection of this.connections.values()) {
      if (connection.tenantId !== envelope.tenantId) continue;
      try {
        connection.res.write(formatSseEvent(envelope));
      } catch {
        /* client gone — cleaned up on 'close' */
      }
      // Targeted alerts were already persisted inside the emitting transaction
      // (offline-safe); only ambient events are persisted opportunistically to
      // the members who happen to be connected right now.
      if (!envelope.targetMembershipId) {
        void this.persistUnread(connection, envelope);
      }
    }
  }

  /** Appends an *ambient* alert to a connected member's ring-buffer. */
  private async persistUnread(
    connection: SseConnection,
    envelope: RealtimeNotification,
  ): Promise<void> {
    try {
      await this.databaseService.withTenantTransaction(
        { tenantId: connection.tenantId, actorMembershipId: connection.membershipId },
        (tx) => this.appendToMembership(tx, connection.membershipId, envelope),
      );
    } catch (err) {
      this.logger.warn(
        `persistUnread failed: ${err instanceof Error ? err.message : 'unknown'}`,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Unread notification storage
  // -------------------------------------------------------------------------

  async listNotifications(ctx: SecurityContext): Promise<RealtimeNotification[]> {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [membership] = await tx
        .select({ permissions: tenantMemberships.permissions })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, ctx.actorMembershipId))
        .limit(1);
      return readNotificationList((membership?.permissions ?? {})['notifications']);
    });
  }

  async markRead(ctx: SecurityContext, raw: unknown): Promise<RealtimeNotification[]> {
    const body = (raw ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((x): x is string => typeof x === 'string')
      : undefined;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [membership] = await tx
        .select({ permissions: tenantMemberships.permissions })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, ctx.actorMembershipId))
        .limit(1);
      if (!membership) return [];

      const permissions = (membership.permissions ?? {}) as Record<string, unknown>;
      const current = readNotificationList(permissions.notifications);
      const next = markNotificationsRead(current, ids);
      await tx
        .update(tenantMemberships)
        .set({ permissions: { ...permissions, notifications: next } })
        .where(eq(tenantMemberships.id, ctx.actorMembershipId));
      return next;
    });
  }
}

