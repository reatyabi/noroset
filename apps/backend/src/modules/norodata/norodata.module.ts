import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroDataController } from "./norodata.controller";
import { NoroDataService } from "./norodata.service";

@Module({
  imports: [AuthModule],
  controllers: [NoroDataController],
  providers: [NoroDataService],
  exports: [NoroDataService],
})
export class NoroDataModule {}
