import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { AiFabricModule } from "../ai-fabric/ai-fabric.module";
import { NoroFormController } from "./noroform.controller";
import { NoroFormAiService } from "./noroform-ai.service";
import { NoroFormService } from "./noroform.service";

/**
 * NoroForm — Spoke 1: dynamic JSONB form engine, Iranian native business
 * fields, 1x AI form builder/autofill, publication + digital receipt.
 *
 * Imports AiFabricModule (which exports `CreditMeterService`) for the 1x
 * INTERACTIVE credit charge. Never imports another spoke's services: the
 * companion `.norodata` table and ON_CAPTURE trigger are written through
 * `@noroset/db` table objects inside `withTenantTransaction`, and the closed
 * loop with NoroData/NoroFlow runs over the in-process event dispatcher.
 */
@Module({
  imports: [AuthModule, AiFabricModule],
  controllers: [NoroFormController],
  providers: [NoroFormService, NoroFormAiService],
  exports: [NoroFormService],
})
export class NoroFormModule {}

