/**
 * ZONE 2: NOROCORE HUB (tenant-scoped + mandatory RLS).
 *
 * Unified principals (human + AI agent), strategic OKRs/KPIs, agent module
 * triggers, and the PostgreSQL-backed async job queue.
 */
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { catalogAgentBlueprints, platformUsers, tenants } from "./global.js";
import { tenantIsolationPolicy, tenantMembershipIsolationPolicy } from "./common.js";

// ---------------------------------------------------------------------------
// tenant_memberships — unified principal: human employees AND hired AI agents.
// ---------------------------------------------------------------------------
export const tenantMemberships = pgTable(
  "tenant_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    memberType: varchar("member_type", { length: 20 }).notNull(),
    userId: uuid("user_id").references(() => platformUsers.id, { onDelete: "cascade" }),
    agentBlueprintId: uuid("agent_blueprint_id").references(() => catalogAgentBlueprints.id, {
      onDelete: "restrict",
    }),
    displayName: varchar("display_name", { length: 150 }).notNull(),
    roleName: varchar("role_name", { length: 50 }).notNull(),
    permissions: jsonb("permissions")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({ scopes: ["*"], modules: {}, data_sensitivity_clearance: "INTERNAL" }),
    agentConfig: jsonb("agent_config").$type<Record<string, unknown> | null>(),
    status: varchar("status", { length: 20 }).notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_memberships_tenant").on(table.tenantId),
    index("idx_memberships_permissions_gin").using("gin", table.permissions),
    check("tenant_memberships_member_type_check", sql`${table.memberType} in ('HUMAN', 'AI_AGENT')`),
    check("tenant_memberships_status_check", sql`${table.status} in ('ACTIVE', 'PAUSED', 'REVOKED')`),
    check(
      "chk_unified_member_identity",
      sql`(${table.memberType} = 'HUMAN' and ${table.userId} is not null and ${table.agentBlueprintId} is null) or (${table.memberType} = 'AI_AGENT' and ${table.agentBlueprintId} is not null and ${table.userId} is null)`,
    ),
    tenantMembershipIsolationPolicy(table.tenantId, table.userId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// core_strategic_goals — strategic OKRs/KPIs linking ops to executive targets.
// ---------------------------------------------------------------------------
export const coreStrategicGoals = pgTable(
  "core_strategic_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ownerMembershipId: uuid("owner_membership_id")
      .notNull()
      .references(() => tenantMemberships.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 200 }).notNull(),
    metricUnit: varchar("metric_unit", { length: 50 }).notNull(),
    targetValue: numeric("target_value").notNull(),
    currentValue: numeric("current_value").notNull().default("0"),
    evaluationQueryConfig: jsonb("evaluation_query_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("ON_TRACK"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("core_strategic_goals_status_check", sql`${table.status} in ('ON_TRACK', 'AT_RISK', 'OFF_TRACK', 'ACHIEVED')`),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// agent_module_triggers — binds hired agents to specific module events.
// ---------------------------------------------------------------------------
export const agentModuleTriggers = pgTable(
  "agent_module_triggers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    agentMembershipId: uuid("agent_membership_id")
      .notNull()
      .references(() => tenantMemberships.id, { onDelete: "cascade" }),
    targetModule: varchar("target_module", { length: 30 }).notNull(),
    targetEntityId: uuid("target_entity_id").notNull(),
    triggerEvent: varchar("trigger_event", { length: 50 }).notNull(),
    executionMode: varchar("execution_mode", { length: 30 }).notNull().default("EMPLOYEE_BOUNDED"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_triggers_lookup").on(table.tenantId, table.targetModule, table.targetEntityId),
    check(
      "agent_module_triggers_target_module_check",
      sql`${table.targetModule} in ('NOROFORM', 'NORODATA', 'NOROFLOW', 'NOROLINK', 'NOROREPORT')`,
    ),
    check(
      "agent_module_triggers_trigger_event_check",
      sql`${table.triggerEvent} in ('ON_CAPTURE', 'ON_RECORD_MUTATE', 'ON_STAGE_ENTER', 'ON_KPI_DRIFT')`,
    ),
    check(
      "agent_module_triggers_execution_mode_check",
      sql`${table.executionMode} in ('EMPLOYEE_BOUNDED', 'WORKFLOW_HANDOFF')`,
    ),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// background_jobs — PostgreSQL-backed async queue (FOR UPDATE SKIP LOCKED).
// ---------------------------------------------------------------------------
export const backgroundJobs = pgTable(
  "background_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    triggeredByMembershipId: uuid("triggered_by_membership_id").references(
      () => tenantMemberships.id,
      { onDelete: "set null" },
    ),
    jobType: varchar("job_type", { length: 50 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: varchar("status", { length: 20 }).notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_jobs_poll").on(table.status, table.runAt),
    check("background_jobs_status_check", sql`${table.status} in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')`),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();
