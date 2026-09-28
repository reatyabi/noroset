/**
 * ZONE 3: FIVE SPOKE MODULES (mandatory RLS, hard FK ONLY to Core, zero
 * cross-spoke hard FKs — logical UUIDs are used across spokes).
 *
 *   NoroForm  : noroform_schemas, noroform_submissions
 *   NoroData  : norodata_tables [is_shadow], norodata_records
 *   NoroFlow  : noroflow_definitions, noroflow_instances, noroflow_tasks
 *   NoroLink  : norolink_endpoints, norolink_secrets, norolink_mappings, norolink_logs
 *   NoroReport: nororeport_dashboards, nororeport_rca_insights
 */
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { coreStrategicGoals, tenantMemberships } from "./core.js";
import { tenants } from "./global.js";
import { bytea, tenantIsolationPolicy } from "./common.js";

// ---------------------------------------------------------------------------
// SPOKE 1: NOROFORM
// ---------------------------------------------------------------------------
export const noroformSchemas = pgTable(
  "noroform_schemas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    createdByMembershipId: uuid("created_by_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    title: varchar("title", { length: 200 }).notNull(),
    fieldsSchema: jsonb("fields_schema").$type<unknown[]>().notNull().default([]),
    validationRules: jsonb("validation_rules").$type<Record<string, unknown>>().notNull().default({}),
    multimodalConfig: jsonb("multimodal_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({ voice_enabled: false, ocr_enabled: false }),
    linkedTableId: uuid("linked_table_id"), // logical -> norodata_tables.id
    linkedFlowId: uuid("linked_flow_id"), // logical -> noroflow_definitions.id
    status: varchar("status", { length: 20 }).notNull().default("PUBLISHED"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

export const noroformSubmissions = pgTable(
  "noroform_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    schemaId: uuid("schema_id")
      .notNull()
      .references(() => noroformSchemas.id, { onDelete: "cascade" }),
    submittedByMembershipId: uuid("submitted_by_membership_id").references(
      () => tenantMemberships.id,
    ),
    submissionPayload: jsonb("submission_payload").$type<Record<string, unknown>>().notNull(),
    captureChannel: varchar("capture_channel", { length: 20 }).notNull().default("WEB"),
    createdRecordId: uuid("created_record_id"), // logical -> norodata_records.id
    spawnedFlowInstanceId: uuid("spawned_flow_instance_id"), // logical -> noroflow_instances.id
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "noroform_submissions_capture_channel_check",
      sql`${table.captureChannel} in ('WEB', 'VOICE_AI', 'VISION_OCR', 'API')`,
    ),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// SPOKE 2: NORODATA
// ---------------------------------------------------------------------------
export const norodataTables = pgTable(
  "norodata_tables",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    createdByMembershipId: uuid("created_by_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    name: varchar("name", { length: 150 }).notNull(),
    columnsSchema: jsonb("columns_schema").$type<unknown[]>().notNull().default([]),
    viewsConfig: jsonb("views_config").$type<unknown[]>().notNull().default([]),
    isShadow: boolean("is_shadow").notNull().default(false),
    visibilityScope: varchar("visibility_scope", { length: 50 }).notNull().default("*"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

export const norodataRecords = pgTable(
  "norodata_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => norodataTables.id, { onDelete: "cascade" }),
    updatedByMembershipId: uuid("updated_by_membership_id").references(
      () => tenantMemberships.id,
    ),
    sourceSubmissionId: uuid("source_submission_id"), // logical -> noroform_submissions.id
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_records_table_tenant").on(table.tenantId, table.tableId),
    index("idx_records_data_gin").using("gin", table.data),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// SPOKE 3: NOROFLOW
// ---------------------------------------------------------------------------
export const noroflowDefinitions = pgTable(
  "noroflow_definitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    alignedGoalId: uuid("aligned_goal_id").references(() => coreStrategicGoals.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 200 }).notNull(),
    nodesConfig: jsonb("nodes_config").$type<unknown[]>().notNull().default([]),
    slaConfig: jsonb("sla_config").$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

export const noroflowInstances = pgTable(
  "noroflow_instances",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    flowDefinitionId: uuid("flow_definition_id")
      .notNull()
      .references(() => noroflowDefinitions.id, { onDelete: "restrict" }),
    initiatedByMembershipId: uuid("initiated_by_membership_id").references(
      () => tenantMemberships.id,
    ),
    primaryRecordId: uuid("primary_record_id"), // logical -> norodata_records.id
    sourceSubmissionId: uuid("source_submission_id"), // logical -> noroform_submissions.id
    currentStageKey: varchar("current_stage_key", { length: 100 }).notNull(),
    status: varchar("status", { length: 30 }).notNull().default("RUNNING"),
    contextState: jsonb("context_state").$type<Record<string, unknown>>().notNull().default({}),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    check("noroflow_instances_status_check", sql`${table.status} in ('RUNNING', 'COMPLETED', 'REJECTED', 'SLA_BREACHED')`),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

export const noroflowTasks = pgTable(
  "noroflow_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    instanceId: uuid("instance_id")
      .notNull()
      .references(() => noroflowInstances.id, { onDelete: "cascade" }),
    stageKey: varchar("stage_key", { length: 100 }).notNull(),
    assigneeMembershipId: uuid("assignee_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    stageFormId: uuid("stage_form_id"), // logical -> noroform_schemas.id
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    confidenceScore: numeric("confidence_score", { precision: 4, scale: 3 }),
    reasoningSummary: text("reasoning_summary"),
    decisionPayload: jsonb("decision_payload").$type<Record<string, unknown> | null>(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_tasks_assignee").on(table.tenantId, table.assigneeMembershipId, table.status),
    check(
      "noroflow_tasks_status_check",
      sql`${table.status} in ('PENDING', 'IN_PROGRESS', 'NEEDS_HUMAN_REVIEW', 'APPROVED', 'REJECTED')`,
    ),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// SPOKE 4: NOROLINK
// ---------------------------------------------------------------------------
export const norolinkEndpoints = pgTable(
  "norolink_endpoints",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 150 }).notNull(),
    protocolType: varchar("protocol_type", { length: 30 }).notNull(),
    baseUrl: text("base_url").notNull(),
    connectionConfig: jsonb("connection_config").$type<Record<string, unknown>>().notNull().default({}),
    status: varchar("status", { length: 20 }).notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "norolink_endpoints_protocol_type_check",
      sql`${table.protocolType} in ('REST_API', 'WEBHOOK', 'MCP_SERVER', 'IRAN_ACCOUNTING')`,
    ),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

export const norolinkSecrets = pgTable(
  "norolink_secrets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => norolinkEndpoints.id, { onDelete: "cascade" }),
    secretKeyName: varchar("secret_key_name", { length: 100 }).notNull(),
    encryptedValue: bytea("encrypted_value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

export const norolinkMappings = pgTable(
  "norolink_mappings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => norolinkEndpoints.id, { onDelete: "cascade" }),
    sourceModule: varchar("source_module", { length: 30 }).notNull(),
    sourceEntityId: uuid("source_entity_id").notNull(), // logical UUID
    mappingRules: jsonb("mapping_rules").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

// High-volume integration log; partitioned by RANGE (created_at) via migration.
export const norolinkLogs = pgTable(
  "norolink_logs",
  {
    id: uuid("id").defaultRandom().notNull(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => norolinkEndpoints.id, { onDelete: "cascade" }),
    correlationEntityId: uuid("correlation_entity_id"),
    httpStatus: integer("http_status"),
    requestPayload: jsonb("request_payload").$type<Record<string, unknown> | null>(),
    responsePayload: jsonb("response_payload").$type<Record<string, unknown> | null>(),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.id, table.createdAt] }), tenantIsolationPolicy(table.tenantId)],
).enableRLS();

// ---------------------------------------------------------------------------
// SPOKE 5: NOROREPORT
// ---------------------------------------------------------------------------
export const nororeportDashboards = pgTable(
  "nororeport_dashboards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    strategicGoalId: uuid("strategic_goal_id").references(() => coreStrategicGoals.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 200 }).notNull(),
    widgetsConfig: jsonb("widgets_config").$type<unknown[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();

export const nororeportRcaInsights = pgTable(
  "nororeport_rca_insights",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    strategicGoalId: uuid("strategic_goal_id")
      .notNull()
      .references(() => coreStrategicGoals.id, { onDelete: "cascade" }),
    agentMembershipId: uuid("agent_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    bottleneckModule: varchar("bottleneck_module", { length: 30 }).notNull(),
    bottleneckEntityId: uuid("bottleneck_entity_id").notNull(), // logical UUID
    findingSummary: text("finding_summary").notNull(),
    suggestedActionPayload: jsonb("suggested_action_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    isApplied: boolean("is_applied").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [tenantIsolationPolicy(table.tenantId)],
).enableRLS();
