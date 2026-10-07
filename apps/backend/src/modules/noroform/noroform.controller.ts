import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFormAiService } from "./noroform-ai.service";
import { NoroFormService } from "./noroform.service";

@Controller("noroform")
@UseGuards(SessionGuard)
export class NoroFormController {
  constructor(
    private readonly service: NoroFormService,
    private readonly aiService: NoroFormAiService,
  ) {}

  @Get("schemas")
  list(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listSchemas(req.securityContext!);
  }

  @Get("schemas/:id")
  getOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getSchema(req.securityContext!, id);
  }

  @Post("schemas")
  create(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createSchema(req.securityContext!, raw);
  }

  @Patch("schemas/:id")
  update(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateSchema(req.securityContext!, id, raw);
  }

  @Get("schemas/:id/submissions")
  listSubmissions(
    @Param("id") id: string,
    @Query("page") page: string | undefined,
    @Query("limit") limit: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listSubmissions(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      id,
      { page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined },
    );
  }

  @Post("schemas/:id/submit")
  submit(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.submit(req.securityContext!, id, raw);
  }

  /** DRAFT → PUBLISHED; derives the public slug for `EXTERNAL_PUBLIC` forms. */
  @Post("schemas/:id/publish")
  publish(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.publishSchema(req.securityContext!, id);
  }

  /** Records strictly linked to this form (proxied to NoroData). */
  @Get("schemas/:id/results")
  listResults(
    @Param("id") id: string,
    @Query("page") page: string | undefined,
    @Query("limit") limit: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listResults(
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      req.securityContext!,
      id,
      { page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined },
    );
  }

  /** `1x` General AI Skill: natural language → ready-to-edit fieldsSchema. */
  @Post("ai/generate-fields")
  generateFields(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.generateFields(req.securityContext!, raw);
  }

  /** `1x` General AI Skill: voice / OCR text → structured form values. */
  @Post("ai/autofill")
  autofill(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.autofill(req.securityContext!, raw);
  }
}

