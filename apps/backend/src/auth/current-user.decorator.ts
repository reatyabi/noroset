import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AuthenticatedUser = {
  userId: string;
  username: string | null;
  email: string;
  platformRole: 'user' | 'super_admin';
  status: string;
};

/**
 * Injects the user resolved by `JwtAuthGuard` (`request.user`) straight into
 * a controller method, instead of every module re-verifying the token itself.
 */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
  const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
  return request.user;
});
