import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFlowService } from "./noroflow.service";

@Controller("noroflow")
@UseGuards(SessionGuard)
export class NoroFlowController {
  constructor(private readonly service: NoroFlowService) {}

  @Get("tasks")
  list(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTasks(req.securityContext!);
  }

  @Post("tasks/:id/review")
  review(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.review(req.securityContext!, id, raw);
  }
}
