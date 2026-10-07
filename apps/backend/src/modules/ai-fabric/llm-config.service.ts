import { ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { aiTenantSettings, tenantMemberships, tenants, type DbTransaction } from "@noroset/db";
import type { LlmEndpointConfig } from "./llm-gateway.service";

/**
 * Global (system-tenant) LLM configuration — Vertical Slices 9 & 10.
 *
 * All platform-wide LLM state lives on ONE reserved tenant (slug `sys_noroset`),
 * which acts as the global storage layer. This honors the frozen 27-table schema:
 *
 *   - Multi-provider definitions (`providers[]`, each with `baseURL`, `models[]`,
 *     `creditMultiplier`, `minCreditRequired`, enabled/priority) live in
 *     `tenants.branding_tokens.llmRouter` (JSONB, no plaintext secrets).
 *   - Master API keys are NEVER stored in JSONB: each provider's key is
 *     `pgp_sym_encrypt`-ed into that provider's `norolink_secrets` row… except we
 *     cannot add tables — so the Master key is encrypted into `sys_noroset`'s
 *     `ai_tenant_settings.encrypted_byok_key` (BYTEA) and the *per-provider* keys
 *     are sealed inside the single encrypted BYTEA blob as a JSON map.
 *
 * Resolution: tenant BYOK (none in this slice) → system router provider
 * (by priority, skipping disabled/unresolvable) → platform env fallback → none.
 */

/** One provider entry in `sys_noroset.branding_tokens.llmRouter.providers[]`. */
export interface LlmProviderConfig {
  id: string;
  label: string;
  baseURL: string;
  /** Ordered model list; the first entry is the default. */
  models: string[];
  /**
   * `1x` = base NoroAI. Specialized/multi-step routing carries 2x–5x (ARCH §1.3).
   */
  creditMultiplier: number;
  /** Minimum tenant wallet balance required before this provider may run. */
  minCreditRequired: number;
  enabled: boolean;
  /** Lower wins when several providers are enabled. */
  priority: number;
}

/** The `sys_noroset.branding_tokens.llmRouter` JSONB shape (secret-free). */
export interface LlmRouterConfig {
  providers: LlmProviderConfig[];
  /** Provider id used when all others fail / are disabled (optional). */
  fallbackProviderId: string | null;
}

/** Public, non-secret projection safe to return to the SuperAdmin UI. */
export interface LlmProviderView extends LlmProviderConfig {
  hasApiKey: boolean;
  apiKeyPreview: string | null;
}

export interface LlmRouterView {
  systemTenantSlug: string;
  systemTenantId: string | null;
  providers: LlmProviderView[];
  fallbackProviderId: string | null;
  platformFallbackAvailable: boolean;
}

export interface LlmProviderInput {
  id: string;
  label: string;
  baseURL: string;
  models: string[];
  creditMultiplier: number;
  minCreditRequired: number;
  enabled: boolean;
  priority: number;
  /** Write-only master key. Omit to keep, `null` to clear. */
  apiKey?: string | null;
}

export interface LlmRouterInput {
  providers: LlmProviderInput[];
  fallbackProviderId: string | null;
}

/** Reserved slug of the system tenant that owns all global platform state. */
export const SYSTEM_TENANT_SLUG = "sys_noroset";

const ROUTER_KEY = "llmRouter";

/** Secret used for `pgp_sym_encrypt`. Falls back to the auth token secret. */
function encryptionSecret(): string {
  const secret = process.env.LLM_KEY_ENCRYPTION_SECRET ?? process.env.AUTH_TOKEN_SECRET;
  if (!secret) throw new Error("LLM_KEY_ENCRYPTION_SECRET or AUTH_TOKEN_SECRET is required");
  return secret;
}

@Injectable()
export class LlmConfigService {
  private readonly logger = new Logger("LlmConfig");

  /** Resolves the reserved system tenant id (`slug = sys_noroset`). */
  async systemTenant(tx: DbTransaction): Promise<{ id: string; slug: string } | null> {
    const [row] = await tx
      .select({ id: tenants.id, slug: tenants.slug })
      .from(tenants)
      .where(eq(tenants.slug, SYSTEM_TENANT_SLUG))
      .limit(1);
    return row ?? null;
  }

  /** Platform-wide environment fallback (used only when the router yields none). */
  platformConfig(): LlmEndpointConfig | null {
    const baseURL = process.env.GLOBAL_LLM_BASE_URL;
    const apiKey = process.env.GLOBAL_LLM_API_KEY;
    const model = process.env.GLOBAL_LLM_MODEL ?? "deepseek-chat";
    if (!baseURL || !apiKey) return null;
    return { baseURL, model, apiKey };
  }

  /**
   * Reads the system tenant's router config (secret-free) plus per-provider key
   * presence, for the SuperAdmin UI.
   */
  async view(tx: DbTransaction): Promise<LlmRouterView> {
    const system = await this.systemTenant(tx);
    const platform = this.platformConfig();

    if (!system) {
      return {
        systemTenantSlug: SYSTEM_TENANT_SLUG,
        systemTenantId: null,
        providers: [],
        fallbackProviderId: null,
        platformFallbackAvailable: Boolean(platform),
      };
    }

    const [tenant] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, system.id))
      .limit(1);

    const router = this.readRouter(tenant?.brandingTokens);
    const keys = await this.readKeyMap(tx, system.id);

    return {
      systemTenantSlug: system.slug,
      systemTenantId: system.id,
      providers: router.providers.map((provider) => {
        const key = keys[provider.id] ?? null;
        return {
          ...provider,
          hasApiKey: Boolean(key),
          apiKeyPreview: key ? this.maskKey(key) : null,
        };
      }),
      fallbackProviderId: router.fallbackProviderId,
      platformFallbackAvailable: Boolean(platform),
    };
  }

  /**
   * Resolves a usable endpoint for a tenant AI run.
   *
   * Order: system-tenant router (enabled providers by ascending `priority`,
   * then the explicit fallback) → platform env → `null`.
   */
  async resolve(tx: DbTransaction): Promise<LlmEndpointConfig | null> {
    const system = await this.systemTenant(tx);
    if (system) {
      const [tenant] = await tx
        .select({ brandingTokens: tenants.brandingTokens })
        .from(tenants)
        .where(eq(tenants.id, system.id))
        .limit(1);

      const router = this.readRouter(tenant?.brandingTokens);
      const keys = await this.readKeyMap(tx, system.id);

      const ordered = [...router.providers].sort((a, b) => a.priority - b.priority);
      for (const provider of ordered) {
        if (!provider.enabled) continue;
        const apiKey = keys[provider.id];
        const model = provider.models[0];
        if (apiKey && provider.baseURL && model) {
          return { baseURL: provider.baseURL, model, apiKey };
        }
      }

      if (router.fallbackProviderId) {
        const fallback = router.providers.find((p) => p.id === router.fallbackProviderId);
        const apiKey = fallback ? keys[fallback.id] : undefined;
        const model = fallback?.models[0];
        if (fallback && apiKey && fallback.baseURL && model) {
          return { baseURL: fallback.baseURL, model, apiKey };
        }
      }
    }

    return this.platformConfig();
  }

  /**
   * Persists the router config into `sys_noroset.branding_tokens.llmRouter` and
   * (re)encrypts the provider key map into `sys_noroset`'s
   * `ai_tenant_settings.encrypted_byok_key`. Caller MUST be inside a tenant
   * transaction bound to the system tenant.
   */
  async saveRouter(
    ctx: { tenantId: string },
    tx: DbTransaction,
    input: LlmRouterInput,
  ): Promise<LlmRouterView> {
    const [tenant] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId))
      .limit(1);
    if (!tenant) throw new NotFoundException("مستأجر سیستمی یافت نشد.");

    const providers: LlmProviderConfig[] = input.providers.map((p) => ({
      id: p.id,
      label: p.label,
      baseURL: p.baseURL,
      models: p.models,
      creditMultiplier: p.creditMultiplier,
      minCreditRequired: p.minCreditRequired,
      enabled: p.enabled,
      priority: p.priority,
    }));

    const brandingTokens = {
      ...(tenant.brandingTokens ?? {}),
      [ROUTER_KEY]: {
        providers,
        fallbackProviderId: input.fallbackProviderId,
      } satisfies LlmRouterConfig,
    };

    await tx.update(tenants).set({ brandingTokens }).where(eq(tenants.id, ctx.tenantId));

    // Merge key updates into the encrypted map (omitted key = keep existing).
    const existingKeys = await this.readKeyMap(tx, ctx.tenantId);
    const nextKeys: Record<string, string> = { ...existingKeys };
    for (const provider of input.providers) {
      if (provider.apiKey === undefined) continue;
      if (provider.apiKey === null || provider.apiKey === "") delete nextKeys[provider.id];
      else nextKeys[provider.id] = provider.apiKey;
    }
    const liveIds = new Set(providers.map((p) => p.id));
    for (const id of Object.keys(nextKeys)) if (!liveIds.has(id)) delete nextKeys[id];

    await this.writeKeyMap(tx, ctx.tenantId, nextKeys);

    return this.view(tx);
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private readRouter(brandingTokens: unknown): LlmRouterConfig {
    const tokens = (brandingTokens ?? {}) as Record<string, unknown>;
    const raw = (tokens[ROUTER_KEY] ?? {}) as Record<string, unknown>;
    const providers = Array.isArray(raw.providers) ? raw.providers : [];
    return {
      providers: providers
        .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
        .map((p, index) => ({
          id: typeof p.id === "string" && p.id ? p.id : `provider_${index + 1}`,
          label: typeof p.label === "string" ? p.label : "",
          baseURL: typeof p.baseURL === "string" ? p.baseURL : "",
          models: Array.isArray(p.models)
            ? p.models.filter((m): m is string => typeof m === "string")
            : [],
          creditMultiplier: typeof p.creditMultiplier === "number" ? p.creditMultiplier : 1,
          minCreditRequired: typeof p.minCreditRequired === "number" ? p.minCreditRequired : 0,
          enabled: p.enabled !== false,
          priority: typeof p.priority === "number" ? p.priority : index + 1,
        })),
      fallbackProviderId:
        typeof raw.fallbackProviderId === "string" ? raw.fallbackProviderId : null,
    };
  }

  /** Decrypts the provider key map (never logged). */
  private async readKeyMap(tx: DbTransaction, tenantId: string): Promise<Record<string, string>> {
    try {
      const result = await tx.execute(sql`
        SELECT pgp_sym_decrypt(${aiTenantSettings.encryptedByokKey}, ${encryptionSecret()}) AS decrypted
        FROM ${aiTenantSettings}
        WHERE ${aiTenantSettings.tenantId} = ${tenantId}
        LIMIT 1
      `);
      const rows = (result as unknown as { rows?: Array<{ decrypted: string | null }> }).rows ?? [];
      const value = rows[0]?.decrypted ?? null;
      if (!value) return {};
      const parsed = JSON.parse(value) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [key, entry] of Object.entries(parsed)) {
        if (typeof entry === "string" && entry.length > 0) out[key] = entry;
      }
      return out;
    } catch (error) {
      this.logger.warn(`router key decrypt failed: ${error instanceof Error ? error.message : "unknown"}`);
      return {};
    }
  }

  private async writeKeyMap(
    tx: DbTransaction,
    tenantId: string,
    keys: Record<string, string>,
  ): Promise<void> {
    if (Object.keys(keys).length === 0) {
      await tx
        .update(aiTenantSettings)
        .set({ encryptedByokKey: null, updatedAt: new Date() })
        .where(eq(aiTenantSettings.tenantId, tenantId));
      return;
    }

    const payload = JSON.stringify(keys);
    await tx
      .update(aiTenantSettings)
      .set({
        encryptedByokKey: sql`pgp_sym_encrypt(${payload}, ${encryptionSecret()})`,
        updatedAt: new Date(),
      })
      .where(eq(aiTenantSettings.tenantId, tenantId));
  }

  /** `sk-a…1234` — enough for a human to recognize, never the full key. */
  private maskKey(key: string): string {
    if (key.length <= 8) return "••••";
    return `${key.slice(0, 4)}…${key.slice(-4)}`;
  }

  /** RBAC guard: only a platform `SUPER_ADMIN` membership may touch the router. */
  async assertSuperAdmin(tx: DbTransaction, membershipId: string): Promise<void> {
    const [member] = await tx
      .select({ roleName: tenantMemberships.roleName, status: tenantMemberships.status })
      .from(tenantMemberships)
      .where(and(eq(tenantMemberships.id, membershipId), eq(tenantMemberships.memberType, "HUMAN")))
      .limit(1);

    if (!member || member.status !== "ACTIVE") {
      throw new NotFoundException("عضویت فعال یافت نشد.");
    }
    if (member.roleName !== "SUPER_ADMIN") {
      throw new ForbiddenException("دسترسی به استودیوی پلتفرم فقط برای مدیران ارشد پلتفرم مجاز است.");
    }
  }
}
