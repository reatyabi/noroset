import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, SessionGuard } from "../core/auth/session.guard";
import { PlatformStudioService } from "./platform-studio.service";
import type {
  AnnouncementView,
  GlobalAgentView,
  MarketplaceTemplateInput,
  MarketplaceTemplatePayload,
  MarketplaceTemplateStatus,
  PlatformFlagsView,
  PlatformPlanView,
} from "./platform-types";
import type { LlmProviderInput, LlmRouterInput } from "../ai-fabric/llm-config.service";

const BASE_URL_RE = /^https?:\/\/[^\s]+$/i;
const MODEL_RE = /^[A-Za-z0-9._:/-]{1,120}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asObject(raw: unknown): Record<string, unknown> {
  return (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
}

/** Validates one provider entry for the LLM router. */
function parseProvider(raw: unknown, index: number): LlmProviderInput {
  const body = asObject(raw);
  const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : `provider_${index + 1}`;
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 120) : id;
  const baseURL = typeof body.baseURL === "string" ? body.baseURL.trim().replace(/\/+$/, "") : "";
  if (!baseURL || !BASE_URL_RE.test(baseURL)) {
    throw new BadRequestException(`نشانی سرویس ارائه‌دهنده «${label}» معتبر نیست.`);
  }
  const models = Array.isArray(body.models)
    ? body.models.filter((m): m is string => typeof m === "string" && MODEL_RE.test(m.trim()))
    : [];
  if (models.length === 0) {
    throw new BadRequestException(`ارائه‌دهنده «${label}» باید حداقل یک نام مدل معتبر داشته باشد.`);
  }
  const multiplierRaw = Number(body.creditMultiplier ?? 1);
  const minRaw = Number(body.minCreditRequired ?? 0);
  const priorityRaw = Number(body.priority ?? index + 1);
  const apiKey =
    body.apiKey === null
      ? null
      : typeof body.apiKey === "string" && body.apiKey.trim()
        ? body.apiKey.trim().slice(0, 400)
        : undefined;

  return {
    id,
    label,
    baseURL,
    models,
    creditMultiplier: Number.isFinite(multiplierRaw) ? Math.min(5, Math.max(1, multiplierRaw)) : 1,
    minCreditRequired: Number.isFinite(minRaw) ? Math.max(0, Math.trunc(minRaw)) : 0,
    enabled: body.enabled !== false,
    priority: Number.isFinite(priorityRaw) ? Math.trunc(priorityRaw) : index + 1,
    ...(apiKey !== undefined ? { apiKey } : {}),
  };
}

export function parseLlmRouterBody(raw: unknown): LlmRouterInput {
  const body = asObject(raw);
  const providers = Array.isArray(body.providers) ? body.providers.map(parseProvider) : [];
  const fallbackProviderId =
    typeof body.fallbackProviderId === "string" && body.fallbackProviderId.trim()
      ? body.fallbackProviderId.trim()
      : null;
  return { providers, fallbackProviderId };
}

const AGENT_NAME_RE = /^[\s\S]{1,150}$/;
const AVATAR_RE = /^\/assets\/agents\/[\w./-]{1,180}$|^https?:\/\/[^\s]{1,300}$/i;

/** Validates one Global AI Agent persona payload (create/update). */
export function parseGlobalAgentBody(
  raw: unknown,
): Omit<GlobalAgentView, "id" | "createdAt" | "updatedAt"> {
  const body = asObject(raw);

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || !AGENT_NAME_RE.test(name)) {
    throw new BadRequestException("نام ایجنت الزامی است (حداکثر ۱۵۰ نویسه).");
  }

  const roleTitle = typeof body.roleTitle === "string" ? body.roleTitle.trim().slice(0, 150) : "";
  if (!roleTitle) throw new BadRequestException("عنوان نقش ایجنت الزامی است.");

  const systemPrompt = typeof body.systemPrompt === "string" ? body.systemPrompt.trim() : "";
  if (!systemPrompt) throw new BadRequestException("دستور سیستمی (System Prompt) ایجنت الزامی است.");
  if (systemPrompt.length > 20_000) {
    throw new BadRequestException("دستور سیستمی بسیار طولانی است (حداکثر ۲۰٬۰۰۰ نویسه).");
  }

  const defaultModel = typeof body.defaultModel === "string" ? body.defaultModel.trim() : "";
  if (!defaultModel || !MODEL_RE.test(defaultModel)) {
    throw new BadRequestException("مدل پیش‌فرض معتبر نیست یا از مسیریاب مدل انتخاب نشده است.");
  }

  const avatarUrl = typeof body.avatarUrl === "string" ? body.avatarUrl.trim() : "";
  if (!avatarUrl || !AVATAR_RE.test(avatarUrl)) {
    throw new BadRequestException("نشانی تصویر ایجنت باید مسیر «/assets/agents/…» یا یک URL معتبر باشد.");
  }

  const status = body.status === "PAUSED" ? "PAUSED" : "ACTIVE";

  return { name, roleTitle, systemPrompt, defaultModel, avatarUrl, status };
}

/**
 * Validates a Marketplace Template create/update body (Vertical Slice 13).
 *
 * The `payload` is expected to be a JSON object authored by the SuperAdmin; its
 * deep shape is validated by the service via `marketplaceTemplateInputSchema`.
 * Symbolic ids (`tpl_table_1`, `tpl_form_1`, `tpl_flow_1`) are resolved to fresh
 * UUIDs at install time by the Deployment Engine.
 */
export function parseMarketplaceTemplateBody(raw: unknown): MarketplaceTemplateInput {
  const body = asObject(raw);

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 150) : "";
  if (!title) throw new BadRequestException("عنوان الگو الزامی است (حداکثر ۱۵۰ نویسه).");

  const category = typeof body.category === "string" ? body.category.trim().slice(0, 50) : "";
  if (!category) throw new BadRequestException("دسته‌بندی الگو الزامی است.");

  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 600) : "";
  const icon = typeof body.icon === "string" && body.icon.trim() ? body.icon.trim().slice(0, 60) : "✨";

  const status: MarketplaceTemplateStatus = body.status === "ACTIVE" ? "ACTIVE" : "DRAFT";

  const rawPayload = asObject(body.payload);
  const pickArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const payload: MarketplaceTemplatePayload = {
    dataTables: pickArray(rawPayload.dataTables) as MarketplaceTemplatePayload["dataTables"],
    forms: pickArray(rawPayload.forms) as MarketplaceTemplatePayload["forms"],
    flows: pickArray(rawPayload.flows) as MarketplaceTemplatePayload["flows"],
  };

  return { title, description, category, icon, status, payload };
}

/**
 * "NoroSet OS" SuperAdmin Studio endpoints (Vertical Slice 10).
 *
 * Mounted at `/platform`, gated by `SessionGuard` plus an in-service
 * `SUPER_ADMIN` + system-tenant check. Every route resolves `sys_noroset`.
 */
@Controller("platform")
@UseGuards(SessionGuard)
export class PlatformStudioController {
  constructor(private readonly service: PlatformStudioService) {}

  /** 1) Overview & live hardware telemetry. */
  @Get("overview")
  overview(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.overview(req.securityContext!);
  }

  /** 2) Tenants & Billing. */
  @Get("tenants")
  tenants(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listTenants(req.securityContext!);
  }

  @Get("billing/ledger")
  ledger(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getBillingLedger(req.securityContext!);
  }

  @Post("tenants/:id/top-up")
  topUp(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه فضای کاری معتبر نیست.");
    const body = asObject(raw);
    const amount = Number(body.amount ?? 0);
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 10_000_000) {
      throw new BadRequestException("مبلغ شارژ باید عددی غیرصفر و حداکثر ۱۰٬۰۰۰٬۰۰۰ باشد.");
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "شارژ دستی توسط مدیر پلتفرم";
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.topUpTenant(req.securityContext!, id, Math.trunc(amount), note);
  }

  @Patch("tenants/:id/status")
  setStatus(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه فضای کاری معتبر نیست.");
    const status = asObject(raw).status;
    if (status !== "ACTIVE" && status !== "SUSPENDED" && status !== "TRIAL") {
      throw new BadRequestException("وضعیت انتخابی معتبر نیست.");
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.setTenantStatus(req.securityContext!, id, status);
  }

  /** Tenant impersonation — mints a tenant-bound session token. */
  @Post("tenants/:id/impersonate")
  impersonate(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه فضای کاری معتبر نیست.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.impersonateTenant(req.securityContext!, id);
  }

  /** 3) Users. */
  @Get("users")
  users(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listUsers(req.securityContext!);
  }

  @Patch("users/:id/active")
  setUserActive(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه کاربر معتبر نیست.");
    if (typeof asObject(raw).isActive !== "boolean") {
      throw new BadRequestException("وضعیت فعال/غیرفعال کاربر لازم است.");
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.setUserActive(req.securityContext!, id, asObject(raw).isActive as boolean);
  }

  /** 4) Plans & global feature flags. */
  @Get("plans")
  plans(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getPlans(req.securityContext!);
  }

  @Put("plans")
  savePlans(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const body = asObject(raw);
    const plans = Array.isArray(body.plans) ? (body.plans as PlatformPlanView[]) : [];
    const flags = (body.flags ?? {}) as PlatformFlagsView;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.savePlans(req.securityContext!, plans, flags);
  }

  /** 5) LLM Router (multi-provider + fallbacks). */
  @Get("llm-router")
  llmRouter(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getLlmRouter(req.securityContext!);
  }

  @Put("llm-router")
  saveLlmRouter(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.saveLlmRouter(req.securityContext!, parseLlmRouterBody(raw));
  }

  @Post("llm-router/test")
  testLlmRouter(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.testLlmRouter(req.securityContext!);
  }

  /** 6) Announcements. */
  @Get("announcements")
  announcements(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listAnnouncements(req.securityContext!);
  }

  @Put("announcements")
  saveAnnouncements(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const list = Array.isArray(asObject(raw).announcements)
      ? (asObject(raw).announcements as AnnouncementView[])
      : [];
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.saveAnnouncements(req.securityContext!, list);
  }

  /** 7) Global AI Agent Studio (Agent Personas). */

  /** Model options sourced live from the LLM Router (`defaultModel` picker). */
  @Get("agents/model-options")
  agentModelOptions(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.getGlobalAgentModelOptions(req.securityContext!);
  }

  @Get("agents")
  agents(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listGlobalAgents(req.securityContext!);
  }

  @Post("agents")
  createAgent(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createGlobalAgent(req.securityContext!, parseGlobalAgentBody(raw));
  }

  @Put("agents/:id")
  updateAgent(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه ایجنت معتبر نیست.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateGlobalAgent(req.securityContext!, id, parseGlobalAgentBody(raw));
  }

  @Delete("agents/:id")
  deleteAgent(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه ایجنت معتبر نیست.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteGlobalAgent(req.securityContext!, id);
  }

  /** 8) Marketplace & 1-Click Templates (master library on `sys_noroset`). */

  @Get("templates")
  templates(@Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.listMarketplaceTemplates(req.securityContext!);
  }

  @Post("templates")
  createTemplate(@Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.createMarketplaceTemplate(req.securityContext!, parseMarketplaceTemplateBody(raw));
  }

  @Put("templates/:id")
  updateTemplate(@Param("id") id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه الگو معتبر نیست.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.updateMarketplaceTemplate(req.securityContext!, id, parseMarketplaceTemplateBody(raw));
  }

  @Delete("templates/:id")
  deleteTemplate(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException("شناسه الگو معتبر نیست.");
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.service.deleteMarketplaceTemplate(req.securityContext!, id);
  }
}
