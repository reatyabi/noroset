import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { RequestLoggingInterceptor } from './common/request-logging.interceptor';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/core/auth/auth.module';
import { AiFabricModule } from './modules/ai-fabric/ai-fabric.module';

@Module({
  imports: [DatabaseModule, AuthModule, AiFabricModule],
  controllers: [AppController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
  ],
})
export class AppModule {}
