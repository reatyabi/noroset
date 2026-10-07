import { deleteJson, getJson, patchJson, postJson, putJson } from "@/lib/auth-client";

/**
 * "NoroSet OS" SuperAdmin Studio API (Vertical Slice 10).
 *
 * Every endpoint is SUPER_ADMIN-gated server-side; this client only shapes the
 * calls. Provider API keys are write-only — the server returns masked previews.
 */

export type OverviewPayload = {
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    platform: string;
    release: string;
    hostname: string;
    pid: number;
    env: string;
  };
  hardware: {
    cpuModel: string;
    cpuCount: number;
    loadAvg: number[];
    totalMemoryBytes: number;
    freeMemoryBytes: number;
    usedMemoryBytes: number;
    memoryUsageRatio: number;
    processRssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
  };
  platform: {
    totalTenants: number;
    activeTenants: number;
    suspendedTenants: number;
    totalUsers: number;
    totalMemberships: number;
    aiAgents: number;
    totalSubmissions: number;
    totalRecords: number;
    pendingTasks: number;
    strategicGoals: number;
    totalCreditBalance: number;
    systemTenantSlug: string;
  };
};

export type TenantAdminView = {
  id: string;
  name: string;
  slug: string;
  status: string;
  parentTenantId: string | null;
  activeModules: string[];
  shadowModules: string[];
  balance: number;
  starterCredits: number;
  members: number;
  createdAt: string;
  isSystem: boolean;
};

export type TenantTopUpEntry = {
  id: string;
  tenantId?: string;
  amount: number;
  note: string;
  at: string;
  byMembershipId: string | null;
};

export type GlobalUserView = {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  memberships: number;
  createdAt: string;
};

export type PlatformPlanView = {
  key: string;
  title: string;
  priceMonthlyToman: number;
  includedModules: string[];
  creditGrant: number;
  byokAllowed: boolean;
  enabled: boolean;
};

export type PlatformFlagsView = {
  signupEnabled: boolean;
  marketplaceEnabled: boolean;
  maintenanceMode: boolean;
  aiRouterEnabled: boolean;
  defaultCreditGrant: number;
};

export type AnnouncementView = {
  id: string;
  title: string;
  body: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  active: boolean;
  createdAt: string;
};

export type GlobalAgentStatus = "ACTIVE" | "PAUSED";

// ---------------------------------------------------------------------------
// Marketplace & 1-Click Templates (Vertical Slice 13)
// ---------------------------------------------------------------------------

export type MarketplaceTemplateStatus = "ACTIVE" | "DRAFT";

export type MarketplaceTemplateTable = {
  key: string;
  name: string;
  columnsSchema: unknown[];
  viewsConfig: unknown[];
  isShadow?: boolean;
  visibilityScope?: string;
};

export type MarketplaceTemplateForm = {
  key: string;
  title: string;
  fieldsSchema: unknown[];
  validationRules?: Record<string, unknown>;
  multimodalConfig?: Record<string, unknown>;
  linkedTableKey?: string;
};

export type MarketplaceTemplateFlow = {
  key: string;
  title: string;
  nodesConfig: unknown[];
  slaConfig?: Record<string, unknown>;
  linkedTableKey?: string;
  stageFormKeys?: string[];
};

export type MarketplaceTemplatePayload = {
  dataTables: MarketplaceTemplateTable[];
  forms: MarketplaceTemplateForm[];
  flows: MarketplaceTemplateFlow[];
};

export type MarketplaceTemplateView = {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  status: MarketplaceTemplateStatus;
  payload: MarketplaceTemplatePayload;
  createdAt: string;
  updatedAt: string;
};

export type MarketplaceTemplateInput = Omit<MarketplaceTemplateView, "id" | "createdAt" | "updatedAt">;

export type GlobalAgentView = {
  id: string;
  name: string;
  roleTitle: string;
  systemPrompt: string;
  defaultModel: string;
  avatarUrl: string;
  status: GlobalAgentStatus;
  createdAt: string;
  updatedAt: string;
};

export type GlobalAgentInput = Omit<GlobalAgentView, "id" | "createdAt" | "updatedAt">;

export type LlmProviderView = {
  id: string;
  label: string;
  baseURL: string;
  models: string[];
  creditMultiplier: number;
  minCreditRequired: number;
  enabled: boolean;
  priority: number;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
};

export type LlmRouterView = {
  systemTenantSlug: string;
  systemTenantId: string | null;
  providers: LlmProviderView[];
  fallbackProviderId: string | null;
  platformFallbackAvailable: boolean;
};

export type LlmRouterInput = {
  providers: Array<{
    id: string;
    label: string;
    baseURL: string;
    models: string[];
    creditMultiplier: number;
    minCreditRequired: number;
    enabled: boolean;
    priority: number;
    apiKey?: string | null;
  }>;
  fallbackProviderId: string | null;
};

export type LlmRouterTestResult = {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  reason?: string;
  message?: string;
  usage?: { promptTokens: number; completionTokens: number };
};

export type ImpersonationResult = {
  tenantId: string;
  tenantSlug: string;
  membershipId: string;
  displayName: string;
  accessToken: string;
  user: {
    userId: string;
    email: string;
    fullName: string;
    tenantId: string;
    tenantSlug: string;
    membershipId: string;
    roleName: string;
    permissions: Record<string, unknown>;
    activeModules: string[];
    shadowModules: string[];
  };
};

export function getPlatformOverview() {
  return getJson<OverviewPayload>("/platform/overview");
}

export function listPlatformTenants() {
  return getJson<TenantAdminView[]>("/platform/tenants");
}

export function getBillingLedger() {
  return getJson<TenantTopUpEntry[]>("/platform/billing/ledger");
}

export function topUpTenant(id: string, amount: number, note: string) {
  return postJson<{ tenantId: string; balance: number; entry: TenantTopUpEntry }>(
    `/platform/tenants/${id}/top-up`,
    { amount, note },
  );
}

export function setTenantStatus(id: string, status: "ACTIVE" | "SUSPENDED" | "TRIAL") {
  return patchJson<{ tenantId: string; status: string }>(`/platform/tenants/${id}/status`, { status });
}

/** Mints a tenant-bound session token for the SuperAdmin (login-as-tenant). */
export function impersonateTenant(id: string) {
  return postJson<ImpersonationResult>(`/platform/tenants/${id}/impersonate`, {});
}

export function listGlobalUsers() {
  return getJson<GlobalUserView[]>("/platform/users");
}

export function setUserActive(id: string, isActive: boolean) {
  return patchJson<{ userId: string; isActive: boolean }>(`/platform/users/${id}/active`, { isActive });
}

export function getPlansAndFlags() {
  return getJson<{ plans: PlatformPlanView[]; flags: PlatformFlagsView }>("/platform/plans");
}

export function savePlansAndFlags(plans: PlatformPlanView[], flags: PlatformFlagsView) {
  return putJson<{ plans: PlatformPlanView[]; flags: PlatformFlagsView }>("/platform/plans", { plans, flags });
}

export function getLlmRouter() {
  return getJson<LlmRouterView>("/platform/llm-router");
}

export function saveLlmRouter(input: LlmRouterInput) {
  return putJson<LlmRouterView>("/platform/llm-router", input);
}

export function testLlmRouter() {
  return postJson<LlmRouterTestResult>("/platform/llm-router/test", {});
}

export function listAnnouncements() {
  return getJson<AnnouncementView[]>("/platform/announcements");
}

export function saveAnnouncements(announcements: AnnouncementView[]) {
  return putJson<AnnouncementView[]>("/platform/announcements", { announcements });
}

export function getGlobalAgentModelOptions() {
  return getJson<{ models: string[]; defaultModel: string | null }>("/platform/agents/model-options");
}

export function listGlobalAgents() {
  return getJson<GlobalAgentView[]>("/platform/agents");
}

export function createGlobalAgent(input: GlobalAgentInput) {
  return postJson<GlobalAgentView>("/platform/agents", input);
}

export function updateGlobalAgent(id: string, input: GlobalAgentInput) {
  return putJson<GlobalAgentView>(`/platform/agents/${id}`, input);
}

export function deleteGlobalAgent(id: string) {
  return deleteJson<{ id: string }>(`/platform/agents/${id}`);
}

// ---------------------------------------------------------------------------
// Marketplace & 1-Click Templates (Vertical Slice 13)
// ---------------------------------------------------------------------------

export function listMarketplaceTemplates() {
  return getJson<MarketplaceTemplateView[]>("/platform/templates");
}

export function createMarketplaceTemplate(input: MarketplaceTemplateInput) {
  return postJson<MarketplaceTemplateView>("/platform/templates", input);
}

export function updateMarketplaceTemplate(id: string, input: MarketplaceTemplateInput) {
  return putJson<MarketplaceTemplateView>(`/platform/templates/${id}`, input);
}

export function deleteMarketplaceTemplate(id: string) {
  return deleteJson<{ id: string }>(`/platform/templates/${id}`);
}

export const platformStatusLabels: Record<string, string> = {
  ACTIVE: "فعال",
  SUSPENDED: "معلق",
  TRIAL: "آزمایشی",
};

export const announcementSeverityLabels: Record<AnnouncementView["severity"], string> = {
  INFO: "اطلاع‌رسانی",
  WARNING: "هشدار",
  CRITICAL: "بحرانی",
};

export const globalAgentStatusLabels: Record<GlobalAgentStatus, string> = {
  ACTIVE: "فعال",
  PAUSED: "غیرفعال",
};

export const marketplaceTemplateStatusLabels: Record<MarketplaceTemplateStatus, string> = {
  ACTIVE: "فعال",
  DRAFT: "پیش‌نویس",
};

/** Fallback avatar used when a persona has no/invalid image (prevents CLS). */
export const GLOBAL_AGENT_FALLBACK_AVATAR = "/assets/agents/fallback.svg";

