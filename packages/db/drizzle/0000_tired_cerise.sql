CREATE TABLE "catalog_agent_blueprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(100) NOT NULL,
	"title" varchar(150) NOT NULL,
	"category" varchar(50) NOT NULL,
	"required_modules" jsonb DEFAULT '["NOROFORM"]'::jsonb NOT NULL,
	"bundled_schemas" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"base_system_prompt" text NOT NULL,
	"allowed_tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"default_permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" varchar(20) DEFAULT '1.0.0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_agent_blueprints_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "global_industry_patterns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"industry_category" varchar(80) NOT NULL,
	"pattern_type" varchar(50) NOT NULL,
	"structural_template" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255),
	"phone" varchar(20),
	"password_hash" text NOT NULL,
	"full_name" varchar(150) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_users_email_unique" UNIQUE("email"),
	CONSTRAINT "platform_users_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE "super_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" text NOT NULL,
	"full_name" varchar(150) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "super_admins_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_tenant_id" uuid,
	"name" varchar(150) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"active_modules" jsonb DEFAULT '["NOROFORM"]'::jsonb NOT NULL,
	"shadow_modules" jsonb DEFAULT '["NORODATA"]'::jsonb NOT NULL,
	"branding_tokens" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_slug_unique" UNIQUE("slug"),
	CONSTRAINT "tenants_status_check" CHECK ("tenants"."status" in ('ACTIVE', 'SUSPENDED', 'TRIAL'))
);
--> statement-breakpoint
CREATE TABLE "agent_module_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"agent_membership_id" uuid NOT NULL,
	"target_module" varchar(30) NOT NULL,
	"target_entity_id" uuid NOT NULL,
	"trigger_event" varchar(50) NOT NULL,
	"execution_mode" varchar(30) DEFAULT 'EMPLOYEE_BOUNDED' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_module_triggers_target_module_check" CHECK ("agent_module_triggers"."target_module" in ('NOROFORM', 'NORODATA', 'NOROFLOW', 'NOROLINK', 'NOROREPORT')),
	CONSTRAINT "agent_module_triggers_trigger_event_check" CHECK ("agent_module_triggers"."trigger_event" in ('ON_CAPTURE', 'ON_RECORD_MUTATE', 'ON_STAGE_ENTER', 'ON_KPI_DRIFT')),
	CONSTRAINT "agent_module_triggers_execution_mode_check" CHECK ("agent_module_triggers"."execution_mode" in ('EMPLOYEE_BOUNDED', 'WORKFLOW_HANDOFF'))
);
--> statement-breakpoint
ALTER TABLE "agent_module_triggers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "background_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"triggered_by_membership_id" uuid,
	"job_type" varchar(50) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"last_error" text,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "background_jobs_status_check" CHECK ("background_jobs"."status" in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'))
);
--> statement-breakpoint
ALTER TABLE "background_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_strategic_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_membership_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"metric_unit" varchar(50) NOT NULL,
	"target_value" numeric NOT NULL,
	"current_value" numeric DEFAULT '0' NOT NULL,
	"evaluation_query_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"status" varchar(20) DEFAULT 'ON_TRACK' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_strategic_goals_status_check" CHECK ("core_strategic_goals"."status" in ('ON_TRACK', 'AT_RISK', 'OFF_TRACK', 'ACHIEVED'))
);
--> statement-breakpoint
ALTER TABLE "core_strategic_goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"member_type" varchar(20) NOT NULL,
	"user_id" uuid,
	"agent_blueprint_id" uuid,
	"display_name" varchar(150) NOT NULL,
	"role_name" varchar(50) NOT NULL,
	"permissions" jsonb DEFAULT '{"scopes":["*"],"modules":{},"data_sensitivity_clearance":"INTERNAL"}'::jsonb NOT NULL,
	"agent_config" jsonb,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_memberships_member_type_check" CHECK ("tenant_memberships"."member_type" in ('HUMAN', 'AI_AGENT')),
	CONSTRAINT "tenant_memberships_status_check" CHECK ("tenant_memberships"."status" in ('ACTIVE', 'PAUSED', 'REVOKED')),
	CONSTRAINT "chk_unified_member_identity" CHECK (("tenant_memberships"."member_type" = 'HUMAN' and "tenant_memberships"."user_id" is not null and "tenant_memberships"."agent_blueprint_id" is null) or ("tenant_memberships"."member_type" = 'AI_AGENT' and "tenant_memberships"."agent_blueprint_id" is not null and "tenant_memberships"."user_id" is null))
);
--> statement-breakpoint
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norodata_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"table_id" uuid NOT NULL,
	"updated_by_membership_id" uuid,
	"source_submission_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "norodata_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norodata_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"columns_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"views_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_shadow" boolean DEFAULT false NOT NULL,
	"visibility_scope" varchar(50) DEFAULT '*' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "norodata_tables" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "noroflow_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"aligned_goal_id" uuid,
	"title" varchar(200) NOT NULL,
	"nodes_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sla_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "noroflow_definitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "noroflow_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"flow_definition_id" uuid NOT NULL,
	"initiated_by_membership_id" uuid,
	"primary_record_id" uuid,
	"source_submission_id" uuid,
	"current_stage_key" varchar(100) NOT NULL,
	"status" varchar(30) DEFAULT 'RUNNING' NOT NULL,
	"context_state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "noroflow_instances_status_check" CHECK ("noroflow_instances"."status" in ('RUNNING', 'COMPLETED', 'REJECTED', 'SLA_BREACHED'))
);
--> statement-breakpoint
ALTER TABLE "noroflow_instances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "noroflow_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"instance_id" uuid NOT NULL,
	"stage_key" varchar(100) NOT NULL,
	"assignee_membership_id" uuid NOT NULL,
	"stage_form_id" uuid,
	"status" varchar(30) DEFAULT 'PENDING' NOT NULL,
	"confidence_score" numeric(4, 3),
	"reasoning_summary" text,
	"decision_payload" jsonb,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "noroflow_tasks_status_check" CHECK ("noroflow_tasks"."status" in ('PENDING', 'IN_PROGRESS', 'NEEDS_HUMAN_REVIEW', 'APPROVED', 'REJECTED'))
);
--> statement-breakpoint
ALTER TABLE "noroflow_tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "noroform_schemas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_by_membership_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"fields_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation_rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"multimodal_config" jsonb DEFAULT '{"voice_enabled":false,"ocr_enabled":false}'::jsonb NOT NULL,
	"linked_table_id" uuid,
	"linked_flow_id" uuid,
	"status" varchar(20) DEFAULT 'PUBLISHED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "noroform_schemas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "noroform_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"schema_id" uuid NOT NULL,
	"submitted_by_membership_id" uuid,
	"submission_payload" jsonb NOT NULL,
	"capture_channel" varchar(20) DEFAULT 'WEB' NOT NULL,
	"created_record_id" uuid,
	"spawned_flow_instance_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "noroform_submissions_capture_channel_check" CHECK ("noroform_submissions"."capture_channel" in ('WEB', 'VOICE_AI', 'VISION_OCR', 'API'))
);
--> statement-breakpoint
ALTER TABLE "noroform_submissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norolink_endpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"protocol_type" varchar(30) NOT NULL,
	"base_url" text NOT NULL,
	"connection_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "norolink_endpoints_protocol_type_check" CHECK ("norolink_endpoints"."protocol_type" in ('REST_API', 'WEBHOOK', 'MCP_SERVER', 'IRAN_ACCOUNTING'))
);
--> statement-breakpoint
ALTER TABLE "norolink_endpoints" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norolink_logs" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"correlation_entity_id" uuid,
	"http_status" integer,
	"request_payload" jsonb,
	"response_payload" jsonb,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "norolink_logs_id_created_at_pk" PRIMARY KEY("id","created_at")
);
--> statement-breakpoint
ALTER TABLE "norolink_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norolink_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"source_module" varchar(30) NOT NULL,
	"source_entity_id" uuid NOT NULL,
	"mapping_rules" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "norolink_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "norolink_secrets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"secret_key_name" varchar(100) NOT NULL,
	"encrypted_value" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "norolink_secrets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "nororeport_dashboards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"strategic_goal_id" uuid,
	"title" varchar(200) NOT NULL,
	"widgets_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nororeport_dashboards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "nororeport_rca_insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"strategic_goal_id" uuid NOT NULL,
	"agent_membership_id" uuid NOT NULL,
	"bottleneck_module" varchar(30) NOT NULL,
	"bottleneck_entity_id" uuid NOT NULL,
	"finding_summary" text NOT NULL,
	"suggested_action_payload" jsonb NOT NULL,
	"is_applied" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nororeport_rca_insights" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_audit_logs" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"agent_membership_id" uuid NOT NULL,
	"human_actor_id" uuid,
	"execution_mode" varchar(30) NOT NULL,
	"related_entity_id" uuid,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"confidence_score" numeric(4, 3),
	"human_review_status" varchar(30) DEFAULT 'AUTO_APPROVED',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_audit_logs_id_created_at_pk" PRIMARY KEY("id","created_at")
);
--> statement-breakpoint
ALTER TABLE "ai_audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_feedback_memory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"agent_membership_id" uuid NOT NULL,
	"corrected_by_membership_id" uuid NOT NULL,
	"target_module" varchar(30) NOT NULL,
	"source_entity_id" uuid,
	"input_context_summary" text NOT NULL,
	"ai_original_output" jsonb NOT NULL,
	"human_corrected_output" jsonb NOT NULL,
	"extracted_rule" text NOT NULL,
	"context_embedding" vector(1536) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_feedback_memory" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_knowledge_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"source_module" varchar(30) NOT NULL,
	"source_entity_id" uuid,
	"visibility_scope" varchar(50) DEFAULT '*' NOT NULL,
	"content_text" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"embedding" vector(1536) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_knowledge_chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_tenant_glossary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"term" varchar(120) NOT NULL,
	"organizational_definition" text NOT NULL,
	"module_context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_tenant_glossary_tenant_term_unique" UNIQUE("tenant_id","term")
);
--> statement-breakpoint
ALTER TABLE "ai_tenant_glossary" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ai_tenant_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"ai_execution_mode" varchar(30) DEFAULT 'CLOUD_STANDARD' NOT NULL,
	"local_llm_endpoint" text,
	"encrypted_byok_key" "bytea",
	"pii_redaction_rules" jsonb DEFAULT '["NATIONAL_ID","IBAN","PHONE"]'::jsonb NOT NULL,
	"monthly_token_limit" bigint DEFAULT 1000000 NOT NULL,
	"tokens_used_this_month" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_tenant_settings_tenant_id_unique" UNIQUE("tenant_id"),
	CONSTRAINT "ai_tenant_settings_ai_execution_mode_check" CHECK ("ai_tenant_settings"."ai_execution_mode" in ('CLOUD_STANDARD', 'CLOUD_MASKED', 'LOCAL_ON_PREMISE'))
);
--> statement-breakpoint
ALTER TABLE "ai_tenant_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_parent_tenant_id_tenants_id_fk" FOREIGN KEY ("parent_tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_module_triggers" ADD CONSTRAINT "agent_module_triggers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_module_triggers" ADD CONSTRAINT "agent_module_triggers_agent_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("agent_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "background_jobs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "background_jobs_triggered_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("triggered_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_strategic_goals" ADD CONSTRAINT "core_strategic_goals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_strategic_goals" ADD CONSTRAINT "core_strategic_goals_owner_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("owner_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_id_platform_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."platform_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_agent_blueprint_id_catalog_agent_blueprints_id_fk" FOREIGN KEY ("agent_blueprint_id") REFERENCES "public"."catalog_agent_blueprints"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norodata_records" ADD CONSTRAINT "norodata_records_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norodata_records" ADD CONSTRAINT "norodata_records_table_id_norodata_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."norodata_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norodata_records" ADD CONSTRAINT "norodata_records_updated_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("updated_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norodata_tables" ADD CONSTRAINT "norodata_tables_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norodata_tables" ADD CONSTRAINT "norodata_tables_created_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_definitions" ADD CONSTRAINT "noroflow_definitions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_definitions" ADD CONSTRAINT "noroflow_definitions_aligned_goal_id_core_strategic_goals_id_fk" FOREIGN KEY ("aligned_goal_id") REFERENCES "public"."core_strategic_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_instances" ADD CONSTRAINT "noroflow_instances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_instances" ADD CONSTRAINT "noroflow_instances_flow_definition_id_noroflow_definitions_id_fk" FOREIGN KEY ("flow_definition_id") REFERENCES "public"."noroflow_definitions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_instances" ADD CONSTRAINT "noroflow_instances_initiated_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("initiated_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_tasks" ADD CONSTRAINT "noroflow_tasks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_tasks" ADD CONSTRAINT "noroflow_tasks_instance_id_noroflow_instances_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."noroflow_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroflow_tasks" ADD CONSTRAINT "noroflow_tasks_assignee_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("assignee_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroform_schemas" ADD CONSTRAINT "noroform_schemas_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroform_schemas" ADD CONSTRAINT "noroform_schemas_created_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroform_submissions" ADD CONSTRAINT "noroform_submissions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroform_submissions" ADD CONSTRAINT "noroform_submissions_schema_id_noroform_schemas_id_fk" FOREIGN KEY ("schema_id") REFERENCES "public"."noroform_schemas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noroform_submissions" ADD CONSTRAINT "noroform_submissions_submitted_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("submitted_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_endpoints" ADD CONSTRAINT "norolink_endpoints_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_logs" ADD CONSTRAINT "norolink_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_logs" ADD CONSTRAINT "norolink_logs_endpoint_id_norolink_endpoints_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."norolink_endpoints"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_mappings" ADD CONSTRAINT "norolink_mappings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_mappings" ADD CONSTRAINT "norolink_mappings_endpoint_id_norolink_endpoints_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."norolink_endpoints"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_secrets" ADD CONSTRAINT "norolink_secrets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "norolink_secrets" ADD CONSTRAINT "norolink_secrets_endpoint_id_norolink_endpoints_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."norolink_endpoints"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nororeport_dashboards" ADD CONSTRAINT "nororeport_dashboards_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nororeport_dashboards" ADD CONSTRAINT "nororeport_dashboards_strategic_goal_id_core_strategic_goals_id_fk" FOREIGN KEY ("strategic_goal_id") REFERENCES "public"."core_strategic_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nororeport_rca_insights" ADD CONSTRAINT "nororeport_rca_insights_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nororeport_rca_insights" ADD CONSTRAINT "nororeport_rca_insights_strategic_goal_id_core_strategic_goals_id_fk" FOREIGN KEY ("strategic_goal_id") REFERENCES "public"."core_strategic_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nororeport_rca_insights" ADD CONSTRAINT "nororeport_rca_insights_agent_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("agent_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_agent_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("agent_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_human_actor_id_tenant_memberships_id_fk" FOREIGN KEY ("human_actor_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_feedback_memory" ADD CONSTRAINT "ai_feedback_memory_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_feedback_memory" ADD CONSTRAINT "ai_feedback_memory_agent_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("agent_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_feedback_memory" ADD CONSTRAINT "ai_feedback_memory_corrected_by_membership_id_tenant_memberships_id_fk" FOREIGN KEY ("corrected_by_membership_id") REFERENCES "public"."tenant_memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_knowledge_chunks" ADD CONSTRAINT "ai_knowledge_chunks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_tenant_glossary" ADD CONSTRAINT "ai_tenant_glossary_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_tenant_settings" ADD CONSTRAINT "ai_tenant_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_tenants_parent" ON "tenants" USING btree ("parent_tenant_id");--> statement-breakpoint
CREATE INDEX "idx_triggers_lookup" ON "agent_module_triggers" USING btree ("tenant_id","target_module","target_entity_id");--> statement-breakpoint
CREATE INDEX "idx_jobs_poll" ON "background_jobs" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "idx_memberships_tenant" ON "tenant_memberships" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "idx_memberships_permissions_gin" ON "tenant_memberships" USING gin ("permissions");--> statement-breakpoint
CREATE INDEX "idx_records_table_tenant" ON "norodata_records" USING btree ("tenant_id","table_id");--> statement-breakpoint
CREATE INDEX "idx_records_data_gin" ON "norodata_records" USING gin ("data");--> statement-breakpoint
CREATE INDEX "idx_tasks_assignee" ON "noroflow_tasks" USING btree ("tenant_id","assignee_membership_id","status");--> statement-breakpoint
CREATE INDEX "idx_ai_feedback_hnsw" ON "ai_feedback_memory" USING hnsw ("context_embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "idx_ai_knowledge_hnsw" ON "ai_knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "agent_module_triggers" AS PERMISSIVE FOR ALL TO public USING ("agent_module_triggers"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("agent_module_triggers"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "background_jobs" AS PERMISSIVE FOR ALL TO public USING ("background_jobs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("background_jobs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "core_strategic_goals" AS PERMISSIVE FOR ALL TO public USING ("core_strategic_goals"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("core_strategic_goals"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_membership_policy" ON "tenant_memberships" AS PERMISSIVE FOR ALL TO public USING ("tenant_memberships"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid or "tenant_memberships"."user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid) WITH CHECK ("tenant_memberships"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid or "tenant_memberships"."user_id" = nullif(current_setting('app.current_user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norodata_records" AS PERMISSIVE FOR ALL TO public USING ("norodata_records"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norodata_records"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norodata_tables" AS PERMISSIVE FOR ALL TO public USING ("norodata_tables"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norodata_tables"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "noroflow_definitions" AS PERMISSIVE FOR ALL TO public USING ("noroflow_definitions"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("noroflow_definitions"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "noroflow_instances" AS PERMISSIVE FOR ALL TO public USING ("noroflow_instances"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("noroflow_instances"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "noroflow_tasks" AS PERMISSIVE FOR ALL TO public USING ("noroflow_tasks"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("noroflow_tasks"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "noroform_schemas" AS PERMISSIVE FOR ALL TO public USING ("noroform_schemas"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("noroform_schemas"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "noroform_submissions" AS PERMISSIVE FOR ALL TO public USING ("noroform_submissions"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("noroform_submissions"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norolink_endpoints" AS PERMISSIVE FOR ALL TO public USING ("norolink_endpoints"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norolink_endpoints"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norolink_logs" AS PERMISSIVE FOR ALL TO public USING ("norolink_logs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norolink_logs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norolink_mappings" AS PERMISSIVE FOR ALL TO public USING ("norolink_mappings"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norolink_mappings"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "norolink_secrets" AS PERMISSIVE FOR ALL TO public USING ("norolink_secrets"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("norolink_secrets"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "nororeport_dashboards" AS PERMISSIVE FOR ALL TO public USING ("nororeport_dashboards"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("nororeport_dashboards"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "nororeport_rca_insights" AS PERMISSIVE FOR ALL TO public USING ("nororeport_rca_insights"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("nororeport_rca_insights"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "ai_audit_logs" AS PERMISSIVE FOR ALL TO public USING ("ai_audit_logs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("ai_audit_logs"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "ai_feedback_memory" AS PERMISSIVE FOR ALL TO public USING ("ai_feedback_memory"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("ai_feedback_memory"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "ai_knowledge_chunks" AS PERMISSIVE FOR ALL TO public USING ("ai_knowledge_chunks"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("ai_knowledge_chunks"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "ai_tenant_glossary" AS PERMISSIVE FOR ALL TO public USING ("ai_tenant_glossary"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("ai_tenant_glossary"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation_policy" ON "ai_tenant_settings" AS PERMISSIVE FOR ALL TO public USING ("ai_tenant_settings"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK ("ai_tenant_settings"."tenant_id" = nullif(current_setting('app.current_tenant', true), '')::uuid);