import { deleteJson, getJson, patchJson, postJson } from "@/lib/auth-client";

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

/** Tier of interactive AI access granted to a member (`permissions.aiTierAccess`). */
export type AiTierAccess = "NONE" | "GENERAL_ONLY" | "SPECIFIED_AGENTS";

export type MemberRole = "OWNER" | "ADMIN" | "MEMBER";

/** A tenant row as seen by the 2-tier hierarchy (`parentTenantId === null` = Business). */
export type HierarchyTenant = {
  id: string;
  name: string;
  slug: string;
  parentTenantId: string | null;
  roleName: string;
  status: string;
  brandingTokens: Record<string, unknown>;
  activeModules: string[];
  shadowModules: string[];
  isActive: boolean;
};

/** Tier 1 — `سازمان / کسب‌وکار`, with its nested Tier 2 workspaces. */
export type HierarchyOrganization = HierarchyTenant & { workspaces: HierarchyTenant[] };

export type Hierarchy = {
  organizations: HierarchyOrganization[];
  activeOrganizationId: string | null;
  activeWorkspaceId: string;
};

export type TenantSummary = {
  id: string;
  name: string;
  slug: string;
  parentTenantId: string | null;
  brandingTokens: Record<string, unknown>;
  activeModules: string[];
  shadowModules: string[];
};

export type TenantMemberView = {
  id: string;
  displayName: string;
  memberType: string;
  roleName: string;
  status: string;
  email: string | null;
  aiTierAccess: string;
  monthlyCreditLimit: number;
  creditsUsedThisMonth: number;
  createdAt: string;
};

export type BrandingTokensInput = Partial<{
  primaryLight: string;
  primaryDark: string;
  radius: string;
  logoUrl: string;
  bio: string;
  wallpaper: string;
}>;

export type CreateTenantInput = {
  name: string;
  slug?: string;
  brandingTokens?: BrandingTokensInput;
  switchSession?: boolean;
};

export type UpdateCurrentTenantInput = {
  name?: string;
  slug?: string;
  brandingTokens?: BrandingTokensInput;
};

export type AddMemberInput = {
  email: string;
  fullName?: string;
  roleName: MemberRole;
  aiTierAccess: AiTierAccess;
  monthlyCreditLimit: number;
};

export function getHierarchy() {
  return getJson<Hierarchy>("/core/hierarchy");
}

export function createOrganization(body: CreateTenantInput) {
  return postJson<{ organization: TenantSummary; membershipId: string; switched: boolean }>(
    "/core/organizations",
    body,
  );
}

export function createWorkspace(orgId: string, body: CreateTenantInput) {
  return postJson<{ workspace: TenantSummary; membershipId: string; switched: boolean }>(
    `/core/organizations/${orgId}/workspaces`,
    body,
  );
}

/** Edits whichever tenant is currently active — the Business OR the Workspace. */
export function updateCurrentTenant(body: UpdateCurrentTenantInput) {
  return patchJson<TenantSummary>("/core/workspaces/current", body);
}

export function listTenantMembers() {
  return getJson<TenantMemberView[]>("/core/members");
}

export function addTenantMember(body: AddMemberInput) {
  return postJson<{ member: TenantMemberView; createdUser: boolean }>("/core/members", body);
}

// ---------------------------------------------------------------------------
// Organizational positions (`پست سازمانی`) — Vertical Slice 8
//
// A position is a real human membership that may be EMPTY (a "ghost" seat), so
// NoroFlow can assign stage tasks to it before any human accepts the seat.
// ---------------------------------------------------------------------------

/** Lifecycle of an organizational position (`permissions.inviteStatus`). */
export type PositionInviteStatus = "OPEN" | "INVITED" | "FILLED";

export type PositionView = {
  /** `tenant_memberships.id` — the id `noroflow_tasks` stores as assignee. */
  id: string;
  title: string;
  roleName: string;
  /** `true` while the seat has no accepted human holder. */
  isGhost: boolean;
  inviteStatus: PositionInviteStatus;
  inviteEmail: string | null;
  /** Opaque, non-secret invite token. */
  inviteToken: string | null;
  holderName: string;
  holderEmail: string | null;
  membershipStatus: string;
  monthlyCreditLimit: number;
  createdAt: string;
};

export type CreatePositionInput = {
  title: string;
  roleName: MemberRole;
  inviteEmail?: string;
  monthlyCreditLimit: number;
};

export type InvitePositionInput = {
  email: string;
  fullName?: string;
};

export type AssignPositionInput = InvitePositionInput;

export function listPositions() {
  return getJson<PositionView[]>("/core/positions");
}

export function createPosition(body: CreatePositionInput) {
  return postJson<PositionView>("/core/positions", body);
}

export function inviteToPosition(id: string, body: InvitePositionInput) {
  return postJson<PositionView>(`/core/positions/${id}/invite`, body);
}

export function assignPosition(id: string, body: AssignPositionInput) {
  return postJson<PositionView>(`/core/positions/${id}/assign`, body);
}

/** Soft-deletes a position (`status = 'REVOKED'`); never a hard delete. */
export function revokePosition(id: string) {
  return deleteJson<PositionView>(`/core/positions/${id}`);
}

export const positionStatusLabels: Record<PositionInviteStatus, string> = {
  OPEN: "غیرفعال (بدون متصدی)",
  INVITED: "دعوت‌شده",
  FILLED: "متصدی دارد",
};

export const aiTierLabels: Record<AiTierAccess, string> = {
  NONE: "غیرفعال",
  GENERAL_ONLY: "فقط مهارت‌های عمومی",
  SPECIFIED_AGENTS: "ایجنت‌های مشخص",
};

export const memberRoleLabels: Record<MemberRole, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  MEMBER: "عضو",
};

/** Mirrors `MANAGER_ROLES` on the backend so the UI never offers a denied action. */
export function canManageTenant(roleName: string | null | undefined): boolean {
  return roleName === "OWNER" || roleName === "ADMIN";
}

