import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthenticatedRequest, SessionGuard } from '../core/auth/session.guard';
import { RealtimeService } from './realtime.service';

/**
 * Real-time SSE gateway + unread-notification endpoints. Every route is guarded
 * by `SessionGuard` and scoped to the caller's tenant via `securityContext`.
 */
@Controller('realtime')
@UseGuards(SessionGuard)
export class RealtimeController {
  constructor(private readonly service: RealtimeService) {}

  /** Long-lived SSE stream of the tenant's live domain events. */
  @Get('stream')
  stream(@Req() req: AuthenticatedRequest, @Res() res: Response): void {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    this.service.attachStream(req.securityContext!, req, res);
  }

  /** Unread ring-buffer for the signed-in member. */
  @Get('notifications')
  list(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listNotifications(req.securityContext!);
  }

  /** Marks alerts as read (all, or only the supplied `ids`). */
  @Post('notifications/read')
  markRead(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.markRead(req.securityContext!, raw);
  }
}
