import { postJson, type AuthResponse } from "@/lib/auth-client";

export type OtpRequestResponse = {
  message: string;
  expiresAt?: string;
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

export function requestPhoneOtp(body: { phone?: string; identifier?: string }) {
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
}) {
  return postJson<RegisterCompleteResponse>("/auth/register/complete", body);
}
