export type AuthUser = {
  id: string;
  username: string;
  phone: string;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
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

export function writeAuthSession(session: AuthResponse) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(authStorageKey, JSON.stringify({ user: session.user }));
  window.dispatchEvent(new CustomEvent("noroset-auth-changed"));
}
