import { Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { MarketplaceService } from "./marketplace.service";

@Controller("marketplace")
export class MarketplaceController {
  constructor(private readonly service: MarketplaceService) {}

  /** Public catalog (used by both `(marketing)/marketplace` and the workspace). */
  @Get("blueprints")
  list(
    @Query("category") category?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.service.listBlueprints({
      category,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  /** One-click agent-led provisioning (protected by SessionGuard). */
  @Post("hire/:slug")
  @UseGuards(SessionGuard)
  hire(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.hire(req.securityContext!, slug);
  }
}
