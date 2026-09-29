import { z } from "zod";

// ---------------------------------------------------------------------------
// Typed contract for `catalog_agent_blueprints.bundled_schemas` (JSONB).
//
// Every entry carries a symbolic `key` so the provisioning transaction can
// resolve logical cross-entity UUIDs (linked_table_id / linked_flow_id /
// aligned_goal_id / target_entity_id) in TypeScript — zero cross-spoke hard FKs.
// ---------------------------------------------------------------------------

export const bundledGoalSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  metricUnit: z.string().min(1),
  targetValue: z.number(),
  evaluationQueryConfig: z.record(z.unknown()).default({}),
  /** Number of days the goal period spans from today. */
  periodDays: z.number().int().positive().default(90),
});

export const bundledTableSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  columnsSchema: z.array(z.unknown()).default([]),
  viewsConfig: z.array(z.unknown()).default([]),
  isShadow: z.boolean().default(false),
  visibilityScope: z.string().default("*"),
});

export const bundledFlowSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  nodesConfig: z.array(z.unknown()).default([]),
  slaConfig: z.record(z.unknown()).default({}),
  /** Symbolic reference -> bundledSchemas.goals[].key */
  alignedGoalKey: z.string().optional(),
});

export const bundledFormSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  fieldsSchema: z.array(z.unknown()).default([]),
  validationRules: z.record(z.unknown()).default({}),
  multimodalConfig: z
    .record(z.unknown())
    .default({ voice_enabled: false, ocr_enabled: false }),
  /** Symbolic reference -> bundledSchemas.tables[].key */
  linkedTableKey: z.string().optional(),
  /** Symbolic reference -> bundledSchemas.flows[].key */
  linkedFlowKey: z.string().optional(),
});

export const bundledTriggerSchema = z.object({
  targetModule: z.enum(["NOROFORM", "NORODATA", "NOROFLOW", "NOROLINK", "NOROREPORT"]),
  /** Symbolic reference to a goal/table/form/flow `key`. */
  targetEntityKey: z.string().min(1),
  triggerEvent: z.enum(["ON_CAPTURE", "ON_RECORD_MUTATE", "ON_STAGE_ENTER", "ON_KPI_DRIFT"]),
  executionMode: z.enum(["EMPLOYEE_BOUNDED", "WORKFLOW_HANDOFF"]).default("EMPLOYEE_BOUNDED"),
});

/**
 * Offering & credit model for a marketplace blueprint (Unified AI Credit
 * Multiplier). `offeringType` classifies how the agent is consumed;
 * `creditMultiplier` is the `kx` cost applied to AI actions; `minCreditRequired`
 * is the minimum central wallet balance (`ai_tenant_settings.credit_config.balance`)
 * before the agent may run; `trialRuns` is the number of free multiplier-exempt
 * runs granted on hire.
 */
export const offeringTypeSchema = z.enum([
  "STANDALONE_TOOL",
  "ADVISORY_AGENT",
  "TASK_AGENT",
  "MANAGEMENT_SYSTEM",
]);

export const offeringSchema = z.object({
  offeringType: offeringTypeSchema.default("STANDALONE_TOOL"),
  creditMultiplier: z.number().min(1).max(5).default(1),
  minCreditRequired: z.number().nonnegative().default(0),
  trialRuns: z.number().int().nonnegative().default(3),
});

export type OfferingType = z.infer<typeof offeringTypeSchema>;
export type Offering = z.infer<typeof offeringSchema>;

export const bundledSchemasSchema = z.object({
  /** Offering / credit metadata — stored as a top-level key of `bundled_schemas`. */
  offering: offeringSchema.optional(),
  goals: z.array(bundledGoalSchema).default([]),
  tables: z.array(bundledTableSchema).default([]),
  flows: z.array(bundledFlowSchema).default([]),
  forms: z.array(bundledFormSchema).default([]),
  triggers: z.array(bundledTriggerSchema).default([]),
});

export type BundledSchemas = z.infer<typeof bundledSchemasSchema>;
export type BundledGoal = z.infer<typeof bundledGoalSchema>;
export type BundledTable = z.infer<typeof bundledTableSchema>;
export type BundledFlow = z.infer<typeof bundledFlowSchema>;
export type BundledForm = z.infer<typeof bundledFormSchema>;
export type BundledTrigger = z.infer<typeof bundledTriggerSchema>;

/** Full definition of a hireable marketplace agent blueprint (seed shape). */
export interface AgentBlueprintSeed {
  slug: string;
  title: string;
  category: string;
  requiredModules: string[];
  baseSystemPrompt: string;
  allowedTools: string[];
  defaultPermissions: Record<string, unknown>;
  bundledSchemas: BundledSchemas;
}
