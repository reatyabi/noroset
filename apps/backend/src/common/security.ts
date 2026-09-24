import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export type AccessTokenPayload = {
  sub?: unknown;
  username?: unknown;
  phone?: unknown;
  /** Session generation — must match User.tokenVersion. */
  tv?: unknown;
  iat?: unknown;
  exp?: unknown;
};

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, salt, hash] = storedHash.split(':');
  if (algorithm !== 'scrypt' || !salt || !hash) return false;

  const expected = Buffer.from(hash, 'hex');
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hashOtp(code: string, phone: string): string {
  const pepper = process.env.OTP_PEPPER?.trim() || process.env.AUTH_TOKEN_SECRET?.trim();
  if (!pepper) {
    // dev-only fallback — no production enforcement.
    return createHmac('sha256', 'noroset-dev-pepper').update(`${phone}:${code}`).digest('hex');
  }
  return createHmac('sha256', pepper).update(`${phone}:${code}`).digest('hex');
}

function base64url(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

export function signAccessToken(payload: Record<string, unknown>): string {
  const secret = process.env.AUTH_TOKEN_SECRET;
  if (!secret) throw new Error('AUTH_TOKEN_SECRET is not configured');

  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const body = {
    ...payload,
    iat: now,
    exp: now + 60 * 60 * 24 * 7,
  };

  const encodedHeader = base64url(JSON.stringify(header));
  const encodedBody = base64url(JSON.stringify(body));
  const signature = createHmac('sha256', secret).update(`${encodedHeader}.${encodedBody}`).digest('base64url');

  return `${encodedHeader}.${encodedBody}.${signature}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload | undefined {
  const secret = process.env.AUTH_TOKEN_SECRET;
  if (!secret) throw new Error('AUTH_TOKEN_SECRET is not configured');

  const [encodedHeader, encodedBody, signature] = token.split('.');
  if (!encodedHeader || !encodedBody || !signature) return undefined;

  const expected = createHmac('sha256', secret).update(`${encodedHeader}.${encodedBody}`).digest('base64url');
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return undefined;

  try {
    const payload = JSON.parse(Buffer.from(encodedBody, 'base64url').toString('utf8')) as AccessTokenPayload;
    if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) return undefined;
    return payload;
  } catch {
    return undefined;
  }
}
