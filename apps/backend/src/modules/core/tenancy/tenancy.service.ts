import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  aiTenantSettings,
  platformUsers,
  tenantMemberships,
  tenants,
  withUserLookupTransaction,
  type DbTransaction,
  type SecurityContext,
} from '@noroset/db';
import { DatabaseService } from '../../../database/database.service';
import { hashPassword } from '../auth/password';
import { assertSlugAvailable, deriveChildSlug, slugify, uniqueSlug } from './slug';
import { ownerPermissions, provisionOwner, STARTER_CREDIT_CONFIG } from './provisioning';
import { isManagerRole, type HierarchyOrganization, type HierarchyResponse, type HierarchyTenant, type TenantMemberView, type TenantSummary } from './types';
import type { AddMemberBody, CreateOrganizationBody, CreateWorkspaceBody, UpdateCurrentTenantBody } from './dto';

/** `parent_tenant_id` of a Tier 1 organization/business is always `null`. */
export function isOrganization(row: { parentTenantId: string | null }): boolean {
  return row.parentTenantId === null;
}

@Injectable()
export class TenancyService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  // -------------------------------------------------------------------------
  // GET /core/hierarchy — the user's 2-tier tree (orgs + nested workspaces).
  // -------------------------------------------------------------------------
  async getHierarchy(ctx: SecurityContext, userId: string): Promise<HierarchyResponse> {
    // `tenant_memberships` is the only tenant-scoped table whose RLS policy also
    // matches on `user_id`, so a user-scoped transaction exposes every
    // membership this user holds — across all organizations AND workspaces.
    const memberships = await withUserLookupTransaction(this.db, userId, (tx) =>
      tx
        .select({
          tenantId: tenantMemberships.tenantId,
          roleName: tenantMemberships.roleName,
          status: tenantMemberships.status,
        })
        .from(tenantMemberships)
        .where(and(eq(tenantMemberships.userId, userId), eq(tenantMemberships.memberType, 'HUMAN'))),
    );

    const roleByTenant = new Map<string, { roleName: string; status: string }>();
    for (const m of memberships) {
      if (m.status !== 'ACTIVE') continue;
      // Prefer the strongest role when a user somehow holds two memberships.
      const existing = roleByTenant.get(m.tenantId);
      if (!existing || (existing.roleName !== 'OWNER' && m.roleName === 'OWNER')) {
        roleByTenant.set(m.tenantId, { roleName: m.roleName, status: m.status });
      }
    }

    const tenantIds = [...roleByTenant.keys()];
    if (tenantIds.length === 0) {
      return { organizations: [], activeOrganizationId: null, activeWorkspaceId: ctx.tenantId };
    }

    // Zone 1 `tenants` has no RLS, so one read resolves every row by id.
    const rows = await this.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        parentTenantId: tenants.parentTenantId,
        status: tenants.status,
        brandingTokens: tenants.brandingTokens,
        activeModules: tenants.activeModules,
        shadowModules: tenants.shadowModules,
      })
      .from(tenants)
      .where(inArray(tenants.id, tenantIds))
      .orderBy(asc(tenants.createdAt));

    const toHierarchyTenant = (row: (typeof rows)[number]): HierarchyTenant => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      parentTenantId: row.parentTenantId,
      roleName: roleByTenant.get(row.id)?.roleName ?? 'MEMBER',
      status: row.status,
      brandingTokens: row.brandingTokens,
      activeModules: row.activeModules,
      shadowModules: row.shadowModules,
      isActive: row.id === ctx.tenantId,
    });

    const organizations: HierarchyOrganization[] = rows
      .filter(isOrganization)
      .map((row) => ({ ...toHierarchyTenant(row), workspaces: [] }));

    const orgById = new Map(organizations.map((o) => [o.id, o]));
    for (const row of rows) {
      if (isOrganization(row)) continue;
      const parent = row.parentTenantId ? orgById.get(row.parentTenantId) : undefined;
      if (!parent) continue;
      parent.workspaces.push(toHierarchyTenant(row));
    }

    // If the session points at a child workspace, its parent org is "current".
    const activeOrgDirect = organizations.find((o) => o.id === ctx.tenantId);
    const activeOrgViaChild = organizations.find((o) => o.workspaces.some((w) => w.id === ctx.tenantId));

    return {
      organizations,
      activeOrganizationId: (activeOrgDirect ?? activeOrgViaChild)?.id ?? organizations[0]?.id ?? null,
      activeWorkspaceId: ctx.tenantId,
    };
  }

  // -------------------------------------------------------------------------
  // POST /core/organizations — Tier 1 root tenant + OWNER + starter wallet.
  // -------------------------------------------------------------------------
  async createOrganization(
    ctx: SecurityContext,
    userId: string,
    body: CreateOrganizationBody,
  ): Promise<{ organization: TenantSummary; membershipId: string; switched: boolean }> {
    const slug = body.slug ?? (await uniqueSlug(this.databaseService, slugify(body.name, 'org')));
    if (body.slug) await assertSlugAvailable(this.databaseService, slug);

    const [user] = await this.db
      .select({ fullName: platformUsers.fullName })
      .from(platformUsers)
      .where(eq(platformUsers.id, userId))
      .limit(1);
    if (!user) throw new NotFoundException('کاربر یافت نشد.');

    const [tenant] = await this.db
      .insert(tenants)
      .values({
        parentTenantId: null,
        name: body.name,
        slug,
        activeModules: ['NOROFORM'],
        shadowModules: ['NORODATA'],
        brandingTokens: body.brandingTokens ?? {},
      })
      .returning(this.tenantSummaryColumns());

    // Zone 2 provisioning must run with RLS pointed at the brand-new tenant.
    const membershipId = await this.databaseService.withTenantTransaction(
      { tenantId: tenant.id, actorMembershipId: randomUUID() },
      (tx) => provisionOwner(tx, { tenantId: tenant.id, userId, displayName: user.fullName }),
    );

    return { organization: tenant, membershipId, switched: body.switchSession && tenant.id !== ctx.tenantId };
  }

  // -------------------------------------------------------------------------
  // POST /core/organizations/:orgId/workspaces — Tier 2 child tenant.
  // -------------------------------------------------------------------------
  async createWorkspace(
    ctx: SecurityContext,
    userId: string,
    orgId: string,
    body: CreateWorkspaceBody,
  ): Promise<{ workspace: TenantSummary; membershipId: string; switched: boolean }> {
    const org = await this.requireManagedTenant(userId, orgId, 'کسب‌وکار موردنظر یافت نشد.');
    if (!isOrganization(org)) {
      throw new ConflictException('فضای کاری جدید فقط می‌تواند زیر یک کسب‌وکار ساخته شود.');
    }

    // `tenants.slug` is globally unique, so a bare `finance` would be usable by
    // exactly one business platform-wide. Prefix with the parent org's slug.
    const childSlug = body.slug
      ? await uniqueSlug(this.databaseService, deriveChildSlug(org.slug, body.slug))
      : await uniqueSlug(this.databaseService, deriveChildSlug(org.slug, slugify(body.name, 'ws')));

    const [user] = await this.db
      .select({ fullName: platformUsers.fullName })
      .from(platformUsers)
      .where(eq(platformUsers.id, userId))
      .limit(1);
    if (!user) throw new NotFoundException('کاربر یافت نشد.');

    const [workspace] = await this.db
      .insert(tenants)
      .values({
        parentTenantId: org.id,
        name: body.name,
        slug: childSlug,
        // A workspace inherits its business's module licences and brand.
        activeModules: org.activeModules.length > 0 ? [...org.activeModules] : ['NOROFORM'],
        shadowModules: [...org.shadowModules],
        brandingTokens: { ...org.brandingTokens, ...(body.brandingTokens ?? {}) },
      })
      .returning(this.tenantSummaryColumns());

    const membershipId = await this.databaseService.withTenantTransaction(
      { tenantId: workspace.id, actorMembershipId: randomUUID() },
      (tx) => provisionOwner(tx, { tenantId: workspace.id, userId, displayName: user.fullName }),
    );

    return { workspace, membershipId, switched: body.switchSession && workspace.id !== ctx.tenantId };
  }

  // -------------------------------------------------------------------------
  // PATCH /core/workspaces/current — edit the ACTIVE org or workspace.
  // -------------------------------------------------------------------------
  async updateCurrentTenant(
    ctx: SecurityContext,
    userId: string,
    body: UpdateCurrentTenantBody,
  ): Promise<TenantSummary> {
    const current = await this.requireManagedTenant(
      userId,
      ctx.tenantId,
      'فضای کاری فعال یافت نشد.',
      ctx.actorMembershipId,
    );

    if (body.slug && body.slug !== current.slug) {
      await assertSlugAvailable(this.databaseService, body.slug, current.id);
    }

    const [updated] = await this.db
      .update(tenants)
      .set({
        ...(body.name ? { name: body.name } : {}),
        ...(body.slug ? { slug: body.slug } : {}),
        // Merged, never replaced: the n8l link-box tokens survive a name edit.
        ...(body.brandingTokens
          ? { brandingTokens: { ...current.brandingTokens, ...body.brandingTokens } }
          : {}),
      })
      .where(eq(tenants.id, ctx.tenantId))
      .returning(this.tenantSummaryColumns());

    return updated;
  }

  // -------------------------------------------------------------------------
  // GET /core/members — members of the ACTIVE tenant (humans + AI agents).
  // -------------------------------------------------------------------------
  async listMembers(ctx: SecurityContext): Promise<TenantMemberView[]> {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: tenantMemberships.id,
          displayName: tenantMemberships.displayName,
          memberType: tenantMemberships.memberType,
          roleName: tenantMemberships.roleName,
          status: tenantMemberships.status,
          permissions: tenantMemberships.permissions,
          userId: tenantMemberships.userId,
          createdAt: tenantMemberships.createdAt,
        })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.tenantId, ctx.tenantId))
        .orderBy(asc(tenantMemberships.createdAt));

      const userIds = rows.map((r) => r.userId).filter((id): id is string => Boolean(id));
      const emails = new Map<string, string | null>();
      if (userIds.length > 0) {
        const users = await this.db
          .select({ id: platformUsers.id, email: platformUsers.email })
          .from(platformUsers)
          .where(inArray(platformUsers.id, userIds));
        for (const u of users) emails.set(u.id, u.email);
      }

      return rows.map((r) => {
        const p = (r.permissions ?? {}) as Record<string, unknown>;
        return {
          id: r.id,
          displayName: r.displayName,
          memberType: r.memberType,
          roleName: r.roleName,
          status: r.status,
          email: r.userId ? emails.get(r.userId) ?? null : null,
          aiTierAccess: typeof p.aiTierAccess === 'string' ? p.aiTierAccess : 'GENERAL_ONLY',
          monthlyCreditLimit: typeof p.monthlyCreditLimit === 'number' ? p.monthlyCreditLimit : 200,
          creditsUsedThisMonth: typeof p.creditsUsedThisMonth === 'number' ? p.creditsUsedThisMonth : 0,
          createdAt: r.createdAt.toISOString(),
        } satisfies TenantMemberView;
      });
    });
  }

  // -------------------------------------------------------------------------
  // POST /core/members — add a human member to the ACTIVE tenant.
  // -------------------------------------------------------------------------
  async addMember(
    ctx: SecurityContext,
    userId: string,
    body: AddMemberBody,
  ): Promise<{ member: TenantMemberView; createdUser: boolean }> {
    await this.requireManagedTenant(userId, ctx.tenantId, 'فضای کاری فعال یافت نشد.', ctx.actorMembershipId);

    const [existingUser] = await this.db
      .select({ id: platformUsers.id, fullName: platformUsers.fullName })
      .from(platformUsers)
      .where(eq(platformUsers.email, body.email))
      .limit(1);

    // A brand-new identity gets an unusable random password: the account exists
    // only as a membership target until the person is invited or resets it.
    // No plaintext secret is ever stored or returned.
    const createdUser = !existingUser;
    let resolvedUserId = existingUser?.id;
    if (!resolvedUserId) {
      const [created] = await this.db
        .insert(platformUsers)
        .values({
          email: body.email,
          fullName: body.fullName ?? body.email.split('@')[0],
          passwordHash: await hashPassword(`${randomUUID()}${randomUUID()}`),
        })
        .returning({ id: platformUsers.id });
      resolvedUserId = created.id;
    }
    const targetUserId = resolvedUserId;

    const member = await this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [duplicate] = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, ctx.tenantId),
            eq(tenantMemberships.memberType, 'HUMAN'),
            eq(tenantMemberships.userId, targetUserId),
          ),
        )
        .limit(1);
      if (duplicate) throw new ConflictException('این کاربر از قبل عضو این فضای کاری است.');

      const [row] = await tx
        .insert(tenantMemberships)
        .values({
          tenantId: ctx.tenantId,
          memberType: 'HUMAN',
          userId: targetUserId,
          displayName: body.fullName ?? existingUser?.fullName ?? body.email.split('@')[0],
          roleName: body.roleName,
          permissions: {
            ...ownerPermissions(),
            // A plain MEMBER gets no wildcard scope; OWNER/ADMIN manage the tenant.
            scopes: body.roleName === 'MEMBER' ? [] : ['*'],
            aiTierAccess: body.aiTierAccess,
            monthlyCreditLimit: body.monthlyCreditLimit,
          },
        })
        .returning({
          id: tenantMemberships.id,
          displayName: tenantMemberships.displayName,
          memberType: tenantMemberships.memberType,
          roleName: tenantMemberships.roleName,
          status: tenantMemberships.status,
          createdAt: tenantMemberships.createdAt,
        });

      return {
        id: row.id,
        displayName: row.displayName,
        memberType: row.memberType,
        roleName: row.roleName,
        status: row.status,
        email: body.email,
        aiTierAccess: body.aiTierAccess,
        monthlyCreditLimit: body.monthlyCreditLimit,
        creditsUsedThisMonth: 0,
        createdAt: row.createdAt.toISOString(),
      } satisfies TenantMemberView;
    });

    return { member, createdUser };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Resolves a tenant the given user may manage (OWNER/ADMIN). Uses the
   * user-scoped membership lookup so it works for ANY tenant the user belongs
   * to — not only the one currently bound to their session.
   */
  private async requireManagedTenant(
    userId: string,
    tenantId: string,
    notFoundMessage: string,
    actorMembershipId?: string,
  ) {
    const managed = await withUserLookupTransaction(this.db, userId, async (tx) => {
      const [membership] = await tx
        .select({ roleName: tenantMemberships.roleName, status: tenantMemberships.status })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, tenantId),
            eq(tenantMemberships.userId, userId),
            eq(tenantMemberships.memberType, 'HUMAN'),
          ),
        )
        .limit(1);
      if (membership) return membership;

      // Fallback for the active tenant: the `tenant_isolation_policy` also makes
      // the session's own membership row visible, which keeps the check working
      // for an actor whose tenant was switched in the same request.
      if (!actorMembershipId) return null;
      const [byActor] = await tx
        .select({ roleName: tenantMemberships.roleName, status: tenantMemberships.status })
        .from(tenantMemberships)
        .where(and(eq(tenantMemberships.id, actorMembershipId), eq(tenantMemberships.tenantId, tenantId)))
        .limit(1);
      return byActor ?? null;
    });

    if (!managed || managed.status !== 'ACTIVE') throw new NotFoundException(notFoundMessage);
    if (!isManagerRole(managed.roleName)) {
      throw new ForbiddenException('فقط مالک یا مدیر کسب‌وکار می‌تواند این عملیات را انجام دهد.');
    }

    const [tenant] = await this.db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) throw new NotFoundException(notFoundMessage);
    return tenant;
  }

  private tenantSummaryColumns() {
    return {
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      parentTenantId: tenants.parentTenantId,
      brandingTokens: tenants.brandingTokens,
      activeModules: tenants.activeModules,
      shadowModules: tenants.shadowModules,
    };
  }
}

