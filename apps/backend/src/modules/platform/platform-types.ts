/**
 * Wire contracts for the "NoroSet OS" SuperAdmin Studio (Vertical Slice 10).
 *
 * Every shape is derived from the FROZEN 27-table schema; the studio stores all
 * global state inside the reserved system tenant (`sys_noroset`):
 *   - flags / plans / announcements / billing ledger → `branding_tokens` JSONB
 *   - AI wallets + manual top-ups                    → `ai_tenant_settings.credit_config`
 *   - governance bypass                              → `super_admins` (Zone 1)
 */

export interface OverviewRuntime {
  nodeVersion: string;
  uptimeSeconds: number;
  platform: string;
  release: string;
  hostname: string;
  pid: number;
  env: string;
}

export interface OverviewHardware {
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
}

export interface OverviewPlatform {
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
}

export interface OverviewPayload {
  runtime: OverviewRuntime;
  hardware: OverviewHardware;
  platform: OverviewPlatform;
}

export interface TenantAdminView {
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
}

export interface TenantTopUpEntry {
  id: string;
  amount: number;
  note: string;
  at: string;
  byMembershipId: string | null;
}

export interface GlobalUserView {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  memberships: number;
  createdAt: string;
}

export interface PlatformPlanView {
  key: string;
  title: string;
  priceMonthlyToman: number;
  includedModules: string[];
  creditGrant: number;
  byokAllowed: boolean;
  enabled: boolean;
}

export interface PlatformFlagsView {
  signupEnabled: boolean;
  marketplaceEnabled: boolean;
  maintenanceMode: boolean;
  aiRouterEnabled: boolean;
  defaultCreditGrant: number;
}

export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  active: boolean;
  createdAt: string;
}

export interface ImpersonationResult {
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
}

export interface PlatformLlmRouterInput extends Record<string, unknown> {}

/**
 * "Global AI Agent Studio" — a SuperAdmin-authored **Agent Persona**.
 *
 * These are the platform-level personas (identity + core system prompt + default
 * model) that tenants may later instantiate via the Marketplace. They are NOT
 * hireable blueprints (those live in `catalog_agent_blueprints`); they are the
 * SuperAdmin's canonical persona directory, persisted on the reserved system
 * tenant's `branding_tokens.globalAgents` JSONB array (zero new tables/columns).
 */
export interface GlobalAgentView {
  id: string;
  name: string;
  roleTitle: string;
  systemPrompt: string;
  /** Model id sourced live from the configured LLM Router providers. */
  defaultModel: string;
  /** Public avatar path (e.g. `/assets/agents/analyst.svg`) or absolute URL. */
  avatarUrl: string;
  status: GlobalAgentStatus;
  createdAt: string;
  updatedAt: string;
}

export type GlobalAgentStatus = "ACTIVE" | "PAUSED";

// ---------------------------------------------------------------------------
// "Marketplace & 1-Click Templates" — Vertical Slice 13.
//
// The master library of installable org templates lives on the reserved system
// tenant inside `tenants.branding_tokens.marketplaceTemplates` (JSONB array).
// Each template's `payload` carries symbolic ids (`tpl_table_1`, `tpl_form_1`,
// `tpl_flow_1`) that the Deployment Engine resolves to fresh UUIDs at install
// time (tables -> forms -> flows) inside a single `withTenantTransaction`.
// Zero new tables/columns.
// ---------------------------------------------------------------------------

export type MarketplaceTemplateStatus = "ACTIVE" | "DRAFT";

/** A symbolic logical id embedded in a template payload (e.g. `tpl_table_1`). */
export type TemplateSymbolicId = string;

export interface MarketplaceTemplateTable {
  key: TemplateSymbolicId;
  name: string;
  columnsSchema: unknown[];
  viewsConfig: unknown[];
  isShadow?: boolean;
  visibilityScope?: string;
}

export interface MarketplaceTemplateForm {
  key: TemplateSymbolicId;
  title: string;
  fieldsSchema: unknown[];
  validationRules?: Record<string, unknown>;
  multimodalConfig?: Record<string, unknown>;
  /** Symbolic reference -> payload.dataTables[].key */
  linkedTableKey?: TemplateSymbolicId;
}

export interface MarketplaceTemplateFlow {
  key: TemplateSymbolicId;
  title: string;
  nodesConfig: unknown[];
  slaConfig?: Record<string, unknown>;
  /** Symbolic reference -> payload.dataTables[].key */
  linkedTableKey?: TemplateSymbolicId;
  /** Symbolic references -> payload.forms[].key */
  stageFormKeys?: TemplateSymbolicId[];
}

export interface MarketplaceTemplatePayload {
  dataTables: MarketplaceTemplateTable[];
  forms: MarketplaceTemplateForm[];
  flows: MarketplaceTemplateFlow[];
}

export interface MarketplaceTemplateView {
  id: string;
  title: string;
  description: string;
  category: string;
  /** Emoji or lucide icon name (free-form, rendered by the catalog). */
  icon: string;
  status: MarketplaceTemplateStatus;
  payload: MarketplaceTemplatePayload;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceTemplateInput {
  title: string;
  description: string;
  category: string;
  icon: string;
  status: MarketplaceTemplateStatus;
  payload: MarketplaceTemplatePayload;
}
