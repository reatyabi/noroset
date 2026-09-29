import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { AiFabricModule } from "../ai-fabric/ai-fabric.module";
import { NoroReportController } from "./nororeport.controller";
import { NoroReportService } from "./nororeport.service";

@Module({
  imports: [AuthModule, AiFabricModule],
  controllers: [NoroReportController],
  providers: [NoroReportService],
  exports: [NoroReportService],
})
export class NoroReportModule {}
