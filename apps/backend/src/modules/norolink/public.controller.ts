import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { NoroLinkService } from "./norolink.service";

/**
 * Surface 3 (DS §3.3): zero-auth public n8l endpoints. These intentionally do
 * NOT use `SessionGuard` — they resolve the tenant by `slug` from the global
 * `tenants` table and read tenant-scoped tables inside `withTenantTransaction`
 * (RLS active via `app.current_tenant`).
 */
@Controller("public/n8l")
export class PublicN8lController {
  constructor(private readonly service: NoroLinkService) {}

  @Get(":tenantSlug")
  getLinkBox(@Param("tenantSlug") tenantSlug: string) {
    return this.service.getPublicN8l(tenantSlug);
  }

  @Post(":tenantSlug/forms/:schemaId/submit")
  submitForm(
    @Param("tenantSlug") tenantSlug: string,
    @Param("schemaId") schemaId: string,
    @Body() raw: unknown,
  ) {
    return this.service.submitPublicForm(tenantSlug, schemaId, raw);
  }
}
