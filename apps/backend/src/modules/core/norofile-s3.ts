/**
 * NoroFile — S3 object-storage contract (Vertical Slice 14).
 *
 * Pure logic, no DB access and no SDK imports: it lives in `modules/core`
 * (Zone 2) so the `norofile` spoke and the offline verify script share the same
 * key-building, filename-sanitization and tenant-prefix rules. ZERO new tables
 * or columns — the tenant BYOK non-secrets ride in
 * `tenants.branding_tokens.norofile` and the S3 secret rides in the unified
 * encrypted vault (`ai_tenant_settings.encrypted_byok_key`).
 */

export type NoroFileS3Action = "PUT" | "GET" | "DELETE";

/** Non-secret S3 target definition (safe to persist in `branding_tokens`). */
export interface NoroFileS3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  forcePathStyle: boolean;
}

/** Fully-resolved config, in-memory only — the secret is never returned. */
export interface ResolvedNoroFileS3Config extends NoroFileS3Config {
  secretAccessKey: string;
  source: "TENANT_BYOK" | "GLOBAL";
}

/**
 * Key inside the unified encrypted vault (`ai_tenant_settings.encrypted_byok_key`)
 * that holds the tenant BYOK `s3SecretKey`. Mirrors the `norolink:` namespace.
 */
export const NOROFILE_S3_SECRET_MAP_KEY = "norofile:s3SecretKey";

/** Default object prefix depth for strict tenant isolation at the storage layer. */
export const NOROFILE_KEY_DELIMITER = "/";

/** Upper bound on a single declared upload (bytes). Overridable via env. */
export const DEFAULT_MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB

/** Default pre-sign TTL (seconds). Overridable via env. */
export const DEFAULT_PRESIGN_EXPIRES_SECONDS = 900; // 15 minutes

/** Filename safety: strip path separators, control chars and leading dots. */
export function sanitizeFilename(name: string): string {
  const base = name.replace(/[\\/]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "");
  const trimmed = base.replace(/^\.+/, "").trim();
  // Keep a single extension, truncate the stem to a sane length.
  const dot = trimmed.lastIndexOf(".");
  const stem = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const ext = dot > 0 ? trimmed.slice(dot) : "";
  const safeStem = stem.slice(0, 120).replace(/[^\w\u0600-\u06FF.-]+/g, "_") || "file";
  return `${safeStem}${ext.slice(0, 16)}`;
}

/**
 * Strict tenant isolation at the storage level:
 *   `<tenantId>/<workspaceId>/<randomUUID>-<sanitizedFilename>`
 */
export function buildObjectKey(
  tenantId: string,
  workspaceId: string,
  filename: string,
  objectId: string,
): string {
  return [tenantId, workspaceId, `${objectId}-${sanitizeFilename(filename)}`].join(
    NOROFILE_KEY_DELIMITER,
  );
}

/**
 * GET/DELETE MUST be scoped to the caller's own tenant prefix. Any key that is
 * not `<tenantId>/...` is rejected — this is the hard boundary that stops a
 * forged key from pre-signing another tenant's object.
 */
export function isTenantScopedKey(key: string, tenantId: string): boolean {
  if (!key || !tenantId) return false;
  const prefix = `${tenantId}${NOROFILE_KEY_DELIMITER}`;
  return key.startsWith(prefix) && key.length > prefix.length;
}

/** Stable logical reference persisted in JSONB metadata (bucket is private). */
export function objectUrl(bucket: string, key: string): string {
  return `s3://${bucket}/${key}`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Reads the global platform S3 config from env; `null` when not configured. */
export function globalS3ConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): NoroFileS3Config | null {
  const bucket = text(env.S3_BUCKET);
  const accessKeyId = text(env.S3_ACCESS_KEY_ID);
  const secretAccessKey = text(env.S3_SECRET_ACCESS_KEY);
  if (!bucket || !accessKeyId || !secretAccessKey) return null;

  return {
    endpoint: text(env.S3_ENDPOINT),
    region: text(env.S3_REGION) || "us-east-1",
    bucket,
    accessKeyId,
    forcePathStyle: text(env.S3_FORCE_PATH_STYLE) === "true",
  };
}

export function globalS3SecretFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  return text(env.S3_SECRET_ACCESS_KEY);
}

/** Tolerant parser for `branding_tokens.norofile` (non-secret BYOK fields). */
export function parseTenantS3Config(raw: unknown): Partial<NoroFileS3Config> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const endpoint = text(source.endpoint);
  const region = text(source.region);
  const bucket = text(source.bucket);
  const accessKeyId = text(source.accessKeyId);
  return {
    ...(endpoint ? { endpoint } : {}),
    ...(region ? { region } : {}),
    ...(bucket ? { bucket } : {}),
    ...(accessKeyId ? { accessKeyId } : {}),
    ...(source.forcePathStyle === true ? { forcePathStyle: true } : {}),
  };
}

/** Serializes the non-secret BYOK fields back into a JSONB-safe object. */
export function writeTenantS3Config(config: Partial<NoroFileS3Config>): Record<string, unknown> {
  return {
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    ...(config.region ? { region: config.region } : {}),
    ...(config.bucket ? { bucket: config.bucket } : {}),
    ...(config.accessKeyId ? { accessKeyId: config.accessKeyId } : {}),
    ...(config.forcePathStyle ? { forcePathStyle: true } : {}),
  };
}

export function presignExpiresSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.S3_PRESIGN_EXPIRES_SECONDS);
  return Number.isFinite(raw) && raw > 0 && raw <= 604800
    ? Math.floor(raw)
    : DEFAULT_PRESIGN_EXPIRES_SECONDS;
}

export function maxFileSizeBytes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.S3_MAX_FILE_SIZE_BYTES);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_MAX_FILE_SIZE_BYTES;
}
