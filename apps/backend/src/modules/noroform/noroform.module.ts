import { Module } from "@nestjs/common";
import { AuthModule } from "../core/auth/auth.module";
import { NoroFormController } from "./noroform.controller";
import { NoroFormService } from "./noroform.service";

@Module({
  imports: [AuthModule],
  controllers: [NoroFormController],
  providers: [NoroFormService],
})
export class NoroFormModule {}
