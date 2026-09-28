import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SessionTokenPayload {
  /** Membership id (`tenant_memberships.id`). */
  sub: string;
  /** Platform user id (`platform_users.id`). */
  userId: string;
  /** Tenant id (`tenants.id`). */
  tenantId: string;
  iat: number;
  exp: number;
}

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function authTokenSecret(): string {
  return process.env.AUTH_TOKEN_SECRET ?? 'noroset-dev-insecure-secret';
}

function base64Url(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

/** Issues an HMAC-SHA256 (HS256) JWT carrying the session identity. */
export function issueSessionToken(payload: Omit<SessionTokenPayload, 'iat' | 'exp'>): string {
  const secret = authTokenSecret();
  const now = Math.floor(Date.now() / 1000);
  const full: SessionTokenPayload = { ...payload, iat: now, exp: now + TOKEN_TTL_SECONDS };
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(full));
  return `${header}.${body}.${sign(`${header}.${body}`, secret)}`;
}

/** Verifies signature + expiry; returns `null` on any failure (never throws). */
export function verifySessionToken(token: string): SessionTokenPayload | null {
  const secret = authTokenSecret();
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;

  const expected = sign(`${header}.${body}`, secret);
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof payload.sub !== 'string' || typeof payload.userId !== 'string' || typeof payload.tenantId !== 'string') {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
