import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFileService } from "./norofile.service";

@Controller("norofile")
@UseGuards(SessionGuard)
export class NoroFileController {
  constructor(private readonly service: NoroFileService) {}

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

  @Get("documents")
  listDocuments(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listDocuments(req.securityContext!);
  }

  @Post("documents")
  createDocument(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createDocument(req.securityContext!, raw);
  }

  /** Tenant BYOK S3 configuration (Slice 14) — stores non-secret + secret. */
  @Post("s3-config")
  configureS3(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.configureS3(req.securityContext!, raw);
  }
}
