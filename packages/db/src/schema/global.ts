/**
 * ZONE 1: GLOBAL SPACE (no tenant_id, no tenant RLS).
 *
 * Platform governance, human identity, marketplace blueprints, and
 * anonymized industry patterns. These tables are shared across all tenants
 * and are deliberately NOT protected by Row Level Security.
 */
import { boolean, check, index, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ---------------------------------------------------------------------------
// super_admins — platform governance; bypasses tenant RLS.
// ---------------------------------------------------------------------------
export const superAdmins = pgTable("super_admins", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: varchar("full_name", { length: 150 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// tenants — isolation root; stores active_modules, shadow_modules, branding.
// ---------------------------------------------------------------------------
export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    parentTenantId: uuid("parent_tenant_id").references((): AnyPgColumn => tenants.id, {
      onDelete: "set null",
    }),
    name: varchar("name", { length: 150 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull().unique(),
    activeModules: jsonb("active_modules").$type<string[]>().notNull().default(["NOROFORM"]),
    shadowModules: jsonb("shadow_modules").$type<string[]>().notNull().default(["NORODATA"]),
    brandingTokens: jsonb("branding_tokens").$type<Record<string, unknown>>().notNull().default({}),
    status: varchar("status", { length: 20 }).notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_tenants_parent").on(table.parentTenantId),
    check(
      "tenants_status_check",
      sql`${table.status} in ('ACTIVE', 'SUSPENDED', 'TRIAL')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// platform_users — global human identity (single login across tenants).
// ---------------------------------------------------------------------------
export const platformUsers = pgTable("platform_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).unique(),
  phone: varchar("phone", { length: 20 }).unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: varchar("full_name", { length: 150 }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// catalog_agent_blueprints — marketplace catalog of hireable AI agents.
// ---------------------------------------------------------------------------
export const catalogAgentBlueprints = pgTable("catalog_agent_blueprints", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  title: varchar("title", { length: 150 }).notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  requiredModules: jsonb("required_modules").$type<string[]>().notNull().default(["NOROFORM"]),
  bundledSchemas: jsonb("bundled_schemas").$type<Record<string, unknown>>().notNull().default({}),
  baseSystemPrompt: text("base_system_prompt").notNull(),
  allowedTools: jsonb("allowed_tools").$type<string[]>().notNull().default([]),
  defaultPermissions: jsonb("default_permissions").$type<Record<string, unknown>>().notNull().default({}),
  version: varchar("version", { length: 20 }).notNull().default("1.0.0"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// global_industry_patterns — anonymized cross-industry structural templates.
// ---------------------------------------------------------------------------
export const globalIndustryPatterns = pgTable("global_industry_patterns", {
  id: uuid("id").defaultRandom().primaryKey(),
  industryCategory: varchar("industry_category", { length: 80 }).notNull(),
  patternType: varchar("pattern_type", { length: 50 }).notNull(),
  structuralTemplate: jsonb("structural_template").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
