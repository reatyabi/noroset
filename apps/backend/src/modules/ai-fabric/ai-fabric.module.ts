import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { MarketplaceController } from "./marketplace.controller";
import { MarketplaceService } from "./marketplace.service";
import { MarketplaceBootstrapService } from "./marketplace-bootstrap.service";
import { CreditController } from "./credit.controller";
import { CreditService } from "./credit.service";
import { CreditMeterService } from "./credit-meter.service";

/**
 * AI Fabric — Zone 4: agent bootstrapper + marketplace catalog + unified credit
 * meter. Provisions forms/tables/flows/goals/triggers from a blueprint's
 * `bundled_schemas` inside a single `withTenantTransaction` (no external
 * queues). Imports only Drizzle table objects and core contracts — never
 * another spoke's service code.
 */
@Module({
  imports: [AuthModule],
  controllers: [MarketplaceController, CreditController],
  providers: [
    MarketplaceService,
    MarketplaceBootstrapService,
    CreditMeterService,
    CreditService,
  ],
  exports: [CreditMeterService],
})
export class AiFabricModule {}
