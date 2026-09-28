import { sql } from "drizzle-orm";
import type { Database, DbTransaction } from "./client.js";

/**
 * Security context for a tenant-scoped operation. Both values are set as
 * `SET LOCAL` PostgreSQL session variables for the duration of the wrapped
 * transaction so Row Level Security policies evaluate against the caller.
 */
export interface SecurityContext {
  tenantId: string;
  actorMembershipId: string;
}

/**
 * ACID Transaction + RLS Session Wrapper.
 *
 * Every tenant-scoped database operation MUST run inside this helper so the
 * `app.current_tenant` / `app.current_actor_id` session variables are active
 * and PostgreSQL RLS is guaranteed to isolate rows by tenant.
 */
export async function withTenantTransaction<T>(
  db: Database,
  ctx: SecurityContext,
  callback: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_tenant', ${ctx.tenantId}, true)`);
    await tx.execute(sql`SELECT set_config('app.current_actor_id', ${ctx.actorMembershipId}, true)`);
    return callback(tx);
  });
}
