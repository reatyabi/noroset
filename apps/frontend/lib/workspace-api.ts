import { getJson, patchJson, postJson, deleteJson } from "@/lib/auth-client";

/**
 * Workspace API client.
 *
 * Mirrors `ns_workspaces` / `ns_workspace_members` and the `business` module's
 * workspace endpoints: every route is scoped by `businessId` first, so a
 * workspace can never be addressed outside its tenant. The backend re-checks
 * membership (`requireMembership`) and management rights
 * (`requireWorkspaceManager`) on every call.
 */

/** Mirrors `ns_workspaces_status_check`. */
export type WorkspaceStatus = "active" | "archived" | "disabled";
/** Mirrors `ns_workspace_members_workspace_role_check`. */
export type WorkspaceRole = "admin" | "editor" | "viewer";

/** A row of `ns_workspaces`, as returned by the backend. */
export type Workspace = {
  workspaceId: string;
  businessId: string;
  name: string;
  /** Unique per business (`ns_workspaces_business_slug_uidx`). */
  slug: string;
  description: string | null;
  iconUrl: string | null;
  isDefault: boolean;
  status: WorkspaceStatus;
  /** JSONB extension point (module permissions, per-workspace prefs, …). */
  settings: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

/** A row of `ns_workspace_members`, as returned by the backend. */
export type WorkspaceMember = {
  workspaceMemberId: string;
  businessId: string;
  workspaceId: string;
  userId: string;
  workspaceRole: WorkspaceRole | null;
  /** JSONB permission overrides (e.g. `can_edit_noroflow`). */
  permissions: Record<string, unknown>;
  addedBy: string | null;
  createdAt: string;
};

export type CreateWorkspaceInput = {
  name: string;
  /** Lowercase latin, digits and hyphens, 2–100 chars (`requireSlug`). */
  slug: string;
  description?: string | null;
};

/** Body of `PATCH .../workspaces/:workspaceId`. An absent key is untouched. */
export type UpdateWorkspaceInput = Partial<{
  name: string;
  description: string | null;
  iconUrl: string | null;
  isDefault: boolean;
  status: WorkspaceStatus;
  settings: Record<string, unknown>;
}>;

export type AddWorkspaceMemberInput = {
  /** `ns_users.user_id` of the business member to add. */
  userId: string;
  workspaceRole?: WorkspaceRole;
};

export type UpdateWorkspaceMemberInput = Partial<{
  workspaceRole: WorkspaceRole;
  permissions: Record<string, unknown>;
}>;

export function listWorkspaces(businessId: string) {
  return getJson<Workspace[]>(`/businesses/${businessId}/workspaces`);
}

export function createWorkspace(businessId: string, body: CreateWorkspaceInput) {
  return postJson<Workspace>(`/businesses/${businessId}/workspaces`, body);
}

export function updateWorkspace(businessId: string, workspaceId: string, body: UpdateWorkspaceInput) {
  return patchJson<Workspace>(`/businesses/${businessId}/workspaces/${workspaceId}`, body);
}

export function listWorkspaceMembers(businessId: string, workspaceId: string) {
  return getJson<WorkspaceMember[]>(`/businesses/${businessId}/workspaces/${workspaceId}/members`);
}

export function addWorkspaceMember(businessId: string, workspaceId: string, body: AddWorkspaceMemberInput) {
  return postJson<WorkspaceMember>(`/businesses/${businessId}/workspaces/${workspaceId}/members`, body);
}

export function updateWorkspaceMember(
  businessId: string,
  workspaceId: string,
  workspaceMemberId: string,
  body: UpdateWorkspaceMemberInput,
) {
  return patchJson<WorkspaceMember>(
    `/businesses/${businessId}/workspaces/${workspaceId}/members/${workspaceMemberId}`,
    body,
  );
}

export function removeWorkspaceMember(businessId: string, workspaceId: string, workspaceMemberId: string) {
  return deleteJson<{ message: string }>(
    `/businesses/${businessId}/workspaces/${workspaceId}/members/${workspaceMemberId}`,
  );
}

// --- Labels & permission hints -------------------------------------------------

export const workspaceStatusLabels: Record<WorkspaceStatus, string> = {
  active: "فعال",
  archived: "بایگانی‌شده",
  disabled: "غیرفعال",
};

export const workspaceRoleLabels: Record<WorkspaceRole, string> = {
  admin: "مدیر",
  editor: "ویرایشگر",
  viewer: "بیننده",
};

/** What each workspace role may do, surfaced in the UI so the choice is informed. */
export const workspaceRoleHints: Record<WorkspaceRole, string> = {
  admin: "مدیریت کامل ورک‌اسپیس و اعضا",
  editor: "ساخت و ویرایش محتوا",
  viewer: "فقط مشاهده",
};

/**
 * Whether a business role may create workspaces.
 *
 * Mirrors `WORKSPACE_CREATOR_ROLES` in `business.service.ts` so the UI never
 * offers a control the API would reject. `owner` also manages any workspace,
 * which is why `canManageAll` is separate.
 */
export function canCreateWorkspace(businessRole: string | null | undefined): boolean {
  return businessRole === "owner" || businessRole === "billing_admin" || businessRole === "employee";
}

/** Mirrors `BUSINESS_MANAGER_ROLES`: owners manage every workspace in the tenant. */
export function canManageAllWorkspaces(businessRole: string | null | undefined): boolean {
  return businessRole === "owner";
}
