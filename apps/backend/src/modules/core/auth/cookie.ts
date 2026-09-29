import type { Response } from 'express';
import { SESSION_COOKIE_NAME } from './session.guard';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Flags shared by every route that sets or clears `noroset_session`
 * (`/auth/*` and the workspace-switch endpoint). Kept in one place so a session
 * issued by switching tenants is indistinguishable from a login session.
 */
export function cookieOptions(): Record<string, unknown> {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

/** Clears the session cookie with the same path/domain it was issued with. */
export function clearCookieOptions(): Record<string, unknown> {
  return {
    path: '/',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

export function setSessionCookie(res: Response, accessToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, accessToken, cookieOptions());
}
