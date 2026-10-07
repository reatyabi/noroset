import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { MarketplaceController } from "./marketplace.controller";
import { MarketplaceService } from "./marketplace.service";
import { MarketplaceBootstrapService } from "./marketplace-bootstrap.service";
import { TemplateDeploymentService } from "./template-deployment.service";
import { CreditController } from "./credit.controller";
import { CreditService } from "./credit.service";
import { CreditMeterService } from "./credit-meter.service";
import { LlmGatewayService } from "./llm-gateway.service";
import { LlmConfigService } from "./llm-config.service";
import { PiiRedactorService } from "./pii-redactor.service";

/**
 * AI Fabric — Zone 4: agent bootstrapper + marketplace catalog + unified credit
 * meter + the live LLM gateway & auto-PII redaction layer (Vertical Slice 9).
 *
 * Provisions forms/tables/flows/goals/triggers from a blueprint's
 * `bundled_schemas` inside a single `withTenantTransaction` (no external
 * queues). Imports only Drizzle table objects and core contracts — never
 * another spoke's service code.
 *
 * The `LlmGatewayService`, `LlmConfigService` and `PiiRedactorService` are
 * exported so each spoke's AI engine can consume them directly (the same
 * sanctioned seam as `CreditMeterService`); spokes still never import each other.
 */
@Module({
  imports: [AuthModule],
  controllers: [MarketplaceController, CreditController],
  providers: [
    MarketplaceService,
    MarketplaceBootstrapService,
    TemplateDeploymentService,
    CreditMeterService,
    CreditService,
    LlmGatewayService,
    LlmConfigService,
    PiiRedactorService,
  ],
  exports: [CreditMeterService, LlmGatewayService, LlmConfigService, PiiRedactorService],
})
export class AiFabricModule {}

