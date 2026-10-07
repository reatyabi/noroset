import { ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from "node:os";
import { randomUUID } from "node:crypto";
import {
  aiTenantSettings,
  coreStrategicGoals,
  norodataRecords,
  noroflowTasks,
  noroformSubmissions,
  platformUsers,
  tenantMemberships,
  tenants,
  type CreditConfig,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { LlmConfigService, SYSTEM_TENANT_SLUG, type LlmRouterInput } from "../ai-fabric/llm-config.service";
import { issueSessionToken } from "../core/auth/jwt";
import type {
  AnnouncementView,
  GlobalAgentStatus,
  GlobalAgentView,
  GlobalUserView,
  ImpersonationResult,
  MarketplaceTemplateInput,
  MarketplaceTemplateStatus,
  MarketplaceTemplateView,
  OverviewPayload,
  PlatformFlagsView,
  PlatformPlanView,
  TenantAdminView,
  TenantTopUpEntry,
} from "./platform-types";
import { marketplaceTemplateInputSchema } from "./marketplace-template";

/**
 * "NoroSet OS" SuperAdmin Studio — Vertical Slice 10.
 *
 * Every capability is derived from the FROZEN 27-table schema; nothing is added:
 *   - Global flags / billing ledger / announcements  → `sys_noroset.branding_tokens`
 *   - AI wallets + manual top-up ledger             → `ai_tenant_settings.credit_config`
 *   - Platform governance                           → `super_admins` (Zone 1)
 *   - Tenant registry / users / metrics             → `tenants`, `platform_users`, spokes
 *
 * Authorization is two-layered: the caller's session membership must carry
 * `roleName = 'SUPER_ADMIN'` AND belong to the reserved system tenant.
 */

const ANNOUNCEMENTS_KEY = "announcements";
const PLANS_KEY = "plans";
const FLAGS_KEY = "platformFlags";
const BILLING_KEY = "billingLedger";
/** Global AI Agent Studio persona directory (JSONB array on `sys_noroset`). */
const GLOBAL_AGENTS_KEY = "globalAgents";
/** Marketplace master template library (JSONB array on `sys_noroset`). */
const MARKETPLACE_TEMPLATES_KEY = "marketplaceTemplates";

export const DEFAULT_PLATFORM_FLAGS: PlatformFlagsView = {
  signupEnabled: true,
  marketplaceEnabled: true,
  maintenanceMode: false,
  aiRouterEnabled: true,
  defaultCreditGrant: 500,
};

/** The 6 canonical SaaS plans seeded on first read (no new tables). */
export const DEFAULT_PLANS: PlatformPlanView[] = [
  {
    key: "STARTER",
    title: "شروع",
    priceMonthlyToman: 0,
    includedModules: ["NOROFORM"],
    creditGrant: 500,
    byokAllowed: false,
    enabled: true,
  },
  {
    key: "GROWTH",
    title: "رشد",
    priceMonthlyToman: 2_900_000,
    includedModules: ["NOROFORM", "NORODATA", "NOROFLOW"],
    creditGrant: 5_000,
    byokAllowed: false,
    enabled: true,
  },
  {
    key: "BUSINESS",
    title: "کسب‌وکار",
    priceMonthlyToman: 7_500_000,
    includedModules: ["NOROFORM", "NORODATA", "NOROFLOW", "NOROREPORT"],
    creditGrant: 20_000,
    byokAllowed: true,
    enabled: true,
  },
  {
    key: "ENTERPRISE",
    title: "سازمانی",
    priceMonthlyToman: 19_000_000,
    includedModules: ["NOROFORM", "NORODATA", "NOROFLOW", "NOROLINK", "NOROREPORT"],
    creditGrant: 100_000,
    byokAllowed: true,
    enabled: true,
  },
];

@Injectable()
export class PlatformStudioService {
  private readonly logger = new Logger("PlatformStudio");

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly llmConfig: LlmConfigService,
  ) {}

  // -------------------------------------------------------------------------
  // Authorization
  // -------------------------------------------------------------------------

  /**
   * Verifies the caller is a platform SuperAdmin, returning the resolved
   * `sys_noroset` id for system-scoped transactions.
   *
   * Authorization model: `SUPER_ADMIN` is a **global platform-governance role**
   * (the Zone 1 `super_admins` ceiling), so the role check is intentionally
   * independent of the caller's home tenant — a SuperAdmin may be bound to any
   * workspace and still operate the platform studio. The lookup is still scoped
   * to the caller's own tenant via RLS so only their own membership row is read.
   */
  async requireSuperAdmin(ctx: SecurityContext): Promise<{ systemTenantId: string }> {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [system] = await tx
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.slug, SYSTEM_TENANT_SLUG))
        .limit(1);
      if (!system) throw new NotFoundException("مستأجر سیستمی (sys_noroset) یافت نشد.");

      const [member] = await tx
        .select({ roleName: tenantMemberships.roleName, status: tenantMemberships.status })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.id, ctx.actorMembershipId),
            eq(tenantMemberships.memberType, "HUMAN"),
          ),
        )
        .limit(1);

      if (!member || member.status !== "ACTIVE" || member.roleName !== "SUPER_ADMIN") {
        throw new ForbiddenException("دسترسی به استودیوی پلتفرم فقط برای مدیران ارشد پلتفرم مجاز است.");
      }

      return { systemTenantId: system.id };
    });
  }

  /** Runs `fn` inside a transaction bound to the reserved system tenant. */
  private withSystemTransaction<T>(
    ctx: SecurityContext,
    systemTenantId: string,
    fn: (tx: DbTransaction) => Promise<T>,
  ): Promise<T> {
    return this.databaseService.withTenantTransaction(
      { tenantId: systemTenantId, actorMembershipId: ctx.actorMembershipId },
      fn,
    );
  }

  /** Reads + merges `sys_noroset.branding_tokens` (Zone 1, no RLS). */
  private async readGlobalTokens(tx: DbTransaction, systemTenantId: string) {
    const [row] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, systemTenantId))
      .limit(1);
    if (!row) throw new NotFoundException("مستأجر سیستمی یافت نشد.");
    return row.brandingTokens as Record<string, unknown>;
  }

  private async writeGlobalTokens(
    tx: DbTransaction,
    systemTenantId: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const tokens = await this.readGlobalTokens(tx, systemTenantId);
    await tx
      .update(tenants)
      .set({ brandingTokens: { ...tokens, ...patch } })
      .where(eq(tenants.id, systemTenantId));
  }

  // -------------------------------------------------------------------------
  // 1) Overview & Hardware telemetry
  // -------------------------------------------------------------------------

  async overview(ctx: SecurityContext): Promise<OverviewPayload> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);

    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const [tenantAgg] = await tx
        .select({
          total: count(),
          active: sql<number>`count(*) filter (where ${tenants.status} = 'ACTIVE')`.mapWith(Number),
          suspended: sql<number>`count(*) filter (where ${tenants.status} = 'SUSPENDED')`.mapWith(Number),
        })
        .from(tenants);

      const [userAgg] = await tx.select({ total: count() }).from(platformUsers);

      const [memberAgg] = await tx
        .select({
          total: count(),
          agents: sql<number>`count(*) filter (where ${tenantMemberships.memberType} = 'AI_AGENT')`.mapWith(Number),
        })
        .from(tenantMemberships);

      const [subAgg] = await tx.select({ total: count() }).from(noroformSubmissions);
      const [recordAgg] = await tx.select({ total: count() }).from(norodataRecords);
      const [taskAgg] = await tx
        .select({
          pending:
            sql<number>`count(*) filter (where ${noroflowTasks.status} in ('PENDING','IN_PROGRESS','NEEDS_HUMAN_REVIEW'))`.mapWith(
              Number,
            ),
        })
        .from(noroflowTasks);
      const [goalAgg] = await tx.select({ total: count() }).from(coreStrategicGoals);
      const [walletAgg] = await tx
        .select({
          balance:
            sql<number>`coalesce(sum((${aiTenantSettings.creditConfig} ->> 'balance')::numeric), 0)`.mapWith(
              Number,
            ),
        })
        .from(aiTenantSettings);

      const memory = process.memoryUsage();
      const total = totalmem();
      const free = freemem();
      const cpuList = cpus();

      return {
        runtime: {
          nodeVersion: process.version,
          uptimeSeconds: Math.round(uptime()),
          platform: platform(),
          release: release(),
          hostname: hostname(),
          pid: process.pid,
          env: process.env.NODE_ENV ?? "development",
        },
        hardware: {
          cpuModel: cpuList[0]?.model ?? "unknown",
          cpuCount: cpuList.length,
          loadAvg: loadavg(),
          totalMemoryBytes: total,
          freeMemoryBytes: free,
          usedMemoryBytes: total - free,
          memoryUsageRatio: total > 0 ? Number((((total - free) / total) * 100).toFixed(1)) : 0,
          processRssBytes: memory.rss,
          heapUsedBytes: memory.heapUsed,
          heapTotalBytes: memory.heapTotal,
        },
        platform: {
          totalTenants: Number(tenantAgg?.total ?? 0),
          activeTenants: Number(tenantAgg?.active ?? 0),
          suspendedTenants: Number(tenantAgg?.suspended ?? 0),
          totalUsers: Number(userAgg?.total ?? 0),
          totalMemberships: Number(memberAgg?.total ?? 0),
          aiAgents: Number(memberAgg?.agents ?? 0),
          totalSubmissions: Number(subAgg?.total ?? 0),
          totalRecords: Number(recordAgg?.total ?? 0),
          pendingTasks: Number(taskAgg?.pending ?? 0),
          strategicGoals: Number(goalAgg?.total ?? 0),
          totalCreditBalance: Number(walletAgg?.balance ?? 0),
          systemTenantSlug: SYSTEM_TENANT_SLUG,
        },
      };
    });
  }

  // -------------------------------------------------------------------------
  // 2) Tenants & Billing
  // -------------------------------------------------------------------------

  async listTenants(ctx: SecurityContext): Promise<TenantAdminView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const rows = await tx
        .select({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          status: tenants.status,
          parentTenantId: tenants.parentTenantId,
          activeModules: tenants.activeModules,
          shadowModules: tenants.shadowModules,
          createdAt: tenants.createdAt,
          balance: aiTenantSettings.creditConfig,
        })
        .from(tenants)
        .leftJoin(aiTenantSettings, eq(aiTenantSettings.tenantId, tenants.id))
        .orderBy(desc(tenants.createdAt));

      const memberCounts = await tx
        .select({ tenantId: tenantMemberships.tenantId, total: count() })
        .from(tenantMemberships)
        .groupBy(tenantMemberships.tenantId);
      const memberMap = new Map(memberCounts.map((m) => [m.tenantId, Number(m.total)]));

      return rows.map((row) => {
        const credit = (row.balance ?? { balance: 0, starterCredits: 0 }) as CreditConfig;
        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          status: row.status,
          parentTenantId: row.parentTenantId,
          activeModules: row.activeModules,
          shadowModules: row.shadowModules,
          balance: Number(credit.balance ?? 0),
          starterCredits: Number(credit.starterCredits ?? 0),
          members: memberMap.get(row.id) ?? 0,
          createdAt: row.createdAt.toISOString(),
          isSystem: row.slug === SYSTEM_TENANT_SLUG,
        };
      });
    });
  }

  /**
   * Manual credit top-up: mutates `ai_tenant_settings.credit_config.balance`
   * and appends to the billing ledger inside `sys_noroset.branding_tokens`.
   */
  async topUpTenant(
    ctx: SecurityContext,
    tenantId: string,
    amount: number,
    note: string,
  ): Promise<{ tenantId: string; balance: number; entry: TenantTopUpEntry }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);

    // Wallet write is scoped to the TARGET tenant (RLS); the ledger lives on the
    // system tenant — hence two sequential transactions.
    const balance = await this.databaseService.withTenantTransaction(
      { tenantId, actorMembershipId: ctx.actorMembershipId },
      async (tx) => {
        const [settings] = await tx
          .select({ creditConfig: aiTenantSettings.creditConfig })
          .from(aiTenantSettings)
          .where(eq(aiTenantSettings.tenantId, tenantId))
          .limit(1);

        const current = (settings?.creditConfig ?? { balance: 0, starterCredits: 0 }) as CreditConfig;
        const next: CreditConfig = {
          balance: Number(current.balance ?? 0) + amount,
          starterCredits: Number(current.starterCredits ?? 0),
        };

        if (settings) {
          await tx
            .update(aiTenantSettings)
            .set({ creditConfig: next, updatedAt: new Date() })
            .where(eq(aiTenantSettings.tenantId, tenantId));
        } else {
          await tx.insert(aiTenantSettings).values({ tenantId, creditConfig: next });
        }
        return next.balance;
      },
    );

    const entry: TenantTopUpEntry = {
      id: randomUUID(),
      amount,
      note,
      at: new Date().toISOString(),
      byMembershipId: ctx.actorMembershipId,
    };

    await this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = Array.isArray(tokens[BILLING_KEY])
        ? (tokens[BILLING_KEY] as Array<TenantTopUpEntry & { tenantId: string }>)
        : [];
      const next = [{ ...entry, tenantId }, ...existing].slice(0, 500);
      await this.writeGlobalTokens(tx, systemTenantId, { [BILLING_KEY]: next });
    });

    return { tenantId, balance, entry };
  }

  async getBillingLedger(ctx: SecurityContext): Promise<Array<TenantTopUpEntry & { tenantId: string }>> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      return Array.isArray(tokens[BILLING_KEY])
        ? (tokens[BILLING_KEY] as Array<TenantTopUpEntry & { tenantId: string }>)
        : [];
    });
  }

  async setTenantStatus(
    ctx: SecurityContext,
    tenantId: string,
    status: "ACTIVE" | "SUSPENDED" | "TRIAL",
  ): Promise<{ tenantId: string; status: string }> {
    await this.requireSuperAdmin(ctx);
    await this.databaseService.db.update(tenants).set({ status }).where(eq(tenants.id, tenantId));
    return { tenantId, status };
  }

  /**
   * Tenant impersonation: mints a session token bound to a HUMAN membership of
   * the target tenant. The SuperAdmin's own session is untouched.
   */
  async impersonateTenant(ctx: SecurityContext, tenantId: string): Promise<ImpersonationResult> {
    await this.requireSuperAdmin(ctx);

    return this.databaseService.withTenantTransaction(
      { tenantId, actorMembershipId: ctx.actorMembershipId },
      async (tx) => {
        const [membership] = await tx
          .select({
            id: tenantMemberships.id,
            userId: tenantMemberships.userId,
            displayName: tenantMemberships.displayName,
            roleName: tenantMemberships.roleName,
            permissions: tenantMemberships.permissions,
            status: tenantMemberships.status,
          })
          .from(tenantMemberships)
          .where(and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.memberType, "HUMAN")))
          .limit(1);

        if (!membership || !membership.userId || membership.status !== "ACTIVE") {
          throw new NotFoundException("عضویت انسانی فعالی برای این فضای کاری یافت نشد.");
        }

        const [user] = await tx
          .select({ id: platformUsers.id, email: platformUsers.email, fullName: platformUsers.fullName })
          .from(platformUsers)
          .where(eq(platformUsers.id, membership.userId))
          .limit(1);
        if (!user) throw new NotFoundException("کاربر این عضویت یافت نشد.");

        const [tenant] = await tx
          .select({
            id: tenants.id,
            slug: tenants.slug,
            activeModules: tenants.activeModules,
            shadowModules: tenants.shadowModules,
          })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1);
        if (!tenant) throw new NotFoundException("فضای کاری یافت نشد.");

        const accessToken = issueSessionToken({
          sub: membership.id,
          userId: user.id,
          tenantId: tenant.id,
        });

        this.logger.warn(
          `SUPER_ADMIN impersonation: actor=${ctx.actorMembershipId} -> tenant=${tenant.slug}`,
        );

        return {
          tenantId: tenant.id,
          tenantSlug: tenant.slug,
          membershipId: membership.id,
          displayName: membership.displayName,
          accessToken,
          user: {
            userId: user.id,
            email: user.email ?? "",
            fullName: user.fullName,
            tenantId: tenant.id,
            tenantSlug: tenant.slug,
            membershipId: membership.id,
            roleName: membership.roleName,
            permissions: (membership.permissions ?? {}) as Record<string, unknown>,
            activeModules: tenant.activeModules,
            shadowModules: tenant.shadowModules,
          },
        };
      },
    );
  }

  // -------------------------------------------------------------------------
  // 3) Global Users
  // -------------------------------------------------------------------------

  async listUsers(ctx: SecurityContext): Promise<GlobalUserView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const rows = await tx
        .select({
          id: platformUsers.id,
          email: platformUsers.email,
          phone: platformUsers.phone,
          fullName: platformUsers.fullName,
          isActive: platformUsers.isActive,
          createdAt: platformUsers.createdAt,
        })
        .from(platformUsers)
        .orderBy(desc(platformUsers.createdAt));

      const membershipCounts = await tx
        .select({ userId: tenantMemberships.userId, total: count() })
        .from(tenantMemberships)
        .groupBy(tenantMemberships.userId);
      const countMap = new Map(membershipCounts.map((m) => [m.userId ?? "", Number(m.total)]));

      return rows.map((row) => ({
        id: row.id,
        email: row.email,
        phone: row.phone,
        fullName: row.fullName,
        isActive: row.isActive,
        memberships: countMap.get(row.id) ?? 0,
        createdAt: row.createdAt.toISOString(),
      }));
    });
  }

  async setUserActive(
    ctx: SecurityContext,
    userId: string,
    isActive: boolean,
  ): Promise<{ userId: string; isActive: boolean }> {
    await this.requireSuperAdmin(ctx);
    await this.databaseService.db
      .update(platformUsers)
      .set({ isActive })
      .where(eq(platformUsers.id, userId));
    return { userId, isActive };
  }

  // -------------------------------------------------------------------------
  // 4) Plans & Global Feature Flags
  // -------------------------------------------------------------------------

  async getPlans(ctx: SecurityContext): Promise<{ plans: PlatformPlanView[]; flags: PlatformFlagsView }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const plans = Array.isArray(tokens[PLANS_KEY]) && tokens[PLANS_KEY].length > 0
        ? (tokens[PLANS_KEY] as PlatformPlanView[])
        : DEFAULT_PLANS;
      const flags = {
        ...DEFAULT_PLATFORM_FLAGS,
        ...((tokens[FLAGS_KEY] ?? {}) as Partial<PlatformFlagsView>),
      };
      return { plans, flags };
    });
  }

  async savePlans(
    ctx: SecurityContext,
    plans: PlatformPlanView[],
    flags: PlatformFlagsView,
  ): Promise<{ plans: PlatformPlanView[]; flags: PlatformFlagsView }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    await this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      await this.writeGlobalTokens(tx, systemTenantId, { [PLANS_KEY]: plans, [FLAGS_KEY]: flags });
    });
    return { plans, flags };
  }

  // -------------------------------------------------------------------------
  // 5) LLM Router (multi-provider + fallbacks)
  // -------------------------------------------------------------------------

  /** Returns the `sys_noroset` router (providers + masked key previews). */
  async getLlmRouter(ctx: SecurityContext) {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, (tx) =>
      this.llmConfig.view(tx),
    );
  }

  /** Persists providers/fallback and encrypts each master key via pgcrypto. */
  async saveLlmRouter(ctx: SecurityContext, input: LlmRouterInput) {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, (tx) =>
      this.llmConfig.saveRouter({ tenantId: systemTenantId }, tx, input),
    );
  }

  /** Live connectivity probe against the first resolvable provider. */
  async testLlmRouter(ctx: SecurityContext) {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const endpoint = await this.llmConfig.resolve(tx);
      if (!endpoint)
        return { ok: false as const, reason: "NO_CONFIG", message: "هیچ ارائه‌دهنده فعالی پیکربندی نشده است." };
      const startedAt = Date.now();
      return this.gatewayProbe(endpoint, startedAt);
    });
  }

  private async gatewayProbe(
    endpoint: { baseURL: string; model: string; apiKey: string },
    startedAt: number,
  ) {
    const { LlmGatewayService } = await import("../ai-fabric/llm-gateway.service");
    const { PII_REDACTED_MARKER } = await import("../ai-fabric/pii-redactor.service");
    const gateway = new LlmGatewayService();
    const result = await gateway.completeJson<{ ok?: boolean }>({
      ...endpoint,
      system: 'You are a connectivity probe. Reply ONLY with JSON: {"ok": true}.',
      user: "ping",
      temperature: 0,
      maxTokens: 24,
      maxRetries: 0,
      redacted: { __pii: PII_REDACTED_MARKER },
    });
    if (!result.ok) {
      return { ok: false as const, reason: result.reason, latencyMs: Date.now() - startedAt };
    }
    return {
      ok: true as const,
      model: result.model,
      latencyMs: Date.now() - startedAt,
      usage: result.usage,
    };
  }

  // -------------------------------------------------------------------------
  // 6) Announcements (global banner control)
  // -------------------------------------------------------------------------

  async listAnnouncements(ctx: SecurityContext): Promise<AnnouncementView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      return Array.isArray(tokens[ANNOUNCEMENTS_KEY])
        ? (tokens[ANNOUNCEMENTS_KEY] as AnnouncementView[])
        : [];
    });
  }

  async saveAnnouncements(
    ctx: SecurityContext,
    announcements: AnnouncementView[],
  ): Promise<AnnouncementView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    await this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      await this.writeGlobalTokens(tx, systemTenantId, { [ANNOUNCEMENTS_KEY]: announcements });
    });
    return announcements;
  }

  // -------------------------------------------------------------------------
  // 7) Global AI Agent Studio (Agent Personas)
  //
  // The platform persona directory lives on the reserved system tenant inside
  // `tenants.branding_tokens.globalAgents` (JSONB array). Zero new tables or
  // columns — every read/write flows through `readGlobalTokens`/`writeGlobalTokens`.
  // -------------------------------------------------------------------------

  /**
   * Distinct model ids advertised by the live LLM Router, used to populate the
   * `defaultModel` picker so the studio can never diverge from configured models.
   */
  async getGlobalAgentModelOptions(
    ctx: SecurityContext,
  ): Promise<{ models: string[]; defaultModel: string | null }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const view = await this.llmConfig.view(tx);
      const models: string[] = [];
      for (const provider of view.providers) {
        if (!provider.enabled) continue;
        for (const model of provider.models) {
          if (!models.includes(model)) models.push(model);
        }
      }
      return { models, defaultModel: models[0] ?? null };
    });
  }

  async listGlobalAgents(ctx: SecurityContext): Promise<GlobalAgentView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      return this.readAgentsFromTokens(tokens);
    });
  }

  async createGlobalAgent(
    ctx: SecurityContext,
    input: Omit<GlobalAgentView, "id" | "createdAt" | "updatedAt">,
  ): Promise<GlobalAgentView> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    const now = new Date().toISOString();
    const agent: GlobalAgentView = { id: randomUUID(), ...input, createdAt: now, updatedAt: now };

    await this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readAgentsFromTokens(tokens);
      await this.writeGlobalTokens(tx, systemTenantId, {
        [GLOBAL_AGENTS_KEY]: [agent, ...existing].slice(0, 200),
      });
    });

    return agent;
  }

  async updateGlobalAgent(
    ctx: SecurityContext,
    id: string,
    input: Omit<GlobalAgentView, "id" | "createdAt" | "updatedAt">,
  ): Promise<GlobalAgentView> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);

    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readAgentsFromTokens(tokens);
      const current = existing.find((agent) => agent.id === id);
      if (!current) throw new NotFoundException("ایجنت سراسری موردنظر یافت نشد.");

      const updated: GlobalAgentView = {
        ...current,
        ...input,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: new Date().toISOString(),
      };
      const next = existing.map((agent) => (agent.id === id ? updated : agent));
      await this.writeGlobalTokens(tx, systemTenantId, { [GLOBAL_AGENTS_KEY]: next });
      return updated;
    });
  }

  async deleteGlobalAgent(ctx: SecurityContext, id: string): Promise<{ id: string }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);

    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readAgentsFromTokens(tokens);
      if (!existing.some((agent) => agent.id === id)) {
        throw new NotFoundException("ایجنت سراسری موردنظر یافت نشد.");
      }
      const next = existing.filter((agent) => agent.id !== id);
      await this.writeGlobalTokens(tx, systemTenantId, { [GLOBAL_AGENTS_KEY]: next });
      return { id };
    });
  }

  /** Defensively narrows the JSONB array into well-formed `GlobalAgentView[]`. */
  private readAgentsFromTokens(tokens: Record<string, unknown>): GlobalAgentView[] {
    const raw = tokens[GLOBAL_AGENTS_KEY];
    if (!Array.isArray(raw)) return [];
    const statuses: GlobalAgentStatus[] = ["ACTIVE", "PAUSED"];
    return raw
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
      .map((entry) => {
        const status = typeof entry.status === "string" ? entry.status : "ACTIVE";
        return {
          id: typeof entry.id === "string" ? entry.id : randomUUID(),
          name: typeof entry.name === "string" ? entry.name : "",
          roleTitle: typeof entry.roleTitle === "string" ? entry.roleTitle : "",
          systemPrompt: typeof entry.systemPrompt === "string" ? entry.systemPrompt : "",
          defaultModel: typeof entry.defaultModel === "string" ? entry.defaultModel : "",
          avatarUrl: typeof entry.avatarUrl === "string" ? entry.avatarUrl : "",
          status: (statuses as string[]).includes(status) ? (status as GlobalAgentStatus) : "ACTIVE",
          createdAt: typeof entry.createdAt === "string" ? entry.createdAt : new Date().toISOString(),
          updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString(),
        } satisfies GlobalAgentView;
      });
  }

  // -------------------------------------------------------------------------
  // 8) Marketplace & 1-Click Templates (Vertical Slice 13)
  //
  // The master template library lives on the reserved system tenant inside
  // `tenants.branding_tokens.marketplaceTemplates` (JSONB array). The SuperAdmin
  // authors/edits templates here; tenants read only ACTIVE templates through the
  // workspace-facing `MarketplaceController` and install them via the Deployment
  // Engine. Zero new tables/columns — every read/write flows through
  // `readGlobalTokens`/`writeGlobalTokens`.
  // -------------------------------------------------------------------------

  async listMarketplaceTemplates(ctx: SecurityContext): Promise<MarketplaceTemplateView[]> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      return this.readTemplatesFromTokens(tokens);
    });
  }

  async createMarketplaceTemplate(
    ctx: SecurityContext,
    input: MarketplaceTemplateInput,
  ): Promise<MarketplaceTemplateView> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    const parsed = marketplaceTemplateInputSchema.parse(input);
    const now = new Date().toISOString();
    const template: MarketplaceTemplateView = {
      id: randomUUID(),
      ...parsed,
      createdAt: now,
      updatedAt: now,
    };

    await this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readTemplatesFromTokens(tokens);
      await this.writeGlobalTokens(tx, systemTenantId, {
        [MARKETPLACE_TEMPLATES_KEY]: [template, ...existing].slice(0, 200),
      });
    });

    return template;
  }

  async updateMarketplaceTemplate(
    ctx: SecurityContext,
    id: string,
    input: MarketplaceTemplateInput,
  ): Promise<MarketplaceTemplateView> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);
    const parsed = marketplaceTemplateInputSchema.parse(input);

    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readTemplatesFromTokens(tokens);
      const current = existing.find((template) => template.id === id);
      if (!current) throw new NotFoundException("الگوی مارکت‌پلیس موردنظر یافت نشد.");

      const updated: MarketplaceTemplateView = {
        ...current,
        ...parsed,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: new Date().toISOString(),
      };
      const next = existing.map((template) => (template.id === id ? updated : template));
      await this.writeGlobalTokens(tx, systemTenantId, { [MARKETPLACE_TEMPLATES_KEY]: next });
      return updated;
    });
  }

  async deleteMarketplaceTemplate(ctx: SecurityContext, id: string): Promise<{ id: string }> {
    const { systemTenantId } = await this.requireSuperAdmin(ctx);

    return this.withSystemTransaction(ctx, systemTenantId, async (tx) => {
      const tokens = await this.readGlobalTokens(tx, systemTenantId);
      const existing = this.readTemplatesFromTokens(tokens);
      if (!existing.some((template) => template.id === id)) {
        throw new NotFoundException("الگوی مارکت‌پلیس موردنظر یافت نشد.");
      }
      const next = existing.filter((template) => template.id !== id);
      await this.writeGlobalTokens(tx, systemTenantId, { [MARKETPLACE_TEMPLATES_KEY]: next });
      return { id };
    });
  }

  /**
   * Defensively narrows the JSONB array into well-formed `MarketplaceTemplateView[]`.
   * Payload sections default to empty arrays so a partially-authored template
   * never breaks the SuperAdmin listing (the Deployment Engine re-validates on
   * install).
   */
  private readTemplatesFromTokens(tokens: Record<string, unknown>): MarketplaceTemplateView[] {
    const raw = tokens[MARKETPLACE_TEMPLATES_KEY];
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
      .map((entry) => {
        const status = typeof entry.status === "string" ? entry.status : "DRAFT";
        const payload =
          entry.payload && typeof entry.payload === "object"
            ? (entry.payload as Record<string, unknown>)
            : {};
        const pickArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
        return {
          id: typeof entry.id === "string" ? entry.id : randomUUID(),
          title: typeof entry.title === "string" ? entry.title : "",
          description: typeof entry.description === "string" ? entry.description : "",
          category: typeof entry.category === "string" && entry.category ? entry.category : "general",
          icon: typeof entry.icon === "string" && entry.icon ? entry.icon : "✨",
          status: (["ACTIVE", "DRAFT"] as string[]).includes(status)
            ? (status as MarketplaceTemplateStatus)
            : "DRAFT",
          payload: {
            dataTables: pickArray(payload.dataTables),
            forms: pickArray(payload.forms),
            flows: pickArray(payload.flows),
          } as MarketplaceTemplateView["payload"],
          createdAt: typeof entry.createdAt === "string" ? entry.createdAt : new Date().toISOString(),
          updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString(),
        } satisfies MarketplaceTemplateView;
      });
  }
}
