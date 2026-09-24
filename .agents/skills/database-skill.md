---
name: noroset-database-architecture
description: Master database architecture for Noroset BPaaS. Enforces PostgreSQL + JSONB hybrid schema, Multi-Tenancy (RLS), and strict separation between Global/SuperAdmin and Tenant data. Use for all database, SQL, or ORM generation tasks.
---
# Noroset Database Architecture Guidelines

This skill enforces the backend and database design rules for the Noroset platform.

## 1. Multi-Tenancy & Data Isolation (Row Level Security)
- **The Tenant Key:** EVERY table containing tenant-specific data MUST have a `business_id` foreign key to `ns_businesses(business_id)`.
- **Row Level Security (RLS):** All tenant tables must have RLS enabled. Queries must never rely solely on application logic for isolation; the database must enforce `business_id = current_setting('app.current_business')`.
- **Hybrid Schema:** Use relational columns for core, queryable metadata (entity-specific primary key, name, status, created_at) and `JSONB` for dynamic structures (form schemas, workflow nodes, api payloads).
- **Indexing:** ALWAYS apply `GIN` indexes to `JSONB` columns and `B-Tree` indexes to `business_id` and foreign keys.

## 2. Global Space (Platform & Super Admin)
These tables do not have a `business_id`. They govern the entire BPaaS platform.
- **`ns_users` (Global Auth):** A single central table for all human users. A user logs in here once, regardless of how many businesses they belong to. Platform-level access is defined by `platform_role` (for example, `super_admin`).
- **`ns_businesses`:** The core tenant organizations using Noroset. It contains branding settings and the organization-level status.
- **`ns_subscription_plans`:** Global definitions of sellable plans and their feature limits.

## 3. Tenant Space (Accounts & RBAC)
These tables MUST include `business_id` and, when applicable, be scoped to a specific `workspace_id`.
- **`ns_business_members`:** The bridge (Many-to-Many) linking `ns_users(user_id)` to `ns_businesses(business_id)`. It defines the user's business-level role (e.g., owner, billing_admin, employee, guest).
- **`ns_workspaces`:** A business-scoped working area, identified by `workspace_id` and owned by `business_id`.
- **`ns_workspace_members`:** The bridge linking `ns_users(user_id)` to `ns_workspaces(workspace_id)` within a business. It defines the workspace-level role (e.g., admin, editor, viewer).
- **`ns_business_subscriptions`:** The business-scoped subscription record linking `business_id` to `ns_subscription_plans(subscription_plan_id)`.
- **`ns_invoices`:** The business-scoped billing record, linked to `business_id` and `ns_business_subscriptions(business_subscription_id)`.
- **Permissions:** Roles and module permissions are stored in `ns_workspace_members.permissions` as JSONB configurations (e.g., can_edit_noroflow, can_view_norodata).

## 4. NoroLink Module (Future Data Model)
NoroLink is Noroset’s public link-in-bio and micro-landing-page module. Its tables are not part of the current data model and will be added later.

When this module is modeled, its data model must support:
- **Ownership and isolation:** Every tenant-scoped record must use `business_id`; page ownership and edit permissions must resolve through `user_id` and, where applicable, `workspace_id`.
- **Public page profile:** Handle/slug, avatar, title, bio, social links, custom domain readiness, and publish state.
- **Ordered page elements:** Links, images/sliders, video embeds, business locations, and rich text, with position, visibility, and element-specific settings.
- **Appearance:** Theme preset, palette, typography, button style, background pattern, and extensible JSONB configuration for theme variables.
- **Publication and SEO:** Draft/published states, URL and share metadata, page title, description, Open Graph settings, and indexability control.
- **Media and storage:** Asset references, MIME/type metadata, ownership, ordering, and storage quotas; binary files must remain outside PostgreSQL.
- **Analytics:** Page views, unique visitors, element clicks, CTR inputs, source/referrer context, and time-based aggregation suitable for reporting.
- **Lifecycle and access rules:** Support for normal, invited, and expired published pages; invite activation and subscription validation must be enforceable independently of the client UI.
