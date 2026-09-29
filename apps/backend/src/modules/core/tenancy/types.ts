/** Roles allowed to manage an organization or workspace. */
export const MANAGER_ROLES = ['OWNER', 'ADMIN'] as const;

export function isManagerRole(roleName: string | null | undefined): boolean {
  return roleName === 'OWNER' || roleName === 'ADMIN';
}

/** `permissions.aiTierAccess` — interactive AI credit tier. */
export type AiTierAccess = 'NONE' | 'GENERAL_ONLY' | 'SPECIFIED_AGENTS';

export const AI_TIER_ACCESS: readonly AiTierAccess[] = ['NONE', 'GENERAL_ONLY', 'SPECIFIED_AGENTS'];

/** A row of `tenants` as surfaced by the 2-tier hierarchy endpoint. */
export interface HierarchyTenant {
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
}

/** Tier 1 organization/business with its nested Tier 2 workspaces. */
export interface HierarchyOrganization extends HierarchyTenant {
  workspaces: HierarchyTenant[];
}

export interface HierarchyResponse {
  organizations: HierarchyOrganization[];
  activeOrganizationId: string | null;
  activeWorkspaceId: string;
}

/** A tenant member (human or AI agent) as returned by `GET /core/members`. */
export interface TenantMemberView {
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
}

/** Shape returned by create/update endpoints so the UI can refresh in place. */
export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  parentTenantId: string | null;
  brandingTokens: Record<string, unknown>;
  activeModules: string[];
  shadowModules: string[];
}
