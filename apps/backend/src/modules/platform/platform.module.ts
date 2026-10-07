import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { AiFabricModule } from "../ai-fabric/ai-fabric.module";
import { PlatformStudioController } from "./platform-studio.controller";
import { PlatformStudioService } from "./platform-studio.service";

/**
 * "NoroSet OS" SuperAdmin Studio — Vertical Slice 10.
 *
 * Imports `AiFabricModule` only for the exported `LlmConfigService` (the
 * sanctioned seam). All global platform state is stored on the reserved system
 * tenant (`sys_noroset`) inside existing JSONB/`BYTEA` columns — zero new tables.
 */
@Module({
  imports: [AuthModule, AiFabricModule],
  controllers: [PlatformStudioController],
  providers: [PlatformStudioService],
  exports: [PlatformStudioService],
})
export class PlatformModule {}
