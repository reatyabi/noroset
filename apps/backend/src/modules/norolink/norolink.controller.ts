import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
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
}
