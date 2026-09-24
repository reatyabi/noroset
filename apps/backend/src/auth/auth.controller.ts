import { Body, Controller, Get, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ParseDto } from '../common/parse-dto.pipe';
import { clearSessionCookie, setSessionCookie } from '../common/session-cookie';
import { AuthenticatedUser, CurrentUser } from './current-user.decorator';
import { parseLoginDto, parseRegisterDto, type LoginDto, type RegisterDto } from './auth.dto';
import { Public } from './public.decorator';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  async register(@Body(ParseDto(parseRegisterDto)) body: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.register(body);
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  async login(@Body(ParseDto(parseLoginDto)) body: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(body);
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Public()
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    // Tokens are stateless (no session/OTP tables in scope) — logout just
    // discards the client's copy of the cookie/bearer token.
    clearSessionCookie(res);
    return { message: 'از حساب کاربری خارج شدید.' };
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.me(user.userId);
  }
}
