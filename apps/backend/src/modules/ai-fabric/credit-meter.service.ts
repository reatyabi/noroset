import { Injectable, Logger } from "@nestjs/common";
import { eq } from "drizzle-orm";
import {
  aiTenantSettings,
  tenantMemberships,
  type CreditConfig,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";

/**
 * Unified AI Credit & Multiplier engine (Dual-Channel Credit RBAC).
 *
 *   TRIGGER channel     - automated triggers deduct from the central tenant pool
 *                         (ai_tenant_settings.credit_config).
 *   INTERACTIVE channel - interactive user AI actions check the per-member quota
 *                         in tenant_memberships.permissions (aiTierAccess,
 *                         monthlyCreditLimit, creditsUsedThisMonth).
 *
 * A specialized agent carries a creditMultiplier (2x-5x) and a minCreditRequired
 * wallet floor; the first `trialRuns` runs are free. Base NoroAI runs at 1x.
 */

export type CreditChannel = "TRIGGER" | "INTERACTIVE";

export type AiTierAccess = "NONE" | "GENERAL_ONLY" | "SPECIFIED_AGENTS";

export interface CreditChargeInput {
  ctx: SecurityContext;
  channel: CreditChannel;
  baseCost: number;
  creditMultiplier?: number;
  minCreditRequired?: number;
  agentMembershipId?: string;
}

export interface CreditChargeResult {
  allowed: boolean;
  charged: number;
  remainingBalance?: number;
  trialUsed?: boolean;
  reason?: string;
}

export interface MemberCreditRbac {
  aiTierAccess: AiTierAccess;
  monthlyCreditLimit: number;
  creditsUsedThisMonth: number;
}

const DEFAULT_MEMBER_CREDIT: MemberCreditRbac = {
  aiTierAccess: "GENERAL_ONLY",
  monthlyCreditLimit: 200,
  creditsUsedThisMonth: 0,
};

const DEFAULT_CREDIT_CONFIG: CreditConfig = { balance: 500, starterCredits: 500 };

@Injectable()
export class CreditMeterService {
  private readonly logger = new Logger("CreditMeter");

  async charge(tx: DbTransaction, input: CreditChargeInput): Promise<CreditChargeResult> {
    const multiplier = Math.max(1, input.creditMultiplier ?? 1);
    const cost = input.baseCost * multiplier;

    if (input.channel === "TRIGGER") {
      return this.chargeTrigger(tx, input, cost, multiplier);
    }
    return this.chargeInteractive(tx, input, cost, multiplier);
  }

  async getWallet(tx: DbTransaction, tenantId: string): Promise<CreditConfig> {
    const [row] = await tx
      .select({ creditConfig: aiTenantSettings.creditConfig })
      .from(aiTenantSettings)
      .where(eq(aiTenantSettings.tenantId, tenantId))
      .limit(1);
    return row?.creditConfig ?? DEFAULT_CREDIT_CONFIG;
  }

  private async chargeTrigger(
    tx: DbTransaction,
    input: CreditChargeInput,
    cost: number,
    multiplier: number,
  ): Promise<CreditChargeResult> {
    const [settings] = await tx
      .select({ id: aiTenantSettings.id, creditConfig: aiTenantSettings.creditConfig })
      .from(aiTenantSettings)
      .where(eq(aiTenantSettings.tenantId, input.ctx.tenantId))
      .limit(1);

    const credit = settings?.creditConfig ?? DEFAULT_CREDIT_CONFIG;

    const trial = await this.consumeTrialRun(tx, input);
    if (trial) {
      return { allowed: true, charged: 0, remainingBalance: credit.balance, trialUsed: true };
    }

    const minRequired = Math.max(0, input.minCreditRequired ?? 0);
    if (credit.balance < minRequired) {
      return {
        allowed: false,
        charged: 0,
        remainingBalance: credit.balance,
        reason: `موجودی اعتبار کافی نیست (حداقل ${minRequired} اعتبار برای این ایجنت لازم است).`,
      };
    }
    if (credit.balance < cost) {
      return { allowed: false, charged: 0, remainingBalance: credit.balance, reason: "موجودی اعتبار مرکزی کافی نیست." };
    }

    const newBalance = credit.balance - cost;
    await tx
      .update(aiTenantSettings)
      .set({ creditConfig: { ...credit, balance: newBalance } })
      .where(eq(aiTenantSettings.tenantId, input.ctx.tenantId));

    this.logger.debug(`[TRIGGER] -${cost} (x${multiplier}) -> balance ${newBalance}`);
    return { allowed: true, charged: cost, remainingBalance: newBalance };
  }

  private async chargeInteractive(
    tx: DbTransaction,
    input: CreditChargeInput,
    cost: number,
    multiplier: number,
  ): Promise<CreditChargeResult> {
    const memberId = input.ctx.actorMembershipId;
    const [member] = await tx
      .select({ permissions: tenantMemberships.permissions })
      .from(tenantMemberships)
      .where(eq(tenantMemberships.id, memberId))
      .limit(1);

    const rbac = this.readRbac(member?.permissions);

    if (rbac.aiTierAccess === "NONE") {
      return { allowed: false, charged: 0, reason: "دسترسی هوش مصنوعی برای این کاربر غیرفعال است." };
    }
    if (rbac.aiTierAccess === "GENERAL_ONLY" && multiplier > 1) {
      return { allowed: false, charged: 0, reason: "این کاربر فقط به قابلیت‌های عمومی نورو‌ای‌آی (۱x) دسترسی دارد." };
    }

    const effectiveCost = rbac.aiTierAccess === "GENERAL_ONLY" ? input.baseCost : cost;
    if (rbac.creditsUsedThisMonth + effectiveCost > rbac.monthlyCreditLimit) {
      return { allowed: false, charged: 0, reason: "سقف اعتبار ماهانه این کاربر تکمیل شده است." };
    }

    const nextUsed = rbac.creditsUsedThisMonth + effectiveCost;
    await tx
      .update(tenantMemberships)
      .set({
        permissions: {
          ...(member?.permissions ?? {}),
          aiTierAccess: rbac.aiTierAccess,
          monthlyCreditLimit: rbac.monthlyCreditLimit,
          creditsUsedThisMonth: nextUsed,
        },
      })
      .where(eq(tenantMemberships.id, memberId));

    this.logger.debug(`[INTERACTIVE] -${effectiveCost} (x${multiplier}) -> used ${nextUsed}`);
    return { allowed: true, charged: effectiveCost };
  }

  private readRbac(permissions: unknown): MemberCreditRbac {
    if (!permissions || typeof permissions !== "object") return DEFAULT_MEMBER_CREDIT;
    const p = permissions as Record<string, unknown>;
    const aiTierAccess =
      p.aiTierAccess === "NONE" || p.aiTierAccess === "GENERAL_ONLY" || p.aiTierAccess === "SPECIFIED_AGENTS"
        ? p.aiTierAccess
        : DEFAULT_MEMBER_CREDIT.aiTierAccess;
    return {
      aiTierAccess,
      monthlyCreditLimit: typeof p.monthlyCreditLimit === "number" ? p.monthlyCreditLimit : DEFAULT_MEMBER_CREDIT.monthlyCreditLimit,
      creditsUsedThisMonth: typeof p.creditsUsedThisMonth === "number" ? p.creditsUsedThisMonth : DEFAULT_MEMBER_CREDIT.creditsUsedThisMonth,
    };
  }

  private async consumeTrialRun(tx: DbTransaction, input: CreditChargeInput): Promise<boolean> {
    if (!input.agentMembershipId) return false;
    const [agent] = await tx
      .select({ agentConfig: tenantMemberships.agentConfig })
      .from(tenantMemberships)
      .where(eq(tenantMemberships.id, input.agentMembershipId))
      .limit(1);

    const config = (agent?.agentConfig ?? {}) as Record<string, unknown>;
    const offering = (config.offering ?? {}) as Record<string, unknown>;
    const remaining = typeof offering.trialRunsRemaining === "number" ? offering.trialRunsRemaining : 0;
    if (remaining <= 0) return false;

    await tx
      .update(tenantMemberships)
      .set({
        agentConfig: {
          ...config,
          offering: { ...offering, trialRunsRemaining: remaining - 1 },
        },
      })
      .where(eq(tenantMemberships.id, input.agentMembershipId));
    return true;
  }
}
