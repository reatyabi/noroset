import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroFlowController } from "./noroflow.controller";
import { NoroFlowService } from "./noroflow.service";

@Module({
  imports: [AuthModule],
  controllers: [NoroFlowController],
  providers: [NoroFlowService],
  exports: [NoroFlowService],
})
export class NoroFlowModule {}
