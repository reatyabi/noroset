/**
 * Unified Secret Vault — Vertical Slice 11 (Pillar 1).
 *
 * The 27-table PostgreSQL schema is FROZEN, so third-party secrets (SMS tokens,
 * CRM keys, webhook HMAC secrets) MUST NOT introduce a new table or column and
 * MUST NOT live in plaintext JSONB.
 *
 * Instead every non-LLM secret is MERGED into the very same encrypted blob that
 * `LlmConfigService` already owns: `ai_tenant_settings.encrypted_byok_key`
 * (BYTEA, sealed with `pgp_sym_encrypt`). The blob is a flat `key -> value`
 * JSON map, namespaced by owner:
 *
 *   llmRouter:<providerId>            -> LLM provider master key (existing)
 *   norolink:<endpointId>:<keyName>   -> NoroLink third-party secret (new)
 *
 * Read = `pgp_sym_decrypt` + JSON parse. Write = read-merge-write inside the
 * caller's `withTenantTransaction` (RLS active). Values are NEVER returned to a
 * caller — only key NAMES (for UI) and a masked preview.
 *
 * The legacy per-endpoint `norolink_secrets` table is left untouched and stays
 * a read-only fallback for rows written before this slice.
 */
import { and, eq, sql } from "drizzle-orm";
import { aiTenantSettings, norolinkSecrets, type DbTransaction } from "@noroset/db";

/** Secret used for `pgp_sym_encrypt`. Mirrors `LlmConfigService` precedence. */
export function vaultSecret(): string {
  const secret =
    process.env.NOROLINK_ENCRYPTION_KEY ??
    process.env.LLM_KEY_ENCRYPTION_SECRET ??
    process.env.AUTH_TOKEN_SECRET;
  if (!secret) throw new Error("NOROLINK_ENCRYPTION_KEY or AUTH_TOKEN_SECRET is required");
  return secret;
}

/** Namespace prefix for every NoroLink secret inside the unified blob. */
export const NOROLINK_SECRET_PREFIX = "norolink:";

/**
 * Vertical Slice 14 (NoroFile): the tenant BYOK `s3SecretKey` is merged into the
 * very same encrypted blob under this single key. `branding_tokens.norofile`
 * keeps the non-secret fields (endpoint/bucket/region/accessKeyId); the secret
 * NEVER lives in JSONB.
 */
export const NOROFILE_S3_SECRET_KEY = "norofile:s3SecretKey";

export function secretMapKey(endpointId: string, keyName: string): string {
  return `${NOROLINK_SECRET_PREFIX}${endpointId}:${keyName}`;
}

/** `sk-a…1234` — recognizable to a human, never the full value. */
export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

/** Reads the whole decrypted map. Never throws — degrades to `{}`. */
export async function readSecretMap(
  tx: DbTransaction,
  tenantId: string,
): Promise<Record<string, string>> {
  try {
    const result = await tx.execute(sql`
      SELECT pgp_sym_decrypt(${aiTenantSettings.encryptedByokKey}, ${vaultSecret()}) AS decrypted
      FROM ${aiTenantSettings}
      WHERE ${aiTenantSettings.tenantId} = ${tenantId}
      LIMIT 1
    `);
    const rows = (result as unknown as { rows?: Array<{ decrypted: string | null }> }).rows ?? [];
    const raw = rows[0]?.decrypted ?? null;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (typeof entry === "string" && entry.length > 0) out[key] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Merges `patch` into the encrypted map and re-seals it. Keys mapped to `null`
 * or an empty string are removed. An empty patch is a no-op.
 */
export async function writeSecretMap(
  tx: DbTransaction,
  tenantId: string,
  patch: Record<string, string | null>,
): Promise<void> {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;

  const current = await readSecretMap(tx, tenantId);
  for (const [key, value] of entries) {
    if (value === null || value === "") delete current[key];
    else current[key] = value;
  }

  const payload = JSON.stringify(current);
  await tx
    .update(aiTenantSettings)
    .set({
      encryptedByokKey: sql`pgp_sym_encrypt(${payload}, ${vaultSecret()})`,
      updatedAt: new Date(),
    })
    .where(eq(aiTenantSettings.tenantId, tenantId));
}

/**
 * Read-only fallback for rows written to `norolink_secrets` before Slice 11.
 * Nothing writes to this table any more (it is kept for the frozen schema).
 */
export async function readLegacySecret(
  tx: DbTransaction,
  tenantId: string,
  endpointId: string,
  keyName: string,
): Promise<string | null> {
  try {
    const result = await tx.execute(sql`
      SELECT pgp_sym_decrypt(encrypted_value, ${vaultSecret()}) AS decrypted
      FROM norolink_secrets
      WHERE tenant_id = ${tenantId}
        AND endpoint_id = ${endpointId}
        AND secret_key_name = ${keyName}
      ORDER BY updated_at DESC
      LIMIT 1
    `);
    const rows = (await Promise.resolve(result)) as unknown as {
      rows?: Array<{ decrypted: string | null }>;
    };
    return rows.rows?.[0]?.decrypted ?? null;
  } catch {
    return null;
  }
}

/** Resolves a single NoroLink secret, falling back to the legacy table. */
export async function resolveNoroLinkSecret(
  tx: DbTransaction,
  tenantId: string,
  endpointId: string,
  keyName: string,
): Promise<string | null> {
  const map = await readSecretMap(tx, tenantId);
  const value = map[secretMapKey(endpointId, keyName)];
  if (value) return value;
  return readLegacySecret(tx, tenantId, endpointId, keyName);
}

/** Key NAMES only (never values) — safe for the admin Studio UI. */
export async function listNoroLinkSecretNames(
  tx: DbTransaction,
  tenantId: string,
  endpointId: string,
): Promise<string[]> {
  const map = await readSecretMap(tx, tenantId);
  const prefix = `${NOROLINK_SECRET_PREFIX}${endpointId}:`;
  const names = new Set<string>();
  for (const key of Object.keys(map)) {
    if (key.startsWith(prefix)) names.add(key.slice(prefix.length));
  }

  // Legacy rows keep showing up until they are rotated into the vault.
  const legacy = await tx
    .select({ keyName: norolinkSecrets.secretKeyName })
    .from(norolinkSecrets)
    .where(and(eq(norolinkSecrets.tenantId, tenantId), eq(norolinkSecrets.endpointId, endpointId)));
  for (const row of legacy) names.add(row.keyName);

  return [...names].sort();
}

/** Masked previews (`keyName -> sk-a…1234`) for the Studio UI. */
export async function listNoroLinkSecretPreviews(
  tx: DbTransaction,
  tenantId: string,
  endpointId: string,
): Promise<Array<{ keyName: string; preview: string }>> {
  const names = await listNoroLinkSecretNames(tx, tenantId, endpointId);
  const out: Array<{ keyName: string; preview: string }> = [];
  for (const keyName of names) {
    const value = await resolveNoroLinkSecret(tx, tenantId, endpointId, keyName);
    out.push({ keyName, preview: value ? maskSecret(value) : "" });
  }
  return out;
}

/**
 * NoroFile (Slice 14): writes the tenant BYOK `s3SecretKey` into the vault.
 * `null`/empty removes it. Caller MUST be inside a tenant transaction.
 */
export async function writeNoroFileS3Secret(
  tx: DbTransaction,
  tenantId: string,
  value: string | null,
): Promise<void> {
  await writeSecretMap(tx, tenantId, { [NOROFILE_S3_SECRET_KEY]: value });
}

/** NoroFile (Slice 14): resolves the tenant BYOK `s3SecretKey`, if present. */
export async function resolveNoroFileS3Secret(
  tx: DbTransaction,
  tenantId: string,
): Promise<string | null> {
  const map = await readSecretMap(tx, tenantId);
  return map[NOROFILE_S3_SECRET_KEY] ?? null;
}
