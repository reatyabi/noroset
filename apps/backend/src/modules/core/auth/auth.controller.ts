import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { parseLoginBody, parseRegisterBody } from './dto';
import { AuthenticatedRequest, SESSION_COOKIE_NAME, SessionGuard } from './session.guard';
import { clearCookieOptions, setSessionCookie } from './cookie';
import { parseSwitchWorkspaceBody } from '../tenancy/dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.register(parseRegisterBody(raw));
    setSessionCookie(res, session.accessToken);
    return session;
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.login(parseLoginBody(raw));
    setSessionCookie(res, session.accessToken);
    return session;
  }

  /** Switches the active organization/workspace and re-issues the session cookie. */
  @Post('switch-workspace')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async switchWorkspace(
    @Body() raw: unknown,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { tenantId } = parseSwitchWorkspaceBody(raw);
    const session = await this.authService.switchWorkspace(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.session!.userId,
      tenantId,
    );
    setSessionCookie(res, session.accessToken);
    return session;
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE_NAME, clearCookieOptions());
    return { message: 'با موفقیت خارج شدید.' };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  async me(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.authService.me(req.securityContext!);
  }
}
