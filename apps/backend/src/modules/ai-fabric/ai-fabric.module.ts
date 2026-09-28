import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { MarketplaceController } from "./marketplace.controller";
import { MarketplaceService } from "./marketplace.service";
import { MarketplaceBootstrapService } from "./marketplace-bootstrap.service";

/**
 * AI Fabric — Zone 4: agent bootstrapper + marketplace catalog.
 *
 * Provisions forms/tables/flows/goals/triggers from a blueprint's
 * `bundled_schemas` inside a single `withTenantTransaction` (no external
 * queues). Imports only Drizzle table objects and core contracts — never
 * another spoke's service code.
 */
@Module({
  imports: [AuthModule],
  controllers: [MarketplaceController],
  providers: [MarketplaceService, MarketplaceBootstrapService],
})
export class AiFabricModule {}
