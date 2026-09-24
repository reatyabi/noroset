import type { Response } from 'express';

/** Name of the httpOnly session cookie shared across every `*.noroset.com` host. */
export const SESSION_COOKIE_NAME = 'noroset_session';

const SEVEN_DAYS_MS = 1000 * 60 * 60 * 24 * 7;

function cookieDomain(): string | undefined {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  return domain ? domain : undefined;
}

/**
 * Sets the shared session cookie so the token issued by `/auth/*` is
 * automatically sent by the browser on every subdomain covered by
 * `COOKIE_DOMAIN` (e.g. `.noroset.com` → noroset.com, form.noroset.com, ...).
 * `secure` is always false in dev-only mode (http://localhost).
 *
 * CSRF: `sameSite: 'lax'` blocks cross-site POSTs from foreign origins from
 * attaching this cookie. Cross-subdomain CSRF (attacker-controlled *.noroset.com)
 * remains an ops concern — do not host untrusted origins on COOKIE_DOMAIN.
 */
export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: false, // dev-only: http
    sameSite: 'lax',
    domain: cookieDomain(),
    maxAge: SEVEN_DAYS_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: false, // dev-only: http
    sameSite: 'lax',
    domain: cookieDomain(),
    path: '/',
  });
}
