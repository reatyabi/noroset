/**
 * Noroset core schema — implements `noroset-database-implementation.md` exactly.
 *
 * Scope: the eight `ns_`-prefixed core tables only (users, businesses,
 * workspaces, business/workspace membership, subscription plans, business
 * subscriptions, invoices). NoroLink, NoroForm, NoroData, NoroFlow, and
 * NoroReport tables are explicitly out of scope and must not be added here.
 */
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** Tenant/RLS session variable read by every policy below: `app.business_id`. */
const currentBusinessId = sql`nullif(current_setting('app.business_id', true), '')::uuid`;
/** Set alongside `app.business_id` for every authenticated request; backs the self-membership read policy below. */
const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`;

// ---------------------------------------------------------------------------
// 3.1 ns_users — global authentication and profile table.
// ---------------------------------------------------------------------------
export const nsUsers = pgTable(
  "ns_users",
  {
    userId: uuid("user_id").defaultRandom().primaryKey(),
    username: varchar("username", { length: 50 }),
    nationalId: varchar("national_id", { length: 10 }),
    email: varchar("email", { length: 255 }).notNull(),
    phoneNumber: varchar("phone_number", { length: 20 }),
    passwordHash: varchar("password_hash", { length: 255 }),
    firstName: varchar("first_name", { length: 100 }),
    lastName: varchar("last_name", { length: 100 }),
    gender: varchar("gender", { length: 20 }),
    platformRole: varchar("platform_role", { length: 50 }).default("user").notNull(),
    avatarUrl: varchar("avatar_url", { length: 255 }),
    status: varchar("status", { length: 50 }).default("pending").notNull(),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    preferences: jsonb("preferences").$type<Record<string, unknown>>().default({}).notNull(),
    marketingMeta: jsonb("marketing_meta").$type<Record<string, unknown>>().default({}).notNull(),
    acceptsMarketing: boolean("accepts_marketing").default(false).notNull(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ns_users_username_uidx").on(table.username).where(sql`${table.username} is not null`),
    uniqueIndex("ns_users_national_id_uidx").on(table.nationalId).where(sql`${table.nationalId} is not null`),
    uniqueIndex("ns_users_email_uidx").on(table.email),
    uniqueIndex("ns_users_phone_number_uidx").on(table.phoneNumber).where(sql`${table.phoneNumber} is not null`),
    index("ns_users_preferences_gin_idx").using("gin", table.preferences),
    index("ns_users_marketing_meta_gin_idx").using("gin", table.marketingMeta),
    check(
      "ns_users_gender_check",
      sql`${table.gender} is null or ${table.gender} in ('male', 'female', 'other', 'unspecified')`,
    ),
    check(
      "ns_users_platform_role_check",
      sql`${table.platformRole} in ('user', 'super_admin')`,
    ),
    check(
      "ns_users_status_check",
      sql`${table.status} in ('pending', 'active', 'suspended', 'banned')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// 3.2 ns_businesses — tenant root.
// ---------------------------------------------------------------------------
export const nsBusinesses = pgTable(
  "ns_businesses",
  {
    businessId: uuid("business_id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull(),
    customDomain: varchar("custom_domain", { length: 255 }),
    nationalId: varchar("national_id", { length: 50 }),
    logoUrl: varchar("logo_url", { length: 255 }),
    industry: varchar("industry", { length: 100 }),
    companySize: varchar("company_size", { length: 50 }),
    address: text("address"),
    contactEmail: varchar("contact_email", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 50 }),
    status: varchar("status", { length: 50 }).default("active").notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ns_businesses_slug_uidx").on(table.slug),
    uniqueIndex("ns_businesses_custom_domain_uidx")
      .on(table.customDomain)
      .where(sql`${table.customDomain} is not null`),
    // Referenced by the composite FK on ns_workspaces so a workspace's
    // business_id/workspace_id pair can be validated against its parent row.
    unique("ns_businesses_business_id_uidx").on(table.businessId),
    index("ns_businesses_settings_gin_idx").using("gin", table.settings),
    check("ns_businesses_status_check", sql`${table.status} in ('active', 'suspended', 'trial')`),
  ],
);

// ---------------------------------------------------------------------------
// 3.3 ns_workspaces — business-scoped working area.
// ---------------------------------------------------------------------------
export const nsWorkspaces = pgTable(
  "ns_workspaces",
  {
    workspaceId: uuid("workspace_id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => nsBusinesses.businessId, { onDelete: "restrict" }),
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull(),
    description: text("description"),
    iconUrl: varchar("icon_url", { length: 255 }),
    isDefault: boolean("is_default").default(false).notNull(),
    status: varchar("status", { length: 50 }).default("active").notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().default({}).notNull(),
    createdBy: uuid("created_by").references(() => nsUsers.userId, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ns_workspaces_business_id_idx").on(table.businessId),
    uniqueIndex("ns_workspaces_business_slug_uidx").on(table.businessId, table.slug),
    // Target of the composite FK from ns_workspace_members enforcing tenant consistency.
    unique("ns_workspaces_business_id_workspace_id_uidx").on(table.businessId, table.workspaceId),
    index("ns_workspaces_created_by_idx").on(table.createdBy),
    index("ns_workspaces_settings_gin_idx").using("gin", table.settings),
    check("ns_workspaces_status_check", sql`${table.status} in ('active', 'archived', 'disabled')`),
    pgPolicy("ns_workspaces_tenant_isolation", {
      for: "all",
      using: sql`${table.businessId} = ${currentBusinessId}`,
      withCheck: sql`${table.businessId} = ${currentBusinessId}`,
    }),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// 3.4 ns_business_members — business-level membership bridge.
// ---------------------------------------------------------------------------
export const nsBusinessMembers = pgTable(
  "ns_business_members",
  {
    businessMemberId: uuid("business_member_id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => nsBusinesses.businessId, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => nsUsers.userId, { onDelete: "restrict" }),
    businessRole: varchar("business_role", { length: 50 }),
    status: varchar("status", { length: 50 }),
    invitedBy: uuid("invited_by").references(() => nsUsers.userId, { onDelete: "restrict" }),
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }),
  },
  (table) => [
    index("ns_business_members_business_id_idx").on(table.businessId),
    index("ns_business_members_user_id_idx").on(table.userId),
    index("ns_business_members_invited_by_idx").on(table.invitedBy),
    uniqueIndex("ns_business_members_business_user_uidx").on(table.businessId, table.userId),
    check(
      "ns_business_members_business_role_check",
      sql`${table.businessRole} is null or ${table.businessRole} in ('owner', 'billing_admin', 'employee', 'guest')`,
    ),
    check(
      "ns_business_members_status_check",
      sql`${table.status} is null or ${table.status} in ('active', 'invited', 'suspended')`,
    ),
    pgPolicy("ns_business_members_tenant_isolation", {
      for: "all",
      using: sql`${table.businessId} = ${currentBusinessId}`,
      withCheck: sql`${table.businessId} = ${currentBusinessId}`,
    }),
    // Lets a user list every business they belong to (e.g. a workspace
    // switcher) without first knowing/selecting a business context. Only
    // widens SELECT — inserts/updates/deletes stay governed solely by the
    // tenant-isolation policy above.
    pgPolicy("ns_business_members_self_read", {
      for: "select",
      using: sql`${table.userId} = ${currentUserId}`,
    }),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// 3.5 ns_workspace_members — workspace-level membership/permission bridge.
// ---------------------------------------------------------------------------
export const nsWorkspaceMembers = pgTable(
  "ns_workspace_members",
  {
    workspaceMemberId: uuid("workspace_member_id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => nsWorkspaces.workspaceId, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => nsUsers.userId, { onDelete: "restrict" }),
    workspaceRole: varchar("workspace_role", { length: 50 }),
    permissions: jsonb("permissions").$type<Record<string, unknown>>().default({}).notNull(),
    addedBy: uuid("added_by").references(() => nsUsers.userId, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ns_workspace_members_business_id_idx").on(table.businessId),
    index("ns_workspace_members_workspace_id_idx").on(table.workspaceId),
    index("ns_workspace_members_user_id_idx").on(table.userId),
    index("ns_workspace_members_added_by_idx").on(table.addedBy),
    uniqueIndex("ns_workspace_members_workspace_user_uidx").on(table.workspaceId, table.userId),
    index("ns_workspace_members_permissions_gin_idx").using("gin", table.permissions),
    check(
      "ns_workspace_members_workspace_role_check",
      sql`${table.workspaceRole} is null or ${table.workspaceRole} in ('admin', 'editor', 'viewer')`,
    ),
    // Enforces that workspace_id always belongs to the same business_id as
    // this membership row, by pinning both columns to ns_workspaces' composite key.
    foreignKey({
      name: "ns_workspace_members_business_workspace_fk",
      columns: [table.businessId, table.workspaceId],
      foreignColumns: [nsWorkspaces.businessId, nsWorkspaces.workspaceId],
    }).onDelete("restrict"),
    pgPolicy("ns_workspace_members_tenant_isolation", {
      for: "all",
      using: sql`${table.businessId} = ${currentBusinessId}`,
      withCheck: sql`${table.businessId} = ${currentBusinessId}`,
    }),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// 3.6 ns_subscription_plans — global catalogue of sellable plans.
// ---------------------------------------------------------------------------
export const nsSubscriptionPlans = pgTable(
  "ns_subscription_plans",
  {
    subscriptionPlanId: uuid("subscription_plan_id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 100 }),
    slug: varchar("slug", { length: 50 }),
    price: numeric("price"),
    billingCycle: varchar("billing_cycle", { length: 20 }),
    features: jsonb("features").$type<Record<string, unknown>>().default({}).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ns_subscription_plans_slug_uidx").on(table.slug).where(sql`${table.slug} is not null`),
    index("ns_subscription_plans_features_gin_idx").using("gin", table.features),
    check(
      "ns_subscription_plans_billing_cycle_check",
      sql`${table.billingCycle} is null or ${table.billingCycle} in ('monthly', 'yearly', 'lifetime')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// 3.7 ns_business_subscriptions — current subscription attached to a business.
// ---------------------------------------------------------------------------
export const nsBusinessSubscriptions = pgTable(
  "ns_business_subscriptions",
  {
    businessSubscriptionId: uuid("business_subscription_id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => nsBusinesses.businessId, { onDelete: "restrict" }),
    planId: uuid("plan_id").references(() => nsSubscriptionPlans.subscriptionPlanId, {
      onDelete: "restrict",
    }),
    status: varchar("status", { length: 50 }),
    startDate: timestamp("start_date", { withTimezone: true }),
    endDate: timestamp("end_date", { withTimezone: true }),
    autoRenew: boolean("auto_renew").default(false).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // One current subscription row per business.
    uniqueIndex("ns_business_subscriptions_business_id_uidx").on(table.businessId),
    index("ns_business_subscriptions_plan_id_idx").on(table.planId),
    check(
      "ns_business_subscriptions_status_check",
      sql`${table.status} is null or ${table.status} in ('trialing', 'active', 'past_due', 'canceled')`,
    ),
    pgPolicy("ns_business_subscriptions_tenant_isolation", {
      for: "all",
      using: sql`${table.businessId} = ${currentBusinessId}`,
      withCheck: sql`${table.businessId} = ${currentBusinessId}`,
    }),
  ],
).enableRLS();

// ---------------------------------------------------------------------------
// 3.8 ns_invoices — business payment and invoice record.
// ---------------------------------------------------------------------------
export const nsInvoices = pgTable(
  "ns_invoices",
  {
    invoiceId: uuid("invoice_id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => nsBusinesses.businessId, { onDelete: "restrict" }),
    subscriptionId: uuid("subscription_id").references(
      () => nsBusinessSubscriptions.businessSubscriptionId,
      { onDelete: "restrict" },
    ),
    amount: numeric("amount"),
    status: varchar("status", { length: 50 }),
    paymentGateway: varchar("payment_gateway", { length: 50 }),
    transactionRef: varchar("transaction_ref", { length: 100 }),
    invoiceDetails: jsonb("invoice_details").$type<Record<string, unknown>>().default({}).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ns_invoices_business_id_idx").on(table.businessId),
    index("ns_invoices_subscription_id_idx").on(table.subscriptionId),
    index("ns_invoices_invoice_details_gin_idx").using("gin", table.invoiceDetails),
    uniqueIndex("ns_invoices_transaction_ref_uidx")
      .on(table.transactionRef)
      .where(sql`${table.transactionRef} is not null`),
    check(
      "ns_invoices_status_check",
      sql`${table.status} is null or ${table.status} in ('pending', 'paid', 'failed', 'refunded')`,
    ),
    pgPolicy("ns_invoices_tenant_isolation", {
      for: "all",
      using: sql`${table.businessId} = ${currentBusinessId}`,
      withCheck: sql`${table.businessId} = ${currentBusinessId}`,
    }),
  ],
).enableRLS();
