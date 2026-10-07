import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroLinkController } from "./norolink.controller";
import { NoroLinkService } from "./norolink.service";
import { PublicN8lController } from "./public.controller";
import {
  PublicFormGatewayController,
  PublicFormSlugController,
  PublicWebhookGatewayController,
} from "./public-gateway.controller";

@Module({
  imports: [AuthModule],
  controllers: [
    NoroLinkController,
    PublicN8lController,
    PublicFormGatewayController,
    PublicFormSlugController,
    PublicWebhookGatewayController,
  ],
  providers: [NoroLinkService],
  exports: [NoroLinkService],
})
export class NoroLinkModule {}
