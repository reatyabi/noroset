import { Module } from "@nestjs/common";
import { AiFabricModule } from "../ai-fabric/ai-fabric.module";
import { AuthModule } from "../core/auth/auth.module";
import { NoroFlowAiService } from "./noroflow-ai.service";
import { NoroFlowController } from "./noroflow.controller";
import { NoroFlowService } from "./noroflow.service";

@Module({
  imports: [AuthModule, AiFabricModule],
  controllers: [NoroFlowController],
  providers: [NoroFlowService, NoroFlowAiService],
  exports: [NoroFlowService, NoroFlowAiService],
})
export class NoroFlowModule {}
