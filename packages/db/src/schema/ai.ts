/**
 * ZONE 4: ISOLATED AI LEARNING & SECURITY FABRIC (mandatory RLS + pgvector).
 *
 * Tenant AI settings, vector knowledge chunks, self-learning feedback memory,
 * tenant glossary, and the partitioned AI audit trail.
 */
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  vector,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tenantMemberships } from "./core.js";
import { tenants } from "./global.js";
import { bytea, tenantIsolationPolicy } from "./common.js";

/**
 * Unified AI Credit wallet shape stored in `ai_tenant_settings.credit_config`.
 * The central tenant pool deducted by automated triggers.
 */
export interface CreditConfig {
  /** Remaining spendable credits. */
  balance: number;
  /** Initial grant used for reprovisioning / trial resets. */
  starterCredits: number;
}

// ---------------------------------------------------------------------------
// ai_tenant_settings — AI privacy mode, BYOK key, token budget.
// ---------------------------------------------------------------------------
export const aiTenantSettings = pgTable(
  "ai_tenant_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .unique()
      .references(() => tenants.id, { onDelete: "cascade" }),
    aiExecutionMode: varchar("ai_execution_mode", { length: 30 }).notNull().default("CLOUD_STANDARD"),
    localLlmEndpoint: text("local_llm_endpoint"),
    encryptedByokKey: bytea("encrypted_byok_key"),
    piiRedactionRules: jsonb("pii_redaction_rules").$type<string[]>().notNull().default(["NATIONAL_ID", "IBAN", "PHONE"]),
    /**
     * Unified AI Credit wallet — the central tenant credit pool that automated
     * triggers (`ON_CAPTURE`, `ON_STAGE_ENTER`, `ON_KPI_DRIFT`) deduct from.
     * `balance` is the live remaining credit, `starterCredits` is the initial
     * grant (reprovisioning / trial resets). Specialized agents require a
     * minimum balance (`minCreditRequired`) before running, with 3 free trial
     * runs exempt from the multiplier deduction. See ARCHITECTURE.md §Credit.
     */
    creditConfig: jsonb("credit_config")
      .$type<CreditConfig>()
      .notNull()
      .default({ balance: 500, starterCredits: 500 }),
    monthlyTokenLimit: bigint("monthly_token_limit", { mode: "number" }).notNull().default(1000000),
    tokensUsedThisMonth: bigint("tokens_used_this_month", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "ai_tenant_settings_ai_execution_mode_check",
      sql`${table.aiExecutionMode} in ('CLOUD_STANDARD', 'CLOUD_MASKED', 'LOCAL_ON_PREMISE')`,
    ),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// ai_knowledge_chunks — tenant-isolated pgvector embeddings (RAG).
// ---------------------------------------------------------------------------
export const aiKnowledgeChunks = pgTable(
  "ai_knowledge_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    sourceModule: varchar("source_module", { length: 30 }).notNull(),
    sourceEntityId: uuid("source_entity_id"),
    visibilityScope: varchar("visibility_scope", { length: 50 }).notNull().default("*"),
    contentText: text("content_text").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    embedding: vector("embedding", { dimensions: 1536 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_ai_knowledge_hnsw").using("hnsw", sql`${table.embedding} vector_cosine_ops`),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// ai_feedback_memory — self-learning engine (human corrections + embeddings).
// ---------------------------------------------------------------------------
export const aiFeedbackMemory = pgTable(
  "ai_feedback_memory",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    agentMembershipId: uuid("agent_membership_id")
      .notNull()
      .references(() => tenantMemberships.id, { onDelete: "cascade" }),
    correctedByMembershipId: uuid("corrected_by_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    targetModule: varchar("target_module", { length: 30 }).notNull(),
    sourceEntityId: uuid("source_entity_id"),
    inputContextSummary: text("input_context_summary").notNull(),
    aiOriginalOutput: jsonb("ai_original_output").$type<Record<string, unknown>>().notNull(),
    humanCorrectedOutput: jsonb("human_corrected_output").$type<Record<string, unknown>>().notNull(),
    extractedRule: text("extracted_rule").notNull(),
    contextEmbedding: vector("context_embedding", { dimensions: 1536 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_ai_feedback_hnsw").using("hnsw", sql`${table.contextEmbedding} vector_cosine_ops`),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// ai_tenant_glossary — tenant-specific vocabulary injected into prompts.
// ---------------------------------------------------------------------------
export const aiTenantGlossary = pgTable(
  "ai_tenant_glossary",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    term: varchar("term", { length: 120 }).notNull(),
    organizationalDefinition: text("organizational_definition").notNull(),
    moduleContext: jsonb("module_context").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("ai_tenant_glossary_tenant_term_unique").on(table.tenantId, table.term),
    tenantIsolationPolicy(table.tenantId),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// ai_audit_logs — partitioned audit trail of prompts, tokens, approvals.
// ---------------------------------------------------------------------------
export const aiAuditLogs = pgTable(
  "ai_audit_logs",
  {
    id: uuid("id").defaultRandom().notNull(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    agentMembershipId: uuid("agent_membership_id")
      .notNull()
      .references(() => tenantMemberships.id),
    humanActorId: uuid("human_actor_id").references(() => tenantMemberships.id),
    executionMode: varchar("execution_mode", { length: 30 }).notNull(),
    relatedEntityId: uuid("related_entity_id"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    confidenceScore: numeric("confidence_score", { precision: 4, scale: 3 }),
    humanReviewStatus: varchar("human_review_status", { length: 30 }).default("AUTO_APPROVED"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.id, table.createdAt] }), tenantIsolationPolicy(table.tenantId)],
).enableRLS();
