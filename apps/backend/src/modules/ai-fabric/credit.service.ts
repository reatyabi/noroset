import { Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import {
  aiTenantSettings,
  catalogAgentBlueprints,
  tenantMemberships,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "./credit-meter.service";

@Injectable()
export class CreditService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
  ) {}

  private get db() {
    return this.databaseService.db;
  }

  /** Central wallet balance + hired AI agents (with offering multipliers). */
  async getWallet(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [settings] = await tx
        .select({ creditConfig: aiTenantSettings.creditConfig })
        .from(aiTenantSettings)
        .where(eq(aiTenantSettings.tenantId, ctx.tenantId))
        .limit(1);

      const agents = await tx
        .select({
          id: tenantMemberships.id,
          displayName: tenantMemberships.displayName,
          status: tenantMemberships.status,
          agentConfig: tenantMemberships.agentConfig,
        })
        .from(tenantMemberships)
        .where(and(eq(tenantMemberships.tenantId, ctx.tenantId), eq(tenantMemberships.memberType, "AI_AGENT")));

      return {
        wallet: settings?.creditConfig ?? { balance: 500, starterCredits: 500 },
        agents: agents.map((a) => {
          const config = (a.agentConfig ?? {}) as Record<string, unknown>;
          return {
            id: a.id,
            displayName: a.displayName,
            status: a.status,
            offering: config.offering ?? null,
          };
        }),
      };
    });
  }

  /** Per-member Credit RBAC (interactive channel quotas). */
  async getMembers(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const members = await tx
        .select({
          id: tenantMemberships.id,
          displayName: tenantMemberships.displayName,
          memberType: tenantMemberships.memberType,
          permissions: tenantMemberships.permissions,
        })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.tenantId, ctx.tenantId));

      return members.map((m) => {
        const p = (m.permissions ?? {}) as Record<string, unknown>;
        return {
          id: m.id,
          displayName: m.displayName,
          memberType: m.memberType,
          aiTierAccess: p.aiTierAccess ?? "GENERAL_ONLY",
          monthlyCreditLimit: p.monthlyCreditLimit ?? 200,
          creditsUsedThisMonth: p.creditsUsedThisMonth ?? 0,
        };
      });
    });
  }

  /** Interactive advisory chat — charges the member quota with the advisor's multiplier. */
  async advisorChat(ctx: SecurityContext, message: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [agent] = await tx
        .select({
          id: tenantMemberships.id,
          agentConfig: tenantMemberships.agentConfig,
        })
        .from(tenantMemberships)
        .innerJoin(catalogAgentBlueprints, eq(tenantMemberships.agentBlueprintId, catalogAgentBlueprints.id))
        .where(
          and(
            eq(tenantMemberships.tenantId, ctx.tenantId),
            eq(tenantMemberships.memberType, "AI_AGENT"),
            eq(catalogAgentBlueprints.slug, "strategic-labor-law-advisor"),
          ),
        )
        .limit(1);

      if (!agent) throw new NotFoundException("مشاور هوشمند برای این فضای کاری استخدام نشده است.");

      const config = (agent.agentConfig ?? {}) as Record<string, unknown>;
      const offering = (config.offering ?? {}) as Record<string, unknown>;
      const multiplier = typeof offering.creditMultiplier === "number" ? offering.creditMultiplier : 2;
      const minCreditRequired = typeof offering.minCreditRequired === "number" ? offering.minCreditRequired : 0;

      const result = await this.creditMeter.charge(tx, {
        ctx,
        channel: "INTERACTIVE",
        baseCost: 1,
        creditMultiplier: multiplier,
        minCreditRequired,
        agentMembershipId: agent.id,
      });

      if (!result.allowed) {
        return { allowed: false, reason: result.reason ?? "شارژ اعتبار ممکن نیست." };
      }

      return {
        allowed: true,
        charged: result.charged,
        trialUsed: result.trialUsed ?? false,
        reply: `تحلیل شما: «${message}». توصیه مشاور: بر پایه اسناد سازمانی، ابتدا هدف را به شاخص‌های قابل اندازه‌گیری تبدیل و سپس مسیول هر اقدام را مشخص کنید. (پاسخ نمونه — نسخه ۱x/${multiplier}x)`,
      };
    });
  }
}
