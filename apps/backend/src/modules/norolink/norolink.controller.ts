import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroLinkService } from "./norolink.service";

@Controller("norolink")
@UseGuards(SessionGuard)
export class NoroLinkController {
  constructor(private readonly service: NoroLinkService) {}

  @Get("endpoints")
  listEndpoints(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listEndpoints(req.securityContext!);
  }

  @Post("endpoints")
  createEndpoint(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createEndpoint(req.securityContext!, raw);
  }

  @Get("logs")
  listLogs(
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
    @Query("endpointId") endpointId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listLogs(req.securityContext!, {
      cursor,
      limit: limit ? Number(limit) : undefined,
      endpointId,
    });
  }

  @Post("n8l")
  updateN8lLinks(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateN8lLinks(req.securityContext!, raw);
  }

  // --- NoroLink Studio (Slice 11, Pillar 4) ---------------------------------

  /** Endpoints + webhooks with secret NAMES and masked previews only. */
  @Get("studio")
  listStudio(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listStudio(req.securityContext!);
  }

  @Post("endpoints/save")
  saveEndpoint(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.saveEndpoint(req.securityContext!, raw);
  }

  @Post("endpoints/:id/delete")
  deleteEndpoint(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteEndpoint(req.securityContext!, id);
  }

  @Post("webhooks/save")
  saveWebhook(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.saveWebhook(req.securityContext!, raw);
  }

  @Post("webhooks/:hookKey/delete")
  deleteWebhook(@Param("hookKey") hookKey: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteWebhook(req.securityContext!, hookKey);
  }
}
