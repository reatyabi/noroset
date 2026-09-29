import { randomUUID } from 'node:crypto';
import { aiTenantSettings, tenantMemberships, type DbTransaction } from '@noroset/db';

/** Starter wallet every new organization/workspace receives (DS §1.3). */
export const STARTER_CREDIT_CONFIG = { balance: 500, starterCredits: 500 } as const;

/** `permissions` for the first human member of a tenant. */
export function ownerPermissions() {
  return {
    scopes: ['*'],
    modules: {},
    data_sensitivity_clearance: 'INTERNAL',
    aiTierAccess: 'SPECIFIED_AGENTS',
    monthlyCreditLimit: 1000,
    creditsUsedThisMonth: 0,
  };
}

/**
 * Provisions the tenant's `OWNER` human membership and its central AI credit
 * wallet row. MUST run inside `withTenantTransaction` for the new tenant, so
 * the `tenant_isolation_policy` RLS check passes on insert.
 */
export async function provisionOwner(
  tx: DbTransaction,
  input: { tenantId: string; userId: string; displayName: string },
): Promise<string> {
  const membershipId = randomUUID();

  await tx.insert(tenantMemberships).values({
    id: membershipId,
    tenantId: input.tenantId,
    memberType: 'HUMAN',
    userId: input.userId,
    displayName: input.displayName,
    roleName: 'OWNER',
    permissions: ownerPermissions(),
  });

  await tx.insert(aiTenantSettings).values({
    tenantId: input.tenantId,
    creditConfig: { ...STARTER_CREDIT_CONFIG },
  });

  return membershipId;
}
