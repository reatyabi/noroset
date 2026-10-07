import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  platformUsers,
  tenantMemberships,
  type DbTransaction,
  type SecurityContext,
} from '@noroset/db';
import { DatabaseService } from '../../../database/database.service';
import { hashPassword } from '../auth/password';
import { ownerPermissions } from './provisioning';
import { isManagerRole, type PositionInviteStatus, type PositionView } from './types';
import type { AssignPositionBody, CreatePositionBody, InvitePositionBody } from './dto';

/**
 * Domain suffix for the placeholder `platform_users` identity backing a ghost
 * seat. It is intentionally unroutable so an invited human can never collide
 * with a ghost identity by accident.
 */
const GHOST_EMAIL_DOMAIN = 'ghost.noroset.internal';

/** Marker keys written into `tenant_memberships.permissions` (JSONB). */
const P_IS_GHOST = 'isGhost';
const P_POSITION_TITLE = 'positionTitle';
const P_INVITE_STATUS = 'inviteStatus';
const P_INVITE_EMAIL = 'inviteEmail';
const P_INVITE_TOKEN = 'inviteToken';

@Injectable()
export class PositionsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  // -------------------------------------------------------------------------
  // GET /core/positions — every HUMAN seat of the ACTIVE tenant.
  //
  // Ghost (empty) seats and filled memberships are returned together so the
  // Team Studio can render one unified roster; `isGhost` distinguishes them.
  // -------------------------------------------------------------------------
  async listPositions(ctx: SecurityContext): Promise<PositionView[]> {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: tenantMemberships.id,
          displayName: tenantMemberships.displayName,
          roleName: tenantMemberships.roleName,
          status: tenantMemberships.status,
          permissions: tenantMemberships.permissions,
          userId: tenantMemberships.userId,
          createdAt: tenantMemberships.createdAt,
        })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, ctx.tenantId),
            eq(tenantMemberships.memberType, 'HUMAN'),
          ),
        )
        .orderBy(asc(tenantMemberships.createdAt));

      const userIds = rows.map((r) => r.userId).filter((id): id is string => Boolean(id));
      const users = new Map<string, { email: string | null; fullName: string }>();
      if (userIds.length > 0) {
        // Zone 1 `platform_users` has no RLS, so one read resolves every holder.
        const found = await this.db
          .select({ id: platformUsers.id, email: platformUsers.email, fullName: platformUsers.fullName })
          .from(platformUsers)
          .where(inArray(platformUsers.id, userIds));
        for (const u of found) users.set(u.id, { email: u.email, fullName: u.fullName });
      }

      return rows.map((r) => this.toPositionView(r, r.userId ? users.get(r.userId) ?? null : null));
    });
  }

  // -------------------------------------------------------------------------
  // POST /core/positions — define a new organizational seat (ghost first).
  //
  // The seat is a REAL `tenant_memberships` row bound to a placeholder
  // `platform_users` identity, so `noroflow_tasks.assignee_membership_id` can
  // reference it immediately — no schema change, no data migration.
  // -------------------------------------------------------------------------
  async createPosition(
    ctx: SecurityContext,
    userId: string,
    body: CreatePositionBody,
  ): Promise<PositionView> {
    await this.requireManager(userId, ctx.tenantId, 'فضای کاری فعال یافت نشد.');

    // An invite email supplied at creation time binds to the existing identity
    // when one exists; otherwise the seat stays OPEN with the email recorded.
    const existingUser = body.inviteEmail ? await this.findUserByEmail(body.inviteEmail) : null;

    const permissions: Record<string, unknown> = {
      ...ownerPermissions(),
      // A plain MEMBER gets no wildcard scope; OWNER/ADMIN manage the tenant.
      scopes: body.roleName === 'MEMBER' ? [] : ['*'],
      monthlyCreditLimit: body.monthlyCreditLimit,
      creditsUsedThisMonth: 0,
      [P_IS_GHOST]: !existingUser,
      [P_POSITION_TITLE]: body.title,
      [P_INVITE_STATUS]: existingUser
        ? ('FILLED' satisfies PositionInviteStatus)
        : body.inviteEmail
          ? ('INVITED' satisfies PositionInviteStatus)
          : ('OPEN' satisfies PositionInviteStatus),
      ...(body.inviteEmail ? { [P_INVITE_EMAIL]: body.inviteEmail } : {}),
      ...(existingUser ? {} : { [P_INVITE_TOKEN]: randomUUID() }),
    };

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      // `chk_unified_member_identity` requires a non-null `user_id` for HUMAN
      // rows — exactly why a ghost seat needs the placeholder identity.
      const holderUserId = existingUser
        ? existingUser.id
        : await this.createGhostIdentity(tx, ctx.tenantId, body.title);

      const [row] = await tx
        .insert(tenantMemberships)
        .values({
          tenantId: ctx.tenantId,
          memberType: 'HUMAN',
          userId: holderUserId,
          displayName: existingUser?.fullName ?? body.title,
          roleName: body.roleName,
          permissions,
        })
        .returning();

      return this.toPositionView(row, existingUser);
    });
  }

  // -------------------------------------------------------------------------
  // POST /core/positions/:id/invite — attach an email invite to a seat.
  //
  // The membership row (and therefore every historical `noroflow_tasks`
  // reference) is preserved; only the JSONB invite metadata changes.
  // -------------------------------------------------------------------------
  async inviteToPosition(
    ctx: SecurityContext,
    userId: string,
    positionId: string,
    body: InvitePositionBody,
  ): Promise<PositionView> {
    await this.requireManager(userId, ctx.tenantId, 'فضای کاری فعال یافت نشد.');

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const current = await this.findPositionTx(tx, ctx.tenantId, positionId);
      const p = current.permissions;

      if (p[P_INVITE_STATUS] === 'FILLED') {
        throw new ConflictException('این پست سازمانی در حال حاضر توسط یک عضو فعال اشغال شده است.');
      }

      const inviteToken = typeof p[P_INVITE_TOKEN] === 'string' ? p[P_INVITE_TOKEN] : randomUUID();

      const [row] = await tx
        .update(tenantMemberships)
        .set({
          permissions: {
            ...p,
            [P_INVITE_STATUS]: 'INVITED' satisfies PositionInviteStatus,
            [P_INVITE_EMAIL]: body.email,
            [P_INVITE_TOKEN]: inviteToken,
            // Until the invite is accepted the seat remains a ghost placeholder,
            // so workflow tasks keep a stable assignee reference.
            [P_IS_GHOST]: true,
          },
          ...(body.fullName ? { displayName: body.fullName } : {}),
        })
        .where(eq(tenantMemberships.id, positionId))
        .returning();

      return this.toPositionView(row, null);
    });
  }

  // -------------------------------------------------------------------------
  // POST /core/positions/:id/assign — promote a ghost seat to a real human.
  //
  // The membership row id is REUSED so in-flight `noroflow_tasks` stay valid;
  // only `user_id` and the JSONB flags change (zero data migration).
  // -------------------------------------------------------------------------
  async assignPosition(
    ctx: SecurityContext,
    userId: string,
    positionId: string,
    body: AssignPositionBody,
  ): Promise<PositionView> {
    await this.requireManager(userId, ctx.tenantId, 'فضای کاری فعال یافت نشد.');

    // Filling a seat names a real human, so the identity is provisioned when the
    // email is unknown (exactly like `addMember`): the account exists purely as
    // a membership target until the person signs in and resets the credential.
    const existingUser = await this.findUserByEmail(body.email);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const current = await this.findPositionTx(tx, ctx.tenantId, positionId);
      const p = current.permissions;

      // A HUMAN identity may hold exactly one membership per tenant; reject the
      // promotion when it would collide with a different seat.
      if (existingUser) {
        const [duplicate] = await tx
          .select({ id: tenantMemberships.id })
          .from(tenantMemberships)
          .where(
            and(
              eq(tenantMemberships.tenantId, ctx.tenantId),
              eq(tenantMemberships.memberType, 'HUMAN'),
              eq(tenantMemberships.userId, existingUser.id),
            ),
          )
          .limit(1);
        if (duplicate && duplicate.id !== positionId) {
          throw new ConflictException('این کاربر از قبل عضو این فضای کاری است.');
        }
      }

      const holder = existingUser ?? (await this.createHumanIdentity(tx, body.email, body.fullName));

      const [row] = await tx
        .update(tenantMemberships)
        .set({
          userId: holder.id,
          displayName: holder.fullName,
          permissions: {
            ...p,
            [P_IS_GHOST]: false,
            [P_INVITE_STATUS]: 'FILLED' satisfies PositionInviteStatus,
            [P_INVITE_EMAIL]: body.email,
          },
        })
        .where(eq(tenantMemberships.id, positionId))
        .returning();

      return this.toPositionView(row, holder);
    });
  }

  // -------------------------------------------------------------------------
  // DELETE /core/positions/:id — SOFT delete (`status = 'REVOKED'`).
  //
  // Historical `noroflow_tasks` must retain their assignee reference for audit
  // trails and SLA reporting, so a position is never hard-deleted.
  // -------------------------------------------------------------------------
  async revokePosition(
    ctx: SecurityContext,
    userId: string,
    positionId: string,
  ): Promise<PositionView> {
    await this.requireManager(userId, ctx.tenantId, 'فضای کاری فعال یافت نشد.');

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const current = await this.findPositionTx(tx, ctx.tenantId, positionId);

      const [row] = await tx
        .update(tenantMemberships)
        .set({
          status: 'REVOKED',
          permissions: {
            ...current.permissions,
            [P_IS_GHOST]: true,
            [P_INVITE_STATUS]: 'OPEN' satisfies PositionInviteStatus,
          },
        })
        .where(eq(tenantMemberships.id, positionId))
        .returning();

      return this.toPositionView(row, null);
    });
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /** Resolves a HUMAN seat by id inside the active tenant (RLS-scoped). */
  private async findPositionTx(tx: DbTransaction, tenantId: string, positionId: string) {
    const [row] = await tx
      .select()
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.id, positionId),
          eq(tenantMemberships.tenantId, tenantId),
          eq(tenantMemberships.memberType, 'HUMAN'),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundException('پست سازمانی یافت نشد.');
    return row;
  }

  /** Looks up an existing identity by email (Zone 1, no RLS). */
  private async findUserByEmail(email: string) {
    const [existing] = await this.db
      .select({ id: platformUsers.id, email: platformUsers.email, fullName: platformUsers.fullName })
      .from(platformUsers)
      .where(eq(platformUsers.email, email))
      .limit(1);
    return existing ?? null;
  }

  /**
   * Creates the placeholder identity a ghost seat is bound to.
   *
   * It receives an unusable random password — the row exists only as an
   * assignee target until a real human is invited and resets the credential.
   * No plaintext secret is ever stored or returned.
   */
  private async createGhostIdentity(
    tx: DbTransaction,
    tenantId: string,
    title: string,
  ): Promise<string> {
    const [created] = await tx
      .insert(platformUsers)
      .values({
        email: `ghost+${randomUUID()}@${GHOST_EMAIL_DOMAIN}`,
        fullName: title,
        passwordHash: await hashPassword(`${randomUUID()}${randomUUID()}${tenantId}`),
      })
      .returning({ id: platformUsers.id });
    return created.id;
  }

  /**
   * Provisions a REAL human identity for an email that has no account yet.
   *
   * Mirrors `TenancyService.addMember`: the row gets an unusable random password
   * and exists only as a membership target until the person signs in. No
   * plaintext secret is ever stored or returned.
   */
  private async createHumanIdentity(
    tx: DbTransaction,
    email: string,
    fullName?: string,
  ): Promise<{ id: string; email: string | null; fullName: string }> {
    const resolvedName = fullName?.trim() || email.split('@')[0];
    const [created] = await tx
      .insert(platformUsers)
      .values({
        email,
        fullName: resolvedName,
        passwordHash: await hashPassword(`${randomUUID()}${randomUUID()}`),
      })
      .returning({ id: platformUsers.id, email: platformUsers.email, fullName: platformUsers.fullName });
    return created;
  }

  /**
   * Enforces the OWNER/ADMIN gate on the active tenant. Mirrors the tenancy
   * hierarchy check so both team surfaces behave identically.
   */
  private async requireManager(
    userId: string,
    tenantId: string,
    notFoundMessage: string,
  ): Promise<void> {
    const [membership] = await this.db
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

    if (!membership || membership.status !== 'ACTIVE') throw new NotFoundException(notFoundMessage);
    if (!isManagerRole(membership.roleName)) {
      throw new ForbiddenException('فقط مالک یا مدیر کسب‌وکار می‌تواند این عملیات را انجام دهد.');
    }
  }

  /** Projects a `tenant_memberships` row (+ holder identity) to the API contract. */
  private toPositionView(
    row: {
      id: string;
      displayName: string;
      roleName: string;
      status: string;
      permissions: Record<string, unknown> | null;
      createdAt: Date;
    },
    holder: { email: string | null; fullName: string } | null,
  ): PositionView {
    const p = (row.permissions ?? {}) as Record<string, unknown>;
    const isGhost = p[P_IS_GHOST] === true;
    const title = p[P_POSITION_TITLE];

    return {
      id: row.id,
      title: typeof title === 'string' && title ? title : row.displayName,
      roleName: row.roleName,
      isGhost,
      inviteStatus: this.readInviteStatus(p, isGhost),
      inviteEmail: typeof p[P_INVITE_EMAIL] === 'string' ? p[P_INVITE_EMAIL] : null,
      inviteToken: typeof p[P_INVITE_TOKEN] === 'string' ? p[P_INVITE_TOKEN] : null,
      holderName: isGhost ? row.displayName : (holder?.fullName ?? row.displayName),
      holderEmail: isGhost ? null : (holder?.email ?? null),
      membershipStatus: row.status,
      monthlyCreditLimit: typeof p.monthlyCreditLimit === 'number' ? p.monthlyCreditLimit : 200,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** Tolerant reader: unknown/legacy shapes degrade to `OPEN`/`FILLED`. */
  private readInviteStatus(p: Record<string, unknown>, isGhost: boolean): PositionInviteStatus {
    const raw = p[P_INVITE_STATUS];
    if (raw === 'OPEN' || raw === 'INVITED' || raw === 'FILLED') return raw;
    return isGhost ? 'OPEN' : 'FILLED';
  }
}
