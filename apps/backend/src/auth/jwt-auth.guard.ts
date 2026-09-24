import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { nsUsers } from '@noroset/db';
import type { Request } from 'express';
import { verifyAccessToken } from '../common/security';
import { SESSION_COOKIE_NAME } from '../common/session-cookie';
import { DatabaseService } from '../database/database.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import type { AuthenticatedUser } from './current-user.decorator';

const STATUS_MESSAGES: Record<string, string> = {
  suspended: 'حساب کاربری شما به‌طور موقت تعلیق شده است.',
  banned: 'حساب کاربری شما مسدود شده است.',
  pending: 'حساب کاربری شما هنوز فعال نشده است.',
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException('برای دسترسی به این بخش وارد حساب کاربری خود شوید.');

    const payload = verifyAccessToken(token);
    if (!payload || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('نشست کاربری معتبر نیست یا منقضی شده است.');
    }

    const [user] = await this.database.db
      .select({
        userId: nsUsers.userId,
        username: nsUsers.username,
        email: nsUsers.email,
        platformRole: nsUsers.platformRole,
        status: nsUsers.status,
      })
      .from(nsUsers)
      .where(eq(nsUsers.userId, payload.sub))
      .limit(1);

    if (!user) throw new UnauthorizedException('کاربر پیدا نشد.');
    if (user.status !== 'active') {
      throw new UnauthorizedException(STATUS_MESSAGES[user.status] ?? 'حساب کاربری غیرفعال است.');
    }

    request.user = {
      userId: user.userId,
      username: user.username,
      email: user.email,
      platformRole: user.platformRole as AuthenticatedUser['platformRole'],
      status: user.status,
    };
    return true;
  }

  private extractToken(request: Request): string | undefined {
    const authorization = request.headers.authorization;
    if (authorization) {
      const [scheme, token] = authorization.trim().split(/\s+/);
      if (scheme?.toLowerCase() === 'bearer' && token) return token;
    }

    const cookieToken = request.cookies?.[SESSION_COOKIE_NAME];
    return typeof cookieToken === 'string' && cookieToken ? cookieToken : undefined;
  }
}
