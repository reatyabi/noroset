import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TenancyController } from './tenancy.controller';
import { TenancyService } from './tenancy.service';

/**
 * NoroCore tenancy — the 2-tier hierarchy (`tenants.parent_tenant_id`).
 * Imports `AuthModule` only for `SessionGuard`; all persistence goes through
 * `DatabaseService.withTenantTransaction` / `withUserLookupTransaction`.
 */
@Module({
  imports: [AuthModule],
  controllers: [TenancyController],
  providers: [TenancyService],
  exports: [TenancyService],
})
export class TenancyModule {}
