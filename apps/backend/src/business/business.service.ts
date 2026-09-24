import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { nsBusinesses, nsBusinessMembers, nsWorkspaceMembers, nsWorkspaces } from '@noroset/db';
import { DatabaseService, type DbClient } from '../database/database.service';
import type {
  AddBusinessMemberDto,
  AddWorkspaceMemberDto,
  CreateBusinessDto,
  CreateWorkspaceDto,
  UpdateBusinessDto,
  UpdateBusinessMemberDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceMemberDto,
} from './business.dto';

/** Business roles allowed to manage business settings/members ("owner"-tier privileges). */
const BUSINESS_MANAGER_ROLES = new Set(['owner']);
/** Business roles allowed to create workspaces (everyone except a "guest"). */
const WORKSPACE_CREATOR_ROLES = new Set(['owner', 'billing_admin', 'employee']);

@Injectable()
export class BusinessService {
  constructor(private readonly database: DatabaseService) {}

  async createBusiness(userId: string, dto: CreateBusinessDto) {
    const [existingSlug] = await this.database.db
      .select({ businessId: nsBusinesses.businessId })
      .from(nsBusinesses)
      .where(eq(nsBusinesses.slug, dto.slug))
      .limit(1);
    if (existingSlug) throw new ConflictException('این شناسه یکتا قبلاً استفاده شده است.');

    const [business] = await this.database.db
      .insert(nsBusinesses)
      .values({ name: dto.name, slug: dto.slug, industry: dto.industry, companySize: dto.companySize })
      .returning();

    await this.database.withBusinessContext(business.businessId, async (tx) => {
      await tx.insert(nsBusinessMembers).values({
        businessId: business.businessId,
        userId,
        businessRole: 'owner',
        status: 'active',
        joinedAt: new Date(),
      });

      const [workspace] = await tx
        .insert(nsWorkspaces)
        .values({
          businessId: business.businessId,
          name: 'پیش‌فرض',
          slug: 'default',
          isDefault: true,
          createdBy: userId,
        })
        .returning();

      await tx.insert(nsWorkspaceMembers).values({
        businessId: business.businessId,
        workspaceId: workspace.workspaceId,
        userId,
        workspaceRole: 'admin',
        addedBy: userId,
      });
    });

    return business;
  }

  /** Cross-tenant read: every business the user belongs to (relies on the `ns_business_members_self_read` RLS policy). */
  async listMyBusinesses(userId: string) {
    return this.database.withUserContext(userId, async (tx) => {
      const memberships = await tx
        .select({ business: nsBusinesses, membership: nsBusinessMembers })
        .from(nsBusinessMembers)
        .innerJoin(nsBusinesses, eq(nsBusinesses.businessId, nsBusinessMembers.businessId))
        .where(eq(nsBusinessMembers.userId, userId));
      return memberships.map(({ business, membership }) => ({
        ...business,
        businessRole: membership.businessRole,
        membershipStatus: membership.status,
      }));
    });
  }

  async getBusiness(businessId: string, userId: string) {
    await this.requireMembership(businessId, userId);
    const [business] = await this.database.db.select().from(nsBusinesses).where(eq(nsBusinesses.businessId, businessId));
    if (!business) throw new NotFoundException('کسب‌وکار پیدا نشد.');
    return business;
  }

  async updateBusiness(businessId: string, userId: string, dto: UpdateBusinessDto) {
    await this.requireManagerRole(businessId, userId);
    if (Object.keys(dto).length === 0) return this.getBusiness(businessId, userId);
    const [business] = await this.database.db
      .update(nsBusinesses)
      .set(dto)
      .where(eq(nsBusinesses.businessId, businessId))
      .returning();
    if (!business) throw new NotFoundException('کسب‌وکار پیدا نشد.');
    return business;
  }

  async listMembers(businessId: string, userId: string) {
    await this.requireMembership(businessId, userId);
    return this.database.withBusinessContext(businessId, (tx) =>
      tx.select().from(nsBusinessMembers).where(eq(nsBusinessMembers.businessId, businessId)),
    );
  }

  async addMember(businessId: string, userId: string, dto: AddBusinessMemberDto) {
    await this.requireManagerRole(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [existing] = await tx
        .select({ businessMemberId: nsBusinessMembers.businessMemberId })
        .from(nsBusinessMembers)
        .where(and(eq(nsBusinessMembers.businessId, businessId), eq(nsBusinessMembers.userId, dto.userId)));
      if (existing) throw new ConflictException('این کاربر از قبل عضو این کسب‌وکار است.');

      const [member] = await tx
        .insert(nsBusinessMembers)
        .values({
          businessId,
          userId: dto.userId,
          businessRole: dto.businessRole ?? 'employee',
          status: 'invited',
          invitedBy: userId,
          invitedAt: new Date(),
        })
        .returning();
      return member;
    });
  }

  async updateMember(businessId: string, userId: string, businessMemberId: string, dto: UpdateBusinessMemberDto) {
    await this.requireManagerRole(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      if (Object.keys(dto).length === 0) {
        const [member] = await tx
          .select()
          .from(nsBusinessMembers)
          .where(and(eq(nsBusinessMembers.businessId, businessId), eq(nsBusinessMembers.businessMemberId, businessMemberId)));
        if (!member) throw new NotFoundException('عضو پیدا نشد.');
        return member;
      }
      const [member] = await tx
        .update(nsBusinessMembers)
        .set(dto)
        .where(and(eq(nsBusinessMembers.businessId, businessId), eq(nsBusinessMembers.businessMemberId, businessMemberId)))
        .returning();
      if (!member) throw new NotFoundException('عضو پیدا نشد.');
      return member;
    });
  }

  async removeMember(businessId: string, userId: string, businessMemberId: string) {
    await this.requireManagerRole(businessId, userId);
    await this.database.withBusinessContext(businessId, (tx) =>
      tx
        .delete(nsBusinessMembers)
        .where(and(eq(nsBusinessMembers.businessId, businessId), eq(nsBusinessMembers.businessMemberId, businessMemberId))),
    );
    return { message: 'عضو حذف شد.' };
  }

  async createWorkspace(businessId: string, userId: string, dto: CreateWorkspaceDto) {
    const membership = await this.requireMembership(businessId, userId);
    if (!WORKSPACE_CREATOR_ROLES.has(membership.businessRole ?? '')) {
      throw new ForbiddenException('مجوز ایجاد ورک‌اسپیس برای این کسب‌وکار را ندارید.');
    }
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [existingSlug] = await tx
        .select({ workspaceId: nsWorkspaces.workspaceId })
        .from(nsWorkspaces)
        .where(and(eq(nsWorkspaces.businessId, businessId), eq(nsWorkspaces.slug, dto.slug)));
      if (existingSlug) throw new ConflictException('این شناسه یکتا در این کسب‌وکار قبلاً استفاده شده است.');

      const [workspace] = await tx
        .insert(nsWorkspaces)
        .values({ businessId, name: dto.name, slug: dto.slug, description: dto.description, createdBy: userId })
        .returning();

      await tx.insert(nsWorkspaceMembers).values({
        businessId,
        workspaceId: workspace.workspaceId,
        userId,
        workspaceRole: 'admin',
        addedBy: userId,
      });
      return workspace;
    });
  }

  async listWorkspaces(businessId: string, userId: string) {
    await this.requireMembership(businessId, userId);
    return this.database.withBusinessContext(businessId, (tx) =>
      tx.select().from(nsWorkspaces).where(eq(nsWorkspaces.businessId, businessId)),
    );
  }

  async getWorkspace(businessId: string, userId: string, workspaceId: string) {
    await this.requireMembership(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [workspace] = await tx
        .select()
        .from(nsWorkspaces)
        .where(and(eq(nsWorkspaces.businessId, businessId), eq(nsWorkspaces.workspaceId, workspaceId)));
      if (!workspace) throw new NotFoundException('ورک‌اسپیس پیدا نشد.');
      return workspace;
    });
  }

  async updateWorkspace(businessId: string, userId: string, workspaceId: string, dto: UpdateWorkspaceDto) {
    await this.requireWorkspaceManager(businessId, userId, workspaceId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      if (Object.keys(dto).length === 0) return this.getWorkspace(businessId, userId, workspaceId);
      const [workspace] = await tx
        .update(nsWorkspaces)
        .set(dto)
        .where(and(eq(nsWorkspaces.businessId, businessId), eq(nsWorkspaces.workspaceId, workspaceId)))
        .returning();
      if (!workspace) throw new NotFoundException('ورک‌اسپیس پیدا نشد.');
      return workspace;
    });
  }

  async listWorkspaceMembers(businessId: string, userId: string, workspaceId: string) {
    await this.requireMembership(businessId, userId);
    return this.database.withBusinessContext(businessId, (tx) =>
      tx.select().from(nsWorkspaceMembers).where(eq(nsWorkspaceMembers.workspaceId, workspaceId)),
    );
  }

  async addWorkspaceMember(businessId: string, userId: string, workspaceId: string, dto: AddWorkspaceMemberDto) {
    await this.requireWorkspaceManager(businessId, userId, workspaceId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [existing] = await tx
        .select({ workspaceMemberId: nsWorkspaceMembers.workspaceMemberId })
        .from(nsWorkspaceMembers)
        .where(and(eq(nsWorkspaceMembers.workspaceId, workspaceId), eq(nsWorkspaceMembers.userId, dto.userId)));
      if (existing) throw new ConflictException('این کاربر از قبل عضو این ورک‌اسپیس است.');

      const [member] = await tx
        .insert(nsWorkspaceMembers)
        .values({
          businessId,
          workspaceId,
          userId: dto.userId,
          workspaceRole: dto.workspaceRole ?? 'viewer',
          addedBy: userId,
        })
        .returning();
      return member;
    });
  }

  async updateWorkspaceMember(
    businessId: string,
    userId: string,
    workspaceId: string,
    workspaceMemberId: string,
    dto: UpdateWorkspaceMemberDto,
  ) {
    await this.requireWorkspaceManager(businessId, userId, workspaceId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      if (Object.keys(dto).length === 0) {
        const [member] = await tx
          .select()
          .from(nsWorkspaceMembers)
          .where(and(eq(nsWorkspaceMembers.workspaceId, workspaceId), eq(nsWorkspaceMembers.workspaceMemberId, workspaceMemberId)));
        if (!member) throw new NotFoundException('عضو پیدا نشد.');
        return member;
      }
      const [member] = await tx
        .update(nsWorkspaceMembers)
        .set(dto)
        .where(and(eq(nsWorkspaceMembers.workspaceId, workspaceId), eq(nsWorkspaceMembers.workspaceMemberId, workspaceMemberId)))
        .returning();
      if (!member) throw new NotFoundException('عضو پیدا نشد.');
      return member;
    });
  }

  async removeWorkspaceMember(businessId: string, userId: string, workspaceId: string, workspaceMemberId: string) {
    await this.requireWorkspaceManager(businessId, userId, workspaceId);
    await this.database.withBusinessContext(businessId, (tx) =>
      tx
        .delete(nsWorkspaceMembers)
        .where(and(eq(nsWorkspaceMembers.workspaceId, workspaceId), eq(nsWorkspaceMembers.workspaceMemberId, workspaceMemberId))),
    );
    return { message: 'عضو حذف شد.' };
  }

  /** Loads (and requires) the caller's active membership row for a business. */
  async requireMembership(businessId: string, userId: string) {
    const [membership] = await this.database.withBusinessContext(businessId, (tx) =>
      tx
        .select()
        .from(nsBusinessMembers)
        .where(and(eq(nsBusinessMembers.businessId, businessId), eq(nsBusinessMembers.userId, userId))),
    );
    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException('شما عضو این کسب‌وکار نیستید.');
    }
    return membership;
  }

  private async requireManagerRole(businessId: string, userId: string) {
    const membership = await this.requireMembership(businessId, userId);
    if (!BUSINESS_MANAGER_ROLES.has(membership.businessRole ?? '')) {
      throw new ForbiddenException('این عملیات فقط برای مالک کسب‌وکار مجاز است.');
    }
    return membership;
  }

  private async requireWorkspaceManager(businessId: string, userId: string, workspaceId: string) {
    const membership = await this.requireMembership(businessId, userId);
    if (BUSINESS_MANAGER_ROLES.has(membership.businessRole ?? '')) return membership;

    const [workspaceMembership] = await this.database.withBusinessContext(businessId, (tx: DbClient) =>
      tx
        .select()
        .from(nsWorkspaceMembers)
        .where(and(eq(nsWorkspaceMembers.workspaceId, workspaceId), eq(nsWorkspaceMembers.userId, userId))),
    );
    if (!workspaceMembership || workspaceMembership.workspaceRole !== 'admin') {
      throw new ForbiddenException('مجوز مدیریت این ورک‌اسپیس را ندارید.');
    }
    return membership;
  }
}
