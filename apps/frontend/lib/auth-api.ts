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

export function logout() {
  return postJson<{ message: string }>("/auth/logout", {});
}


