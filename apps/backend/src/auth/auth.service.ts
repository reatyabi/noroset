import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { eq, or } from 'drizzle-orm';
import { nsUsers } from '@noroset/db';
import { isBootstrapAdminEmail } from '../common/bootstrap-admin';
import { hashPassword, signAccessToken, verifyPassword } from '../common/security';
import { DatabaseService } from '../database/database.service';
import type { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(private readonly database: DatabaseService) {}

  async register(dto: RegisterDto) {
    const existing = await this.database.db
      .select({ userId: nsUsers.userId })
      .from(nsUsers)
      .where(
        dto.username
          ? or(eq(nsUsers.email, dto.email), eq(nsUsers.username, dto.username))
          : eq(nsUsers.email, dto.email),
      )
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException('این ایمیل یا شناسه کاربری قبلاً ثبت شده است.');
    }

    const passwordHash = await hashPassword(dto.password);
    const platformRole = isBootstrapAdminEmail(dto.email) ? 'super_admin' : 'user';

    const [user] = await this.database.db
      .insert(nsUsers)
      .values({
        email: dto.email,
        username: dto.username ?? null,
        passwordHash,
        firstName: dto.firstName ?? null,
        lastName: dto.lastName ?? null,
        phoneNumber: dto.phoneNumber ?? null,
        gender: dto.gender ?? null,
        platformRole,
        // No email/OTP verification flow in this simplified auth model —
        // registration activates the account immediately.
        status: 'active',
        lastLoginAt: new Date(),
      })
      .returning();

    return this.presentSession(user);
  }

  async login(dto: LoginDto) {
    const [user] = await this.database.db
      .select()
      .from(nsUsers)
      .where(or(eq(nsUsers.email, dto.identifier), eq(nsUsers.username, dto.identifier)))
      .limit(1);

    if (!user || !user.passwordHash || !(await verifyPassword(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('ایمیل/شناسه کاربری یا رمز عبور نادرست است.');
    }
    if (user.status !== 'active') {
      throw new UnauthorizedException('حساب کاربری شما فعال نیست.');
    }

    await this.database.db.update(nsUsers).set({ lastLoginAt: new Date() }).where(eq(nsUsers.userId, user.userId));

    return this.presentSession(user);
  }

  async me(userId: string) {
    const [user] = await this.database.db.select().from(nsUsers).where(eq(nsUsers.userId, userId)).limit(1);
    if (!user) throw new BadRequestException('کاربر پیدا نشد.');
    return this.presentUser(user);
  }

  private presentSession(user: typeof nsUsers.$inferSelect) {
    const accessToken = signAccessToken({ sub: user.userId });
    return { accessToken, user: this.presentUser(user) };
  }

  private presentUser(user: typeof nsUsers.$inferSelect) {
    return {
      userId: user.userId,
      username: user.username,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      gender: user.gender,
      avatarUrl: user.avatarUrl,
      platformRole: user.platformRole,
      status: user.status,
      preferences: user.preferences,
      createdAt: user.createdAt,
    };
  }
}
