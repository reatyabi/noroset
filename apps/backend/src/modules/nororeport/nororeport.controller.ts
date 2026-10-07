import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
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

  // --- Dynamic Report & Chart Builder (Vertical Slice 7) ---------------------

  @Get("reports")
  listReports(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listReports(req.securityContext!);
  }

  @Post("reports")
  createReport(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createReport(req.securityContext!, raw);
  }

  @Get("reports/:id/execute")
  executeReport(
    @Param("id") id: string,
    @Query() query: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.executeReport(req.securityContext!, id, query ?? {});
  }

  // --- AI Analytics & RCA (`1x` General Skills) ------------------------------

  @Post("ai/analyze-metric")
  analyzeMetric(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.analyzeMetric(req.securityContext!, raw);
  }

  @Post("ai/generate-report")
  generateReport(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 3) {
      throw new BadRequestException("برای طراحی هوشمند گزارش، توضیح درخواست خود را وارد کنید.");
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.generateReport(req.securityContext!, body);
  }

  // --- Strategic goals & RCA actions ----------------------------------------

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
