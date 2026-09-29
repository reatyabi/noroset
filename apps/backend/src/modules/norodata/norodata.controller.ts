import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroDataAiService } from "./norodata-ai.service";
import { NoroDataService } from "./norodata.service";

@Controller("norodata")
@UseGuards(SessionGuard)
export class NoroDataController {
  constructor(
    private readonly service: NoroDataService,
    private readonly aiService: NoroDataAiService,
  ) {}

  // --- Tables ---------------------------------------------------------------

  @Get("tables")
  listTables(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTables(req.securityContext!);
  }

  @Get("tables/templates")
  listTemplates(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTemplates(req.securityContext!);
  }

  @Post("tables")
  createTable(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createTable(req.securityContext!, raw);
  }

  @Patch("tables/:id")
  updateTable(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateTable(req.securityContext!, id, raw);
  }

  /** "همگام‌سازی فوری با حافظه هوش مصنوعی" — rebuilds knowledge chunks. */
  @Post("tables/:id/sync-ai")
  syncAi(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.syncAi(req.securityContext!, id);
  }

  /** One-click `NoroForm` creation from the table's columns. */
  @Post("tables/:id/create-form")
  createForm(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createFormFromTable(req.securityContext!, id, raw);
  }

  // --- Records --------------------------------------------------------------

  @Get("tables/:id/records")
  listRecords(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listRecords(req.securityContext!, id);
  }

  @Post("tables/:id/records")
  createRecord(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createRecord(req.securityContext!, id, this.readRecordBody(raw));
  }

  @Patch("records/:id")
  updateRecord(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateRecord(req.securityContext!, id, this.readRecordBody(raw));
  }

  @Delete("records/:id")
  deleteRecord(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteRecord(req.securityContext!, id);
  }

  // --- Cross-table record links (`data.__links`) ----------------------------

  @Get("tables/:id/records/:recordId/links")
  listLinks(
    @Param("id") id: string,
    @Param("recordId") recordId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listLinks(req.securityContext!, id, recordId);
  }

  @Post("tables/:id/records/:recordId/links")
  addLink(
    @Param("id") id: string,
    @Param("recordId") recordId: string,
    @Body() raw: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.addLink(req.securityContext!, id, recordId, raw);
  }

  // --- CSV import / export --------------------------------------------------

  @Get("tables/:id/export-csv")
  exportCsv(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.exportCsv(req.securityContext!, id);
  }

  @Post("tables/:id/import-csv")
  importCsv(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.importCsv(req.securityContext!, id, raw);
  }

  // --- General AI Skills (`1x`) ---------------------------------------------

  @Post("ai/generate-table")
  generateTable(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.generateTable(req.securityContext!, raw);
  }

  @Post("ai/query")
  aiQuery(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.query(req.securityContext!, raw);
  }

  @Post("ai/cleanse/:tableId")
  aiCleanse(@Param("tableId") tableId: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.aiService.cleanse(req.securityContext!, tableId);
  }

  // --- Shadow → active upgrade ---------------------------------------------

  @Post("activate")
  activate(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.activate(req.securityContext!);
  }

  /** Accepts a raw payload (`{...values}`) or a `{ data: {...} }` wrapper. */
  private readRecordBody(raw: unknown): Record<string, unknown> {
    if (!raw || typeof raw !== "object") return {};
    const body = raw as Record<string, unknown>;
    if (body.data && typeof body.data === "object" && !Array.isArray(body.data)) {
      return body.data as Record<string, unknown>;
    }
    return body;
  }
}

