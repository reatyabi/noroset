/**
 * The `user` object every `/auth/*` response carries — mirrors
 * `AuthService.presentUser` on the backend.
 */
export type AuthUser = {
  userId: string;
  username: string | null;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
  nationalId: string | null;
  gender: string | null;
  avatarUrl: string | null;
  platformRole: string;
  status: string;
  preferences: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type AuthResponse = {
  user: AuthUser;
  accessToken?: string;
};

export const authStorageKey = "noroset.auth";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export function getApiUrl() {
  if (typeof window === "undefined") {
    return (process.env.INTERNAL_API_URL ?? "http://127.0.0.1:4100").replace(/\/$/, "");
  }

  return (process.env.NEXT_PUBLIC_API_URL ?? "/api").replace(/\/$/, "");
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join("، ") : payload.message;
    throw new ApiError(message || "درخواست با خطا روبه‌رو شد.", response.status);
  }

  return payload as T;
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(getApiUrl() + path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return parseResponse<T>(response);
}

export async function patchJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(getApiUrl() + path, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return parseResponse<T>(response);
}

/**
 * Authenticated DELETE.
 *
 * The body is optional because some delete routes are addressed entirely by
 * their path (`.../members/:id`), while others take a payload to identify what
 * to remove.
 */
export async function deleteJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(getApiUrl() + path, {
    method: "DELETE",
    credentials: "include",
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

  return parseResponse<T>(response);
}

/**
 * Authenticated GET. The session travels in the httpOnly `noroset_session`
 * cookie set by `/auth/*`, hence `credentials: "include"`; `Authorization` is
 * accepted as an optional override for token-only clients.
 */
export async function getJson<T>(path: string, accessToken?: string): Promise<T> {
  const response = await fetch(getApiUrl() + path, {
    method: "GET",
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });

  return parseResponse<T>(response);
}

export function writeAuthSession(session: AuthResponse) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(authStorageKey, JSON.stringify({ user: session.user }));
  window.dispatchEvent(new CustomEvent("noroset-auth-changed"));
}

/**
 * Cached (non-authoritative) copy of the last `user` object the API returned.
 *
 * Used to paint a name/avatar instantly while `GET /auth/me` is in flight; the
 * httpOnly session cookie stays the single source of truth for authorization.
 */
export function readAuthSession(): AuthUser | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(authStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: AuthUser };
    return parsed.user ?? null;
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(authStorageKey);
  window.dispatchEvent(new CustomEvent("noroset-auth-changed"));
}

/** Reads the raw session cookie value (browser only) — used by client-side guards. */
export function hasSessionCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split("; ").some((entry) => entry.startsWith(`${SESSION_COOKIE_NAME}=`));
}

export const SESSION_COOKIE_NAME = "noroset_session";

export function displayNameOf(user: Pick<AuthUser, "firstName" | "lastName" | "username" | "email"> | null) {
  if (!user) return "";
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  if (fullName) return fullName;
  return user.username ?? user.email;
}

export function platformRoleLabelOf(role: string | null | undefined) {
  if (role === "super_admin") return "مدیر پلتفرم";
  if (role === "user") return "کاربر";
  return role ?? "";
}
