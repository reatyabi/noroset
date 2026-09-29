import { getJson, postJson } from "@/lib/auth-client";

export type CreditWallet = {
  wallet: { balance: number; starterCredits: number };
  agents: Array<{
    id: string;
    displayName: string;
    status: string;
    offering: {
      offeringType: string;
      creditMultiplier: number;
      minCreditRequired: number;
      trialRunsRemaining: number;
    } | null;
  }>;
};

export type MemberCredit = {
  id: string;
  displayName: string;
  memberType: string;
  aiTierAccess: string;
  monthlyCreditLimit: number;
  creditsUsedThisMonth: number;
};

export type AdvisorChatResult = {
  allowed: boolean;
  charged?: number;
  trialUsed?: boolean;
  reply?: string;
  reason?: string;
};

export function getCreditWallet() {
  return getJson<CreditWallet>("/ai/credits/wallet");
}

export function getCreditMembers() {
  return getJson<MemberCredit[]>("/ai/credits/members");
}

export function advisorChat(message: string) {
  return postJson<AdvisorChatResult>("/ai/advisor/chat", { message });
}
