import { sql, type SQLWrapper } from "drizzle-orm";
import { customType, pgPolicy } from "drizzle-orm/pg-core";

/**
 * Tenant/RLS session variable read by every tenant-scoped policy.
 * Must be set via `withTenantTransaction` (`SET LOCAL app.current_tenant`).
 */
export const currentTenantId = sql`nullif(current_setting('app.current_tenant', true), '')::uuid`;

/**
 * User-scoped RLS session variable. Set via `withUserLookupTransaction`
 * (`SET LOCAL app.current_user_id`) so `tenant_memberships` can be resolved by
 * `user_id` during login/session lookup — before the tenant is known.
 */
export const currentUserId = sql`nullif(current_setting('app.current_user_id', true), '')::uuid`;

/**
 * BYTEA column backed by pgcrypto-encrypted bytes. Never store plaintext
 * secrets in JSONB — route them through `norolink_secrets.encrypted_value`
 * or `ai_tenant_settings.encrypted_byok_key`.
 */
export const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/**
 * Uniform RLS isolation policy for every tenant-scoped table. `tenant_id`
 * must equal the `app.current_tenant` session variable for reads AND writes.
 */
export function tenantIsolationPolicy(column: SQLWrapper) {
  return pgPolicy("tenant_isolation_policy", {
    for: "all",
    using: sql`${column} = ${currentTenantId}`,
    withCheck: sql`${column} = ${currentTenantId}`,
  });
}

/**
 * Specialized RLS policy for `tenant_memberships`. Unlike every other
 * tenant-scoped table, a membership must be resolvable by `user_id` *before*
 * the tenant is known (login / session lookup), so the policy permits access
 * when the row matches the active tenant OR the active user.
 */
export function tenantMembershipIsolationPolicy(tenantColumn: SQLWrapper, userColumn: SQLWrapper) {
  return pgPolicy("tenant_membership_policy", {
    for: "all",
    using: sql`${tenantColumn} = ${currentTenantId} or ${userColumn} = ${currentUserId}`,
    withCheck: sql`${tenantColumn} = ${currentTenantId} or ${userColumn} = ${currentUserId}`,
  });
}
