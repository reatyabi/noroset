import { getJson, postJson, type AuthResponse, type AuthUser } from "@/lib/auth-client";

/** Shape returned by `GET /auth/me` / the `user` object on every auth response. */
export type AuthSessionUser = AuthUser;

export type OtpRequestResponse = {
  message: string;
  expiresAt?: string;
  /** Development only — present because no SMS provider is configured. */
  devCode?: string;
};

export type PhoneVerifyLoginResponse = AuthResponse & {
  mode: "login";
  message: string;
};

export type PhoneVerifyRegisterResponse = {
  mode: "register";
  registrationToken: string;
  accountUsername?: string;
  message: string;
};

export type RegisterCompleteResponse = AuthResponse & {
  mode: "register";
  message: string;
};

export type PasswordLoginResponse = AuthResponse & {
  mode: "login";
  message: string;
};

export type ForgotPasswordResponse = OtpRequestResponse;

export type VerifyResetOtpResponse = {
  resetToken: string;
  message: string;
};

export function requestPhoneOtp(body: { phone?: string; identifier?: string; purpose?: "login" | "register" }) {
  return postJson<OtpRequestResponse>("/auth/phone/request-otp", body);
}

export function verifyPhoneOtp(body: { phone?: string; identifier?: string; code: string }) {
  return postJson<PhoneVerifyLoginResponse | PhoneVerifyRegisterResponse>("/auth/phone/verify-otp", body);
}

export function loginWithPassword(body: { identifier: string; password: string }) {
  return postJson<PasswordLoginResponse>("/auth/login", body);
}

export function completeRegistration(body: {
  registrationToken: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  password?: string | null;
  username?: string | null;
  gender?: string | null;
}) {
  return postJson<RegisterCompleteResponse>("/auth/register/complete", body);
}

/** Step 1 of the forgot-password flow. */
export function forgotPassword(body: { identifier: string }) {
  return postJson<ForgotPasswordResponse>("/auth/forgot-password", body);
}

/** Step 2 — exchanges the reset code for a single-use `resetToken`. */
export function verifyResetOtp(body: { identifier: string; code: string }) {
  return postJson<VerifyResetOtpResponse>("/auth/verify-reset-otp", body);
}

/** Step 3 — applies the new password (invalidates all existing sessions). */
export function resetPassword(body: { resetToken: string; newPassword: string }) {
  return postJson<{ message: string }>("/auth/reset-password", body);
}

/** Reads the current session. Throws `ApiError` with status 401 when unauthenticated. */
export function getSession(accessToken?: string) {
  return getJson<AuthUser>("/auth/me", accessToken);
}

export function logout() {
  return postJson<{ message: string }>("/auth/logout", {});
}

