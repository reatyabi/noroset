/**
 * Organizational Data Classification — clearance ranking contract.
 *
 * Lives in `modules/core` (Zone 2) so that every spoke may import it without
 * violating the "no direct cross-spoke imports" rule. It is pure logic over
 * `tenant_memberships.permissions.data_sensitivity_clearance` — no DB access,
 * no new tables/columns.
 *
 *   PUBLIC (1) < INTERNAL (2) < CONFIDENTIAL (3) < RESTRICTED (4)
 *
 * A caller may only see/consume a classified table (and its AI knowledge
 * chunks) when their clearance rank is >= the table's sensitivity rank.
 */

export const SENSITIVITY_LEVELS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;

export type SensitivityLevel = (typeof SENSITIVITY_LEVELS)[number];

/** Default applied when a table (or a member) carries no explicit classification. */
export const DEFAULT_SENSITIVITY_LEVEL: SensitivityLevel = "INTERNAL";

/** Roles that implicitly hold the highest clearance. */
const PRIVILEGED_ROLES = new Set(["OWNER", "ADMIN"]);

export const DATA_DOMAIN_CATEGORIES = [
  "FINANCE",
  "HR",
  "SALES",
  "OPERATIONS",
  "QUALITY_ISO",
  "STRATEGY",
  "GENERAL",
] as const;

export type DataDomainCategory = (typeof DATA_DOMAIN_CATEGORIES)[number];

export const DEFAULT_DOMAIN_CATEGORY: DataDomainCategory = "GENERAL";

export const CLEARANCE_RANK: Record<SensitivityLevel, number> = {
  PUBLIC: 1,
  INTERNAL: 2,
  CONFIDENTIAL: 3,
  RESTRICTED: 4,
};

export function isSensitivityLevel(value: unknown): value is SensitivityLevel {
  return typeof value === "string" && (SENSITIVITY_LEVELS as readonly string[]).includes(value);
}

export function isDomainCategory(value: unknown): value is DataDomainCategory {
  return typeof value === "string" && (DATA_DOMAIN_CATEGORIES as readonly string[]).includes(value);
}

export function rankOf(level: SensitivityLevel): number {
  return CLEARANCE_RANK[level];
}

/** True when `clearance` is allowed to see data classified at `sensitivity`. */
export function isSensitivityVisible(
  clearance: SensitivityLevel,
  sensitivity: SensitivityLevel,
): boolean {
  return rankOf(clearance) >= rankOf(sensitivity);
}

/**
 * Every sensitivity level at or below the caller's clearance — the `ANY(...)`
 * list used to filter `ai_knowledge_chunks.visibility_scope` in SQL.
 */
export function visibleSensitivityLevels(clearance: SensitivityLevel): SensitivityLevel[] {
  const limit = rankOf(clearance);
  return SENSITIVITY_LEVELS.filter((level) => rankOf(level) <= limit);
}

/** Sensitivity levels strictly ABOVE the caller's clearance (used to exclude). */
export function blockedSensitivityLevels(clearance: SensitivityLevel): SensitivityLevel[] {
  const limit = rankOf(clearance);
  return SENSITIVITY_LEVELS.filter((level) => rankOf(level) > limit);
}

export interface ClearanceMember {
  roleName?: string | null;
  memberType?: string | null;
  permissions?: unknown;
}

/**
 * Effective `data_sensitivity_clearance` for a member of `tenant_memberships`.
 *
 * `OWNER`/`ADMIN` always resolve to `RESTRICTED` (they govern the workspace and
 * the API surface is already guarded for them). Hired AI agents inherit the
 * ceiling recorded by the marketplace bootstrap. Everyone else falls back to
 * `permissions.data_sensitivity_clearance`, then to `INTERNAL`.
 */
export function readClearance(permissions: unknown): SensitivityLevel {
  if (!permissions || typeof permissions !== "object") return DEFAULT_SENSITIVITY_LEVEL;
  const value = (permissions as Record<string, unknown>).data_sensitivity_clearance;
  return isSensitivityLevel(value) ? value : DEFAULT_SENSITIVITY_LEVEL;
}

export function effectiveClearance(member: ClearanceMember | undefined | null): SensitivityLevel {
  if (!member) return DEFAULT_SENSITIVITY_LEVEL;
  const role = typeof member.roleName === "string" ? member.roleName.toUpperCase() : "";
  if (PRIVILEGED_ROLES.has(role)) return "RESTRICTED";
  return readClearance(member.permissions);
}

/** Canonical `visibility_scope` value for a classified knowledge chunk. */
export function sensitivityVisibilityScope(level: SensitivityLevel): string {
  return `SENSITIVITY:${level}`;
}
