export interface ModulePermission {
  read: boolean;
  write?: boolean;
  act?: boolean;
  execute?: boolean;
  manage: boolean;
  allowed_ids?: string[];
}

export interface MemberPermissions {
  scopes: string[];
  modules: Record<string, ModulePermission>;
  data_sensitivity_clearance: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
}

/**
 * Employee-bounded agent access: when an AI agent collaborates interactively
 * with a human employee (EMPLOYEE_BOUNDED), the employee's permission is the
 * hard ceiling. The effective permission set is the intersection of both.
 */
export function intersectPermissions(
  employee: MemberPermissions,
  agent: MemberPermissions,
): MemberPermissions {
  const scopes = employee.scopes.includes('*')
    ? agent.scopes
    : agent.scopes.includes('*')
      ? employee.scopes
      : employee.scopes.filter((s) => agent.scopes.includes(s));

  const clearanceRank = { PUBLIC: 1, INTERNAL: 2, CONFIDENTIAL: 3, RESTRICTED: 4 };
  const minClearance =
    clearanceRank[employee.data_sensitivity_clearance] <= clearanceRank[agent.data_sensitivity_clearance]
      ? employee.data_sensitivity_clearance
      : agent.data_sensitivity_clearance;

  const modules: Record<string, ModulePermission> = {};
  for (const mod of Object.keys(employee.modules)) {
    const empMod = employee.modules[mod];
    const agtMod = agent.modules[mod];
    if (!empMod || !agtMod) continue;

    const allowedIds =
      empMod.allowed_ids?.includes('*')
        ? agtMod.allowed_ids
        : agtMod.allowed_ids?.includes('*')
          ? empMod.allowed_ids
          : empMod.allowed_ids?.filter((id) => agtMod.allowed_ids?.includes(id));

    modules[mod] = {
      read: Boolean(empMod.read && agtMod.read),
      write: Boolean(empMod.write && agtMod.write),
      act: Boolean(empMod.act && agtMod.act),
      execute: Boolean(empMod.execute && agtMod.execute),
      manage: Boolean(empMod.manage && agtMod.manage),
      allowed_ids: allowedIds ?? [],
    };
  }

  return { scopes, modules, data_sensitivity_clearance: minClearance };
}
