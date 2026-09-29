import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { CreditService } from "./credit.service";

@Controller("ai")
@UseGuards(SessionGuard)
export class CreditController {
  constructor(private readonly service: CreditService) {}

  @Get("credits/wallet")
  wallet(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getWallet(req.securityContext!);
  }

  @Get("credits/members")
  members(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getMembers(req.securityContext!);
  }

  @Post("advisor/chat")
  chat(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) throw new BadRequestException("متن پیام لازم است.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.advisorChat(req.securityContext!, message);
  }
}
