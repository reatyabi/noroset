/**
 * NoroLink external-integration contracts — Vertical Slice 11 (Pillar 2).
 *
 * Every non-secret integration definition rides inside the EXISTING
 * `tenants.branding_tokens.norolink` JSONB (no new table / column):
 *
 *   branding_tokens.norolink.endpoints[]  -> outbound REST / accounting targets
 *   branding_tokens.norolink.webhooks[]   -> inbound public hook definitions
 *
 * SECRET VALUES NEVER LIVE HERE. An endpoint only stores the *names* of the
 * secrets it needs (`secretRefs`), which are resolved through the encrypted
 * unified vault (`ai_tenant_settings.encrypted_byok_key`).
 *
 * All parsers are tolerant: unknown/legacy shapes degrade to safe defaults so
 * pre-slice `branding_tokens` payloads keep working with zero migration.
 */

export type NoroLinkProtocol = "REST_API" | "WEBHOOK" | "MCP_SERVER" | "IRAN_ACCOUNTING";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export const NOROLINK_PROTOCOLS: NoroLinkProtocol[] = [
  "REST_API",
  "WEBHOOK",
  "MCP_SERVER",
  "IRAN_ACCOUNTING",
];

export const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** One outbound target in `branding_tokens.norolink.endpoints[]`. */
export interface NoroLinkEndpointConfig {
  id: string;
  name: string;
  protocolType: NoroLinkProtocol;
  baseUrl: string;
  method: HttpMethod;
  /** Outbound header NAMES only (values come from the vault via `secretRefs`). */
  headerNames: string[];
  /** Names of vault secrets to inject as headers, e.g. `SMS_TOKEN`. */
  secretRefs: string[];
  /** Header name each `secretRefs[i]` is sent as. */
  secretHeaders: string[];
  timeoutMs: number;
  enabled: boolean;
}

/** One inbound public hook in `branding_tokens.norolink.webhooks[]`. */
export interface NoroLinkWebhookConfig {
  /** Opaque URL segment: `POST /api/public/hooks/:tenantSlug/:hookKey`. */
  hookKey: string;
  label: string;
  /** Logical UUID → `noroform_schemas.id` the payload is validated against. */
  targetFormId: string;
  /** Allowed HTTP methods (defaults to `["POST"]`). */
  methods: HttpMethod[];
  /** Vault secret NAME used to verify an HMAC signature header. */
  hmacSecretRef: string | null;
  /** Header carrying the HMAC signature when `hmacSecretRef` is set. */
  signatureHeader: string;
  enabled: boolean;
}

/** The whole `branding_tokens.norolink` object. */
export interface NoroLinkConfig {
  bio?: string;
  links?: Array<{ id: string; label: string; href: string; group?: string; featured?: boolean }>;
  endpoints: NoroLinkEndpointConfig[];
  webhooks: NoroLinkWebhookConfig[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toProtocol(value: unknown): NoroLinkProtocol {
  return NOROLINK_PROTOCOLS.includes(value as NoroLinkProtocol)
    ? (value as NoroLinkProtocol)
    : "REST_API";
}

function parseEndpoint(raw: unknown, index: number): NoroLinkEndpointConfig | null {
  if (!isRecord(raw)) return null;
  const id = toText(raw.id);
  if (!id) return null;
  return {
    id,
    name: toText(raw.name) || `اتصال ${index + 1}`,
    protocolType: toProtocol(raw.protocolType),
    baseUrl: toText(raw.baseUrl),
    method: toMethod(raw.method),
    headerNames: toStringList(raw.headerNames),
    secretRefs: toStringList(raw.secretRefs),
    secretHeaders: toStringList(raw.secretHeaders),
    timeoutMs: toTimeout(raw.timeoutMs),
    enabled: raw.enabled !== false,
  };
}

function parseWebhook(raw: unknown, index: number): NoroLinkWebhookConfig | null {
  if (!isRecord(raw)) return null;
  const hookKey = toText(raw.hookKey) || toText(raw.id);
  const targetFormId = toText(raw.targetFormId);
  if (!hookKey || !targetFormId) return null;
  const methods = toStringList(raw.methods)
    .map((method) => toMethod(method))
    .filter((method, i, all) => all.indexOf(method) === i);
  return {
    hookKey,
    label: toText(raw.label) || `وبهوک ${index + 1}`,
    targetFormId,
    methods: methods.length > 0 ? methods : ["POST"],
    hmacSecretRef: toText(raw.hmacSecretRef) || null,
    signatureHeader: toText(raw.signatureHeader) || "x-noroset-signature",
    enabled: raw.enabled !== false,
  };
}

/** Parses the whole `branding_tokens.norolink` object. */
export function parseNoroLinkConfig(raw: unknown): NoroLinkConfig {
  const source = isRecord(raw) ? raw : {};
  const endpoints = Array.isArray(source.endpoints)
    ? source.endpoints
        .map((entry, index) => parseEndpoint(entry, index))
        .filter((entry): entry is NoroLinkEndpointConfig => entry !== null)
    : [];
  const webhooks = Array.isArray(source.webhooks)
    ? source.webhooks
        .map((entry, index) => parseWebhook(entry, index))
        .filter((entry): entry is NoroLinkWebhookConfig => entry !== null)
    : [];

  return {
    ...(toText(source.bio) ? { bio: toText(source.bio) } : {}),
    ...(Array.isArray(source.links) ? { links: source.links as NoroLinkConfig["links"] } : {}),
    endpoints,
    webhooks,
  };
}

/** Serializes a config back into a JSONB-safe object (secrets excluded). */
export function writeNoroLinkConfig(config: NoroLinkConfig): Record<string, unknown> {
  return {
    ...(config.bio !== undefined ? { bio: config.bio } : {}),
    ...(config.links !== undefined ? { links: config.links } : {}),
    endpoints: config.endpoints,
    webhooks: config.webhooks,
  };
}

export function findEndpoint(
  config: NoroLinkConfig,
  endpointId: string,
): NoroLinkEndpointConfig | null {
  return config.endpoints.find((endpoint) => endpoint.id === endpointId) ?? null;
}

export function findWebhook(config: NoroLinkConfig, hookKey: string): NoroLinkWebhookConfig | null {
  return config.webhooks.find((webhook) => webhook.hookKey === hookKey) ?? null;
}


function toMethod(value: unknown, fallback: HttpMethod = "POST"): HttpMethod {
  const upper = toText(value).toUpperCase();
  return HTTP_METHODS.includes(upper as HttpMethod) ? (upper as HttpMethod) : fallback;
}

function toStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
}

function toTimeout(value: unknown): number {
  const ms = typeof value === "number" ? value : Number(value);
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 60_000) : 10_000;
}
