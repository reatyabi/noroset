import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFormService } from "./noroform.service";

@Controller("noroform")
@UseGuards(SessionGuard)
export class NoroFormController {
  constructor(private readonly service: NoroFormService) {}

  @Get("schemas")
  list(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listSchemas(req.securityContext!);
  }

  @Post("schemas/:id/submit")
  submit(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.submit(req.securityContext!, id, raw);
  }
}
