import { getJson, patchJson, postJson } from "@/lib/auth-client";

/**
 * Shape of `GET /auth/me` — mirrors `AuthService.presentUser` on the backend.
 *
 * `platformRole`, `status`, `nationalId`, `username` and `email` are
 * server-owned: the profile form renders them read-only because `PATCH /auth/me`
 * rejects them (the DTO whitelist has no entry for them).
 */
export type ProfileUser = {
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

/** Body of `PATCH /auth/me`. An absent key leaves the column untouched; `null` clears it. */
export type ProfileUpdateInput = {
  firstName?: string | null;
  lastName?: string | null;
  phoneNumber?: string | null;
  /** `email` is NOT NULL, so it must be a non-empty string when sent. */
  email?: string;
  username?: string | null;
  nationalId?: string | null;
  gender?: string | null;
  avatarUrl?: string | null;
  /** Requires the caller to already be a `super_admin`. */
  platformRole?: "user" | "super_admin";
  /** Requires the caller to already be a `super_admin`. */
  status?: "pending" | "active" | "suspended" | "banned";
};

export function getProfile(accessToken?: string) {
  return getJson<ProfileUser>("/auth/me", accessToken);
}

export function updateProfile(body: ProfileUpdateInput) {
  return patchJson<ProfileUser>("/auth/me", body);
}

export function changePassword(body: { currentPassword: string; newPassword: string }) {
  return postJson<{ message: string }>("/auth/me/password", body);
}
