import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroDataService } from "./norodata.service";

@Controller("norodata")
@UseGuards(SessionGuard)
export class NoroDataController {
  constructor(private readonly service: NoroDataService) {}

  @Get("tables")
  listTables(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTables(req.securityContext!);
  }

  @Get("tables/:id/records")
  listRecords(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listRecords(req.securityContext!, id);
  }

  @Post("tables/:id/records")
  createRecord(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createRecord(req.securityContext!, id, data);
  }

  @Patch("records/:id")
  updateRecord(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateRecord(req.securityContext!, id, data);
  }

  @Delete("records/:id")
  deleteRecord(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteRecord(req.securityContext!, id);
  }

  @Post("activate")
  activate(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.activate(req.securityContext!);
  }
}
