import { Module } from "@nestjs/common";
import { AiFabricModule } from "../ai-fabric/ai-fabric.module";
import { AuthModule } from "../core/auth/auth.module";
import { NoroDataAiService } from "./norodata-ai.service";
import { NoroDataController } from "./norodata.controller";
import { NoroDataService } from "./norodata.service";

/**
 * NoroData — Spoke 2. Imports `AiFabricModule` ONLY to obtain the shared
 * `CreditMeterService` (`1x` General AI Skills, INTERACTIVE channel). No
 * spoke-to-spoke service imports: cross-spoke interaction happens through the
 * `domainEventBus` and direct `@noroset/db` table objects.
 */
@Module({
  imports: [AuthModule, AiFabricModule],
  controllers: [NoroDataController],
  providers: [NoroDataService, NoroDataAiService],
  exports: [NoroDataService],
})
export class NoroDataModule {}
