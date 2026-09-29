import { getJson, postJson, type AuthResponse, type AuthUser } from "@/lib/auth-client";

/** Shape returned by `GET /auth/me` / the `user` object on every auth response. */
export type AuthSessionUser = AuthUser;

export type RegisterInput = {
  email: string;
  password: string;
  fullName: string;
};

export type LoginInput = {
  identifier: string;
  password: string;
};

export function register(body: RegisterInput) {
  return postJson<AuthResponse>("/auth/register", body);
}

export function loginWithPassword(body: LoginInput) {
  return postJson<AuthResponse>("/auth/login", body);
}

/** Reads the current session. Throws `ApiError` with status 401 when unauthenticated. */
export function getSession(accessToken?: string) {
  return getJson<AuthUser>("/auth/me", accessToken);
}

/**
 * Authoritative client-side session probe.
 *
 * `noroset_session` is an `httpOnly` cookie, so `document.cookie` can never see
 * it — the only reliable check is asking the backend (`GET /auth/me`), which
 * answers 401 when there is no live session. Use this before client-side
 * actions that must be authenticated (e.g. hiring a marketplace agent).
 */
export async function hasLiveSession(): Promise<boolean> {
  try {
    await getSession();
    return true;
  } catch {
    return false;
  }
}

export function logout() {
  return postJson<{ message: string }>("/auth/logout", {});
}

/**
 * Switches the active organization/workspace (`tenants.parent_tenant_id` tree).
 *
 * The backend verifies an ACTIVE human membership in the target tenant and
 * re-issues the `noroset_session` cookie, so callers only need to persist the
 * returned `user` locally (`writeAuthSession`) and refresh server components.
 */
export function switchWorkspace(tenantId: string) {
  return postJson<AuthResponse>("/auth/switch-workspace", { tenantId });
}


