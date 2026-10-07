import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PositionsController } from './positions.controller';
import { PositionsService } from './positions.service';
import { TenancyController } from './tenancy.controller';
import { TenancyService } from './tenancy.service';

/**
 * NoroCore tenancy — the 2-tier hierarchy (`tenants.parent_tenant_id`) plus the
 * organizational positions (`پست سازمانی`) surface used by the Team Studio and by
 * NoroFlow stage assignment.
 *
 * Imports `AuthModule` only for `SessionGuard`; all persistence goes through
 * `DatabaseService.withTenantTransaction` / `withUserLookupTransaction`.
 */
@Module({
  imports: [AuthModule],
  controllers: [TenancyController, PositionsController],
  providers: [TenancyService, PositionsService],
  exports: [TenancyService, PositionsService],
})
export class TenancyModule {}

