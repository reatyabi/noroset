import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { PositionsService } from './positions.service';
import {
  parseAssignPositionBody,
  parseCreatePositionBody,
  parseInvitePositionBody,
  parsePositionId,
} from './dto';

/**
 * Organizational positions (`پست سازمانی`) — Vertical Slice 8.
 *
 * A position is a real `tenant_memberships` row (HUMAN) that may be **empty**
 * (a "ghost" seat bound to a placeholder identity). This is what lets NoroFlow
 * assign `noroflow_tasks` to a position before any human accepts it, with zero
 * schema drift and no cross-spoke coupling.
 *
 * Every mutation is gated by `SessionGuard` + an OWNER/ADMIN check, and all
 * persistence runs inside `withTenantTransaction` so RLS is always active.
 */
@Controller('core/positions')
@UseGuards(SessionGuard)
export class PositionsController {
  constructor(private readonly service: PositionsService) {}

  /** All HUMAN seats of the active tenant — filled members and empty positions. */
  @Get()
  list(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listPositions(req.securityContext!);
  }

  /** Defines a new organizational position (an empty/ghost seat by default). */
  @Post()
  create(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    return this.service.createPosition(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      session.userId,
      parseCreatePositionBody(raw),
    );
  }

  /** Attaches an email invite to an existing empty position (row is preserved). */
  @Post(':id/invite')
  invite(@Param('id') id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    return this.service.inviteToPosition(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      session.userId,
      parsePositionId(id),
      parseInvitePositionBody(raw),
    );
  }

  /** Fills a position with a real human without changing the membership id. */
  @Post(':id/assign')
  assign(@Param('id') id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    return this.service.assignPosition(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      session.userId,
      parsePositionId(id),
      parseAssignPositionBody(raw),
    );
  }

  /**
   * Soft-deletes a position (`status = 'REVOKED'`). Never a hard delete —
   * historical `noroflow_tasks` keep their assignee reference for audit/SLA.
   */
  @Delete(':id')
  revoke(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    return this.service.revokePosition(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      session.userId,
      parsePositionId(id),
    );
  }
}
