import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { NestFactory } from '@nestjs/core';
// `esModuleInterop` is off in this project's tsconfig, so a default import
// here would compile to `.default` and crash at runtime against the plain
// CommonJS `cookie-parser` export — use `import = require` instead.
import cookieParser = require('cookie-parser');
import { AppModule } from './app.module';
import { getBuildInfo } from './common/build-info';
import { securityHeaders } from './common/security-headers';
import { SentryExceptionFilter } from './common/sentry.filter';

async function bootstrap() {
  if (process.env.SENTRY_DSN) Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV, tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1), sendDefaultPii: false });

  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const express = require('express') as typeof import('express');
  const logger = new Logger('Bootstrap');
  app.useGlobalFilters(new SentryExceptionFilter());

  // Behind Nginx: trust X-Forwarded-* so Throttler and logs see the real client IP.
  const expressApp = app.getHttpAdapter().getInstance() as {
    set: (key: string, value: unknown) => void;
  };
  expressApp.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));
  app.use(cookieParser());
  const corsOrigin = process.env.CORS_ORIGIN;
  if (corsOrigin) {
    const origins = corsOrigin.split(',').map((value) => value.trim()).filter(Boolean);
    // `credentials: true` is required for the shared session cookie to be
    // sent/accepted on cross-origin requests (e.g. api.noroset.com called
    // directly instead of through a same-host `/api` proxy).
    app.enableCors({ origin: origins.length === 1 ? origins[0] : origins, credentials: true });
  }
  const port = Number(process.env.PORT ?? 4100);
  // Development runtime binds all interfaces; dev.sh keeps the backend on 127.0.0.1:4100.
  await app.listen(port, '0.0.0.0');
  const build = getBuildInfo();
  logger.log(
    `listening on :${port} — artifact ${build.gitShaShort}` +
      (build.buildTime ? ` @ ${build.buildTime}` : '') +
      (build.dirty ? ' (dirty)' : ''),
  );
}

void bootstrap();
