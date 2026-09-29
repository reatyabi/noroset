import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { SecurityContext } from '@noroset/db';
import { verifySessionToken } from './jwt';

export const SESSION_COOKIE_NAME = 'noroset_session';

export interface AuthenticatedRequest extends Request {
  securityContext?: SecurityContext;
  /** Verified session identity — the raw `sub`/`userId`/`tenantId` from the JWT. */
  session?: { membershipId: string; userId: string; tenantId: string };
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return undefined;
}

function extractToken(req: Request): string | undefined {
  const cookie = readCookie(req, SESSION_COOKIE_NAME);
  if (cookie) return cookie;
  const authorization = req.headers.authorization;
  if (authorization && authorization.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim();
  }
  return undefined;
}

/**
 * Verifies the `noroset_session` cookie (or an `Authorization: Bearer` token
 * for non-browser clients) and populates `req.securityContext` so downstream
 * handlers can call `withTenantTransaction`.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractToken(request);
    if (!token) throw new UnauthorizedException('احراز هویت لازم است.');
    const payload = verifySessionToken(token);
    if (!payload) throw new UnauthorizedException('نشست نامعتبر است.');
    request.securityContext = { tenantId: payload.tenantId, actorMembershipId: payload.sub };
    request.session = { membershipId: payload.sub, userId: payload.userId, tenantId: payload.tenantId };
    return true;
  }
}
