import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Public } from './auth/public.decorator';
import { getBuildInfo } from './common/build-info';
import { DatabaseService } from './database/database.service';

@Controller()
export class AppController {
  constructor(private readonly databaseService: DatabaseService) {}

  @Public()
  @Get('health')
  async health() {
    const started = Date.now();
    const build = getBuildInfo();
    try {
      await this.databaseService.db.execute(sql`SELECT 1`);
      return {
        status: 'ok',
        service: 'noroset-backend',
        db: 'up',
        latencyMs: Date.now() - started,
        gitSha: build.gitSha,
        gitShaShort: build.gitShaShort,
        buildTime: build.buildTime,
        dirty: build.dirty,
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'degraded',
        service: 'noroset-backend',
        db: 'down',
        latencyMs: Date.now() - started,
        gitSha: build.gitSha,
        gitShaShort: build.gitShaShort,
        buildTime: build.buildTime,
        dirty: build.dirty,
      });
    }
  }
}
