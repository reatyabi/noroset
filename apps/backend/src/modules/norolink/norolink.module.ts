import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroLinkController } from "./norolink.controller";
import { NoroLinkService } from "./norolink.service";
import { PublicN8lController } from "./public.controller";

@Module({
  imports: [AuthModule],
  controllers: [NoroLinkController, PublicN8lController],
  providers: [NoroLinkService],
  exports: [NoroLinkService],
})
export class NoroLinkModule {}
