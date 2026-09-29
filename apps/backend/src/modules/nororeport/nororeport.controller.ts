import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroReportService } from "./nororeport.service";

@Controller("nororeport")
@UseGuards(SessionGuard)
export class NoroReportController {
  constructor(private readonly service: NoroReportService) {}

  @Get("overview")
  overview(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.overview(req.securityContext!);
  }

  @Post("goals/:id/evaluate")
  evaluate(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.evaluateGoal(req.securityContext!, id, raw);
  }

  @Post("insights/:id/apply")
  apply(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.applyInsight(req.securityContext!, id);
  }
}
