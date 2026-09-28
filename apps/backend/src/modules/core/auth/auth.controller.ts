import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { parseLoginBody, parseRegisterBody } from './dto';
import { AuthenticatedRequest, SESSION_COOKIE_NAME, SessionGuard } from './session.guard';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function cookieOptions(): Record<string, unknown> {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.register(parseRegisterBody(raw));
    res.cookie(SESSION_COOKIE_NAME, session.accessToken, cookieOptions());
    return session;
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.login(parseLoginBody(raw));
    res.cookie(SESSION_COOKIE_NAME, session.accessToken, cookieOptions());
    return session;
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE_NAME, {
      path: '/',
      ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
    });
    return { message: 'با موفقیت خارج شدید.' };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  async me(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.authService.me(req.securityContext!);
  }
}
