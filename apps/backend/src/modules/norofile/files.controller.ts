import { Body, Controller, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { NoroFileService } from "./norofile.service";

/**
 * Secure S3 pre-signed gateway (Vertical Slice 14).
 *
 * Mounted at `/files` (frontend calls `POST /api/files/presign`, which the
 * Next.js rewrite forwards here). The backend never receives file bytes —
 * clients upload/download/delete directly against the private bucket.
 */
@Controller("files")
@UseGuards(SessionGuard)
export class FilesController {
  constructor(private readonly service: NoroFileService) {}

  @Post("presign")
  presign(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.presign(req.securityContext!, raw);
  }
}
