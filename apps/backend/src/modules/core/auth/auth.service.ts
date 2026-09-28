import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { and, eq, or } from 'drizzle-orm';
import {
  platformUsers,
  tenantMemberships,
  tenants,
  withUserLookupTransaction,
  type SecurityContext,
} from '@noroset/db';
import { DatabaseService } from '../../../database/database.service';
import { hashPassword, verifyPassword } from './password';
import { issueSessionToken } from './jwt';
import type { AuthSessionUser, SessionResult } from './types';
import type { LoginBody, RegisterBody } from './dto';

const OWNER_PERMISSIONS: Record<string, unknown> = {
  scopes: ['*'],
  modules: {},
  data_sensitivity_clearance: 'INTERNAL',
};

function slugify(value: string): string {
  const base =
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'tenant';
  return `${base}-${randomUUID().slice(0, 8)}`;
}

@Injectable()
export class AuthService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  /**
   * Register: hash password → Zone 1 `platform_users` → 1:1 `tenants` row →
   * Zone 2 owner `tenant_memberships` inside a tenant transaction (RLS active).
   */
  async register(body: RegisterBody): Promise<SessionResult> {
    const { email, password, fullName } = body;

    const existing = await this.db.select().from(platformUsers).where(eq(platformUsers.email, email)).limit(1);
    if (existing.length > 0) {
      throw new ConflictException('حسابی با این ایمیل از قبل وجود دارد.');
    }

    const passwordHash = await hashPassword(password);

    const [user] = await this.db
      .insert(platformUsers)
      .values({ email, passwordHash, fullName })
      .returning({ id: platformUsers.id });

    const [tenant] = await this.db
      .insert(tenants)
      .values({
        name: fullName,
        slug: slugify(email),
        activeModules: ['NOROFORM'],
        shadowModules: ['NORODATA'],
      })
      .returning({
        id: tenants.id,
        slug: tenants.slug,
        activeModules: tenants.activeModules,
        shadowModules: tenants.shadowModules,
      });

    const membershipId = randomUUID();
    await this.databaseService.withTenantTransaction(
      { tenantId: tenant.id, actorMembershipId: membershipId },
      async (tx) => {
        await tx.insert(tenantMemberships).values({
          id: membershipId,
          tenantId: tenant.id,
          memberType: 'HUMAN',
          userId: user.id,
          displayName: fullName,
          roleName: 'OWNER',
          permissions: OWNER_PERMISSIONS,
        });
      },
    );

    return this.buildSession({
      userId: user.id,
      email,
      phone: null,
      fullName,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      membershipId,
      roleName: 'OWNER',
      permissions: OWNER_PERMISSIONS,
      activeModules: tenant.activeModules,
      shadowModules: tenant.shadowModules,
    });
  }

  /** Login: resolve the user, verify the password, then load membership + tenant. */
  async login(body: LoginBody): Promise<SessionResult> {
    const { identifier, password } = body;

    const user = await this.findUserByIdentifier(identifier);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('شناسه یا رمز عبور نادرست است.');
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException('شناسه یا رمز عبور نادرست است.');
    }

    const membership = await withUserLookupTransaction(this.db, user.id, async (tx) => {
      const rows = await tx
        .select()
        .from(tenantMemberships)
        .where(and(eq(tenantMemberships.userId, user.id), eq(tenantMemberships.memberType, 'HUMAN')))
        .limit(1);
      return rows[0];
    });

    if (!membership) {
      throw new UnauthorizedException('عضویت معتبری برای این حساب یافت نشد.');
    }

    const tenantRows = await this.db.select().from(tenants).where(eq(tenants.id, membership.tenantId)).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) {
      throw new UnauthorizedException('فضای کاری معتبری یافت نشد.');
    }

    return this.buildSession({
      userId: user.id,
      email: user.email ?? "",
      phone: user.phone ?? null,
      fullName: user.fullName,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      membershipId: membership.id,
      roleName: membership.roleName,
      permissions: membership.permissions,
      activeModules: tenant.activeModules,
      shadowModules: tenant.shadowModules,
    });
  }

  /** Reads the full user + tenant + membership context for a live session. */
  async me(ctx: SecurityContext): Promise<AuthSessionUser> {
    const membership = await this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select()
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, ctx.actorMembershipId))
        .limit(1);
      return rows[0];
    });

    if (!membership || !membership.userId) {
      throw new UnauthorizedException('نشست نامعتبر است.');
    }

    const userRows = await this.db.select().from(platformUsers).where(eq(platformUsers.id, membership.userId)).limit(1);
    const user = userRows[0];
    if (!user) throw new UnauthorizedException('نشست نامعتبر است.');

    const tenantRows = await this.db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) throw new UnauthorizedException('نشست نامعتبر است.');

    return {
      userId: user.id,
      email: user.email ?? "",
      phone: user.phone ?? null,
      fullName: user.fullName,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      membershipId: membership.id,
      roleName: membership.roleName,
      permissions: membership.permissions,
      activeModules: tenant.activeModules,
      shadowModules: tenant.shadowModules,
    };
  }

  private async findUserByIdentifier(identifier: string) {
    const rows = await this.db
      .select()
      .from(platformUsers)
      .where(or(eq(platformUsers.email, identifier), eq(platformUsers.phone, identifier)))
      .limit(1);
    return rows[0];
  }

  private buildSession(input: AuthSessionUser): SessionResult {
    const accessToken = issueSessionToken({
      sub: input.membershipId,
      userId: input.userId,
      tenantId: input.tenantId,
    });
    return { user: input, accessToken };
  }
}
