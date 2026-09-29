import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { TenancyService } from './tenancy.service';
import {
  parseAddMemberBody,
  parseCreateOrganizationBody,
  parseCreateWorkspaceBody,
  parseUpdateCurrentTenantBody,
} from './dto';

/**
 * NoroCore tenancy endpoints — the 2-tier hierarchy (`سازمان / کسب‌وکار` →
 * `فضای کاری`) built on `tenants.parent_tenant_id`.
 *
 * Every mutation is gated by `SessionGuard` plus an explicit OWNER/ADMIN check
 * on the target tenant; reads/writes of tenant-scoped tables run inside
 * `withTenantTransaction` so RLS is always active.
 */
@Controller('core')
@UseGuards(SessionGuard)
export class TenancyController {
  constructor(private readonly service: TenancyService) {}

  /** Tier 1 + Tier 2 tree of the signed-in user, with the active rows marked. */
  @Get('hierarchy')
  hierarchy(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getHierarchy(req.securityContext!, session.userId);
  }

  /** Creates a top-level Business/Organization and provisions its OWNER + wallet. */
  @Post('organizations')
  createOrganization(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createOrganization(req.securityContext!, session.userId, parseCreateOrganizationBody(raw));
  }

  /** Creates an isolated child workspace inside an organization the caller manages. */
  @Post('organizations/:orgId/workspaces')
  createWorkspace(@Param('orgId') orgId: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    return this.service.createWorkspace(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      session.userId,
      orgId,
      parseCreateWorkspaceBody(raw),
    );
  }

  /** Edits the currently active organization or workspace (name, slug, branding). */
  @Patch('workspaces/current')
  updateCurrent(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateCurrentTenant(req.securityContext!, session.userId, parseUpdateCurrentTenantBody(raw));
  }

  /** Members of the active tenant (humans + hired AI agents). */
  @Get('members')
  listMembers(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listMembers(req.securityContext!);
  }

  /** Adds a human member to the active tenant with credit RBAC + AI tier. */
  @Post('members')
  addMember(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const session = req.session!;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.addMember(req.securityContext!, session.userId, parseAddMemberBody(raw));
  }
}
