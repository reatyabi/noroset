import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { FilesController } from "./files.controller";
import { NoroFileController } from "./norofile.controller";
import { NoroFileService } from "./norofile.service";

@Module({
  imports: [AuthModule],
  controllers: [NoroFileController, FilesController],
  providers: [NoroFileService],
})
export class NoroFileModule {}
