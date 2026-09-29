import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { RequestLoggingInterceptor } from './common/request-logging.interceptor';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/core/auth/auth.module';
import { AiFabricModule } from './modules/ai-fabric/ai-fabric.module';
import { NoroFormModule } from './modules/noroform/noroform.module';
import { NoroDataModule } from './modules/norodata/norodata.module';
import { NoroFlowModule } from './modules/noroflow/noroflow.module';
import { NoroFileModule } from './modules/norofile/norofile.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AiFabricModule,
    NoroFormModule,
    NoroDataModule,
    NoroFlowModule,
    NoroFileModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
  ],
})
export class AppModule {}
