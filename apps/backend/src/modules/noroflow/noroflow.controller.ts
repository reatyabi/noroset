import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFlowAiService } from "./noroflow-ai.service";
import { NoroFlowService } from "./noroflow.service";

@Controller("noroflow")
@UseGuards(SessionGuard)
export class NoroFlowController {
  constructor(
    private readonly service: NoroFlowService,
    private readonly aiService: NoroFlowAiService,
  ) {}

  // --- Definitions ----------------------------------------------------------

  @Get("definitions")
  listDefinitions(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listDefinitions(req.securityContext!);
  }

  /** The 4 canonical Persian templates + the tenant's status-column options. */
  @Get("definitions/templates")
  listTemplates(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTemplates(req.securityContext!);
  }

  @Post("definitions")
  createDefinition(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createDefinition(req.securityContext!, raw);
  }

  @Patch("definitions/:id")
  updateDefinition(
    @Param("id") id: string,
    @Body() raw: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateDefinition(req.securityContext!, id, raw);
  }

  /** Manual start of an entity-bound flow for a specific NoroData record. */
  @Post("definitions/:id/start")
  startDefinition(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.startDefinition(req.securityContext!, id, raw);
  }

  // --- Cartable -------------------------------------------------------------

  @Get("tasks")
  listTasks(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTasks(req.securityContext!);
  }

  @Post("tasks/:id/review")
  review(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.review(req.securityContext!, id, raw);
  }

  // --- SLA Radar ------------------------------------------------------------

  @Get("instances")
  listInstances(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listInstances(req.securityContext!);
  }

  // --- General AI Skills (`1x`) --------------------------------------------

  @Post("ai/generate-flow")
  generateFlow(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.generateFlow(req.securityContext!, raw);
  }

  @Post("ai/summarize-task/:taskId")
  summarizeTask(@Param("taskId") taskId: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.summarizeTask(req.securityContext!, taskId);
  }
}
