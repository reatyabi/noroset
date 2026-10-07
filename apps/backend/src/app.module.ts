import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { RequestLoggingInterceptor } from './common/request-logging.interceptor';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/core/auth/auth.module';
import { TenancyModule } from './modules/core/tenancy/tenancy.module';
import { AiFabricModule } from './modules/ai-fabric/ai-fabric.module';
import { NoroFormModule } from './modules/noroform/noroform.module';
import { NoroDataModule } from './modules/norodata/norodata.module';
import { NoroFlowModule } from './modules/noroflow/noroflow.module';
import { NoroFileModule } from './modules/norofile/norofile.module';
import { NoroLinkModule } from './modules/norolink/norolink.module';
import { NoroReportModule } from './modules/nororeport/nororeport.module';
import { PlatformModule } from './modules/platform/platform.module';
import { RealtimeModule } from './modules/realtime/realtime.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    TenancyModule,
    AiFabricModule,
    NoroFormModule,
    NoroDataModule,
    NoroFlowModule,
    NoroFileModule,
    NoroLinkModule,
    NoroReportModule,
    PlatformModule,
    RealtimeModule,
  ],

  controllers: [AppController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
  ],
})
export class AppModule {}
