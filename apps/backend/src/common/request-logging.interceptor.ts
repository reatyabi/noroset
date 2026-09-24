import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * Structured request log line for docker/journal aggregation.
 * Format: method path status durationMs ip
 */
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const started = Date.now();
    const { method, originalUrl } = req;
    // Skip noisy health probes in info logs (still error if non-2xx).
    const quiet = originalUrl === '/health' || originalUrl.startsWith('/health?');

    return next.handle().pipe(
      tap({
        next: () => {
          if (quiet && res.statusCode < 400) return;
          this.logger.log(
            `${method} ${originalUrl} ${res.statusCode} ${Date.now() - started}ms ip=${req.ip ?? '-'}`,
          );
        },
        error: (err: unknown) => {
          const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: number }).status) : 500;
          this.logger.warn(
            `${method} ${originalUrl} ${status || 500} ${Date.now() - started}ms ip=${req.ip ?? '-'} err=${
              err instanceof Error ? err.message : 'unknown'
            }`,
          );
        },
      }),
    );
  }
}
