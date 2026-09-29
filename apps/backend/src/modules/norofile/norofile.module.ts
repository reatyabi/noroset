import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroFileController } from "./norofile.controller";
import { NoroFileService } from "./norofile.service";

@Module({
  imports: [AuthModule],
  controllers: [NoroFileController],
  providers: [NoroFileService],
})
export class NoroFileModule {}
