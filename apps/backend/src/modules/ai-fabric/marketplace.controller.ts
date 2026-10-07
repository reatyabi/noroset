import { Controller, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { MarketplaceService } from "./marketplace.service";
import { TemplateDeploymentService } from "./template-deployment.service";

@Controller("marketplace")
export class MarketplaceController {
  constructor(
    private readonly service: MarketplaceService,
    private readonly templates: TemplateDeploymentService,
  ) {}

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

  // --- Marketplace & 1-Click Templates (Vertical Slice 13) ------------------

  /** ACTIVE global templates available to install in the workspace. */
  @Get("templates")
  @UseGuards(SessionGuard)
  listTemplates() {
    return this.templates.listActiveTemplates();
  }

  /** One-click install of a global template via the Deployment Engine. */
  @Post("templates/:id/install")
  @UseGuards(SessionGuard)
  installTemplate(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.templates.installTemplate(req.securityContext!, id);
  }
}
