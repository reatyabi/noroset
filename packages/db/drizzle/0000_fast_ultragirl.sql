CREATE TABLE "ns_business_members" (
	"business_member_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"business_role" varchar(50),
	"status" varchar(50),
	"invited_by" uuid,
	"invited_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	CONSTRAINT "ns_business_members_business_role_check" CHECK ("ns_business_members"."business_role" is null or "ns_business_members"."business_role" in ('owner', 'billing_admin', 'employee', 'guest')),
	CONSTRAINT "ns_business_members_status_check" CHECK ("ns_business_members"."status" is null or "ns_business_members"."status" in ('active', 'invited', 'suspended'))
);
--> statement-breakpoint
ALTER TABLE "ns_business_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ns_business_subscriptions" (
	"business_subscription_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"plan_id" uuid,
	"status" varchar(50),
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"auto_renew" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_business_subscriptions_status_check" CHECK ("ns_business_subscriptions"."status" is null or "ns_business_subscriptions"."status" in ('trialing', 'active', 'past_due', 'canceled'))
);
--> statement-breakpoint
ALTER TABLE "ns_business_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ns_businesses" (
	"business_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"custom_domain" varchar(255),
	"national_id" varchar(50),
	"logo_url" varchar(255),
	"industry" varchar(100),
	"company_size" varchar(50),
	"address" text,
	"contact_email" varchar(255),
	"contact_phone" varchar(50),
	"status" varchar(50) DEFAULT 'active' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_businesses_business_id_uidx" UNIQUE("business_id"),
	CONSTRAINT "ns_businesses_status_check" CHECK ("ns_businesses"."status" in ('active', 'suspended', 'trial'))
);
--> statement-breakpoint
CREATE TABLE "ns_invoices" (
	"invoice_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"subscription_id" uuid,
	"amount" numeric,
	"status" varchar(50),
	"payment_gateway" varchar(50),
	"transaction_ref" varchar(100),
	"invoice_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_invoices_status_check" CHECK ("ns_invoices"."status" is null or "ns_invoices"."status" in ('pending', 'paid', 'failed', 'refunded'))
);
--> statement-breakpoint
ALTER TABLE "ns_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ns_subscription_plans" (
	"subscription_plan_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100),
	"slug" varchar(50),
	"price" numeric,
	"billing_cycle" varchar(20),
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_subscription_plans_billing_cycle_check" CHECK ("ns_subscription_plans"."billing_cycle" is null or "ns_subscription_plans"."billing_cycle" in ('monthly', 'yearly', 'lifetime'))
);
--> statement-breakpoint
CREATE TABLE "ns_users" (
	"user_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" varchar(50),
	"national_id" varchar(10),
	"email" varchar(255) NOT NULL,
	"phone_number" varchar(20),
	"password_hash" varchar(255),
	"first_name" varchar(100),
	"last_name" varchar(100),
	"gender" varchar(20),
	"platform_role" varchar(50) DEFAULT 'user' NOT NULL,
	"avatar_url" varchar(255),
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"phone_verified_at" timestamp with time zone,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"marketing_meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"accepts_marketing" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_users_gender_check" CHECK ("ns_users"."gender" is null or "ns_users"."gender" in ('male', 'female', 'other', 'unspecified')),
	CONSTRAINT "ns_users_platform_role_check" CHECK ("ns_users"."platform_role" in ('user', 'super_admin')),
	CONSTRAINT "ns_users_status_check" CHECK ("ns_users"."status" in ('pending', 'active', 'suspended', 'banned'))
);
--> statement-breakpoint
CREATE TABLE "ns_workspace_members" (
	"workspace_member_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_role" varchar(50),
	"permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_workspace_members_workspace_role_check" CHECK ("ns_workspace_members"."workspace_role" is null or "ns_workspace_members"."workspace_role" in ('admin', 'editor', 'viewer'))
);
--> statement-breakpoint
ALTER TABLE "ns_workspace_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ns_workspaces" (
	"workspace_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"description" text,
	"icon_url" varchar(255),
	"is_default" boolean DEFAULT false NOT NULL,
	"status" varchar(50) DEFAULT 'active' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ns_workspaces_business_id_workspace_id_uidx" UNIQUE("business_id","workspace_id"),
	CONSTRAINT "ns_workspaces_status_check" CHECK ("ns_workspaces"."status" in ('active', 'archived', 'disabled'))
);
--> statement-breakpoint
ALTER TABLE "ns_workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ns_business_members" ADD CONSTRAINT "ns_business_members_business_id_ns_businesses_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."ns_businesses"("business_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_business_members" ADD CONSTRAINT "ns_business_members_user_id_ns_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."ns_users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_business_members" ADD CONSTRAINT "ns_business_members_invited_by_ns_users_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."ns_users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_business_subscriptions" ADD CONSTRAINT "ns_business_subscriptions_business_id_ns_businesses_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."ns_businesses"("business_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_business_subscriptions" ADD CONSTRAINT "ns_business_subscriptions_plan_id_ns_subscription_plans_subscription_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."ns_subscription_plans"("subscription_plan_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_invoices" ADD CONSTRAINT "ns_invoices_business_id_ns_businesses_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."ns_businesses"("business_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_invoices" ADD CONSTRAINT "ns_invoices_subscription_id_ns_business_subscriptions_business_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."ns_business_subscriptions"("business_subscription_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspace_members" ADD CONSTRAINT "ns_workspace_members_workspace_id_ns_workspaces_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."ns_workspaces"("workspace_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspace_members" ADD CONSTRAINT "ns_workspace_members_user_id_ns_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."ns_users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspace_members" ADD CONSTRAINT "ns_workspace_members_added_by_ns_users_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."ns_users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspace_members" ADD CONSTRAINT "ns_workspace_members_business_workspace_fk" FOREIGN KEY ("business_id","workspace_id") REFERENCES "public"."ns_workspaces"("business_id","workspace_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspaces" ADD CONSTRAINT "ns_workspaces_business_id_ns_businesses_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."ns_businesses"("business_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ns_workspaces" ADD CONSTRAINT "ns_workspaces_created_by_ns_users_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."ns_users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ns_business_members_business_id_idx" ON "ns_business_members" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "ns_business_members_user_id_idx" ON "ns_business_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ns_business_members_invited_by_idx" ON "ns_business_members" USING btree ("invited_by");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_business_members_business_user_uidx" ON "ns_business_members" USING btree ("business_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_business_subscriptions_business_id_uidx" ON "ns_business_subscriptions" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "ns_business_subscriptions_plan_id_idx" ON "ns_business_subscriptions" USING btree ("plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_businesses_slug_uidx" ON "ns_businesses" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_businesses_custom_domain_uidx" ON "ns_businesses" USING btree ("custom_domain") WHERE "ns_businesses"."custom_domain" is not null;--> statement-breakpoint
CREATE INDEX "ns_businesses_settings_gin_idx" ON "ns_businesses" USING gin ("settings");--> statement-breakpoint
CREATE INDEX "ns_invoices_business_id_idx" ON "ns_invoices" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "ns_invoices_subscription_id_idx" ON "ns_invoices" USING btree ("subscription_id");--> statement-breakpoint
CREATE INDEX "ns_invoices_invoice_details_gin_idx" ON "ns_invoices" USING gin ("invoice_details");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_invoices_transaction_ref_uidx" ON "ns_invoices" USING btree ("transaction_ref") WHERE "ns_invoices"."transaction_ref" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ns_subscription_plans_slug_uidx" ON "ns_subscription_plans" USING btree ("slug") WHERE "ns_subscription_plans"."slug" is not null;--> statement-breakpoint
CREATE INDEX "ns_subscription_plans_features_gin_idx" ON "ns_subscription_plans" USING gin ("features");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_users_username_uidx" ON "ns_users" USING btree ("username") WHERE "ns_users"."username" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ns_users_national_id_uidx" ON "ns_users" USING btree ("national_id") WHERE "ns_users"."national_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ns_users_email_uidx" ON "ns_users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_users_phone_number_uidx" ON "ns_users" USING btree ("phone_number") WHERE "ns_users"."phone_number" is not null;--> statement-breakpoint
CREATE INDEX "ns_users_preferences_gin_idx" ON "ns_users" USING gin ("preferences");--> statement-breakpoint
CREATE INDEX "ns_users_marketing_meta_gin_idx" ON "ns_users" USING gin ("marketing_meta");--> statement-breakpoint
CREATE INDEX "ns_workspace_members_business_id_idx" ON "ns_workspace_members" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "ns_workspace_members_workspace_id_idx" ON "ns_workspace_members" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "ns_workspace_members_user_id_idx" ON "ns_workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ns_workspace_members_added_by_idx" ON "ns_workspace_members" USING btree ("added_by");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_workspace_members_workspace_user_uidx" ON "ns_workspace_members" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "ns_workspace_members_permissions_gin_idx" ON "ns_workspace_members" USING gin ("permissions");--> statement-breakpoint
CREATE INDEX "ns_workspaces_business_id_idx" ON "ns_workspaces" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ns_workspaces_business_slug_uidx" ON "ns_workspaces" USING btree ("business_id","slug");--> statement-breakpoint
CREATE INDEX "ns_workspaces_created_by_idx" ON "ns_workspaces" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "ns_workspaces_settings_gin_idx" ON "ns_workspaces" USING gin ("settings");--> statement-breakpoint
CREATE POLICY "ns_business_members_tenant_isolation" ON "ns_business_members" AS PERMISSIVE FOR ALL TO public USING ("ns_business_members"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK ("ns_business_members"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "ns_business_subscriptions_tenant_isolation" ON "ns_business_subscriptions" AS PERMISSIVE FOR ALL TO public USING ("ns_business_subscriptions"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK ("ns_business_subscriptions"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "ns_invoices_tenant_isolation" ON "ns_invoices" AS PERMISSIVE FOR ALL TO public USING ("ns_invoices"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK ("ns_invoices"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "ns_workspace_members_tenant_isolation" ON "ns_workspace_members" AS PERMISSIVE FOR ALL TO public USING ("ns_workspace_members"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK ("ns_workspace_members"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "ns_workspaces_tenant_isolation" ON "ns_workspaces" AS PERMISSIVE FOR ALL TO public USING ("ns_workspaces"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid) WITH CHECK ("ns_workspaces"."business_id" = nullif(current_setting('app.business_id', true), '')::uuid);