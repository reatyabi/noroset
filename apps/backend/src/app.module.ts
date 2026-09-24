import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { BusinessModule } from './business/business.module';
import { RequestLoggingInterceptor } from './common/request-logging.interceptor';
import { DatabaseModule } from './database/database.module';
import { SubscriptionModule } from './subscription/subscription.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }]),
    DatabaseModule,
    AuthModule,
    BusinessModule,
    SubscriptionModule,
  ],
  controllers: [AppController],
  providers: [
    // Centralized authentication gateway: every route requires a valid
    // session unless explicitly marked with @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Default request-rate limit; auth-sensitive routes tighten this further
    // with @Throttle(...) (see AuthController).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
  ],
})
export class AppModule {}
