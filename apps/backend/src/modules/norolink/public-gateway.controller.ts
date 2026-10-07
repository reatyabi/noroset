import { Body, Controller, Get, Headers, Param, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { NoroLinkService } from "./norolink.service";

/**
 * Public Form Gateway — Vertical Slice 11 (Pillar 2).
 *
 * These routes intentionally do NOT use `SessionGuard`: external,
 * unauthenticated users submit orders/registrations, and third-party systems
 * push inbound webhooks. The tenant is resolved from the derived form slug or
 * the tenant slug, and every DB write still runs inside
 * `withTenantTransaction` so PostgreSQL RLS stays active.
 *
 * NOTE: The NestJS global prefix is `/api`, so these controllers are reachable
 * at `/api/public/forms/...` and `/api/public/hooks/...` — exactly the URLs the
 * Next.js `rewrites()` proxy forwards.
 */
@Controller("public/forms")
export class PublicFormGatewayController {
  constructor(private readonly service: NoroLinkService) {}

  /** Renders the form definition for the public `/f/[slug]` route. */
  @Get(":formSlug")
  getForm(@Param("formSlug") formSlug: string) {
    return this.service.getPublicForm(formSlug);
  }

  /** Zero-auth submission: validates, stores, and fires `form.submitted`. */
  @Post(":formSlug")
  submit(@Param("formSlug") formSlug: string, @Body() raw: unknown) {
    return this.service.submitPublicFormBySlug(formSlug, raw);
  }
}

/**
 * Inbound webhook gateway — `<tenantSlug>` scopes the RLS transaction and
 * `<hookKey>` resolves the hook definition from `branding_tokens.norolink`.
 */
@Controller("public/hooks")
export class PublicWebhookGatewayController {
  constructor(private readonly service: NoroLinkService) {}

  @Post(":tenantSlug/:hookKey")
  receive(
    @Param("tenantSlug") tenantSlug: string,
    @Param("hookKey") hookKey: string,
    @Body() raw: unknown,
    @Req() req: Request,
    @Headers() headers: Record<string, string>,
  ) {
    return this.service.receiveWebhook(
      tenantSlug,
      hookKey,
      req.method ?? "POST",
      headers,
      raw,
    );
  }
}

/**
 * `/api/f/:slug` — canonical public form gateway (Enterprise slice).
 *
 * Resolves a published form by its derived slug WITHOUT exposing tenant IDs
 * (the slug is a deterministic FNV-1a hash of the immutable schema UUID). This
 * is the literal `GET /api/f/:slug` address from the task spec; it intentionally
 * bypasses `SessionGuard` for zero-auth external submission.
 */
@Controller("f")
export class PublicFormSlugController {
  constructor(private readonly service: NoroLinkService) {}

  @Get(":slug")
  getForm(@Param("slug") slug: string) {
    return this.service.getPublicForm(slug);
  }

  @Post(":slug")
  submit(@Param("slug") slug: string, @Body() raw: unknown) {
    return this.service.submitPublicFormBySlug(slug, raw);
  }
}
