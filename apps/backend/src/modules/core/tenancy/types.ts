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

/**
 * Lifecycle of an organizational position (`tenant_memberships.permissions`).
 *
 * - `OPEN`    → a ghost/empty seat reserved for `NoroFlow` assignment.
 * - `INVITED` → a ghost seat with an email invite pending acceptance.
 * - `FILLED`  → the seat is held by a real human identity.
 */
export type PositionInviteStatus = 'OPEN' | 'INVITED' | 'FILLED';

export const POSITION_INVITE_STATUS: readonly PositionInviteStatus[] = ['OPEN', 'INVITED', 'FILLED'];

/**
 * An organizational position (`پست سازمانی`) projected from a `tenant_memberships`
 * row. A ghost position is a real membership row (`member_type='HUMAN'`) bound to
 * a placeholder `platform_users` identity, so `noroflow_tasks.assignee_membership_id`
 * can reference it before any human accepts the seat — zero schema drift.
 */
export interface PositionView {
  /** `tenant_memberships.id` — the value stored on `noroflow_tasks`. */
  id: string;
  /** Human-facing position title, e.g. «مدیر مالی» (falls back to `display_name`). */
  title: string;
  /** Role tier driving NoroFlow `ROLE` fallback resolution. */
  roleName: string;
  /** `true` while the seat has no accepted human holder. */
  isGhost: boolean;
  inviteStatus: PositionInviteStatus;
  /** Email the seat was invited to, when one was supplied. */
  inviteEmail: string | null;
  /** Opaque, non-secret invite token (JSONB only — never a credential). */
  inviteToken: string | null;
  /** Name of the current holder (ghost placeholder or accepted member). */
  holderName: string;
  /** Email of the accepted holder, or `null` for a ghost seat. */
  holderEmail: string | null;
  /** `tenant_memberships.status` (`ACTIVE` / `PAUSED` / `REVOKED`). */
  membershipStatus: string;
  monthlyCreditLimit: number;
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
