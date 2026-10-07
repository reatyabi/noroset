import { Module } from '@nestjs/common';
import { AuthModule } from '../core/auth/auth.module';
import { RealtimeController } from './realtime.controller';
import { RealtimeService } from './realtime.service';

/**
 * Real-Time Engine & Live Notifications (Vertical Slice 15).
 *
 * Broadcasts in-process domain events via PostgreSQL `LISTEN/NOTIFY` and
 * streams them to the browser over SSE. Unread alerts are stored in a bounded
 * ring-buffer inside `tenant_memberships.permissions.notifications` (JSONB) —
 * zero new tables, zero new columns.
 */
@Module({
  imports: [AuthModule],
  controllers: [RealtimeController],
  providers: [RealtimeService],
})
export class RealtimeModule {}
