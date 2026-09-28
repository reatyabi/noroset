-- ============================================================================
-- Noroset 4-Zone Platform Bootstrap (Idempotent & Partition-Ready)
-- ============================================================================

-- 1. Required Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ----------------------------------------------------------------------------
-- 2. Recreate high-volume log tables as Native Partitioned Tables (if needed)
--    + Create mandatory DEFAULT partitions so INSERTs never fail.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  -- Convert norolink_logs to partitioned table if it doesn't exist or was created as a regular table ('r')
  IF to_regclass('public.norolink_logs') IS NOT NULL AND
     (SELECT relkind FROM pg_class WHERE oid = to_regclass('public.norolink_logs')) = 'r' THEN
    DROP TABLE public.norolink_logs CASCADE;
  END IF;

  IF to_regclass('public.norolink_logs') IS NULL AND to_regclass('public.tenants') IS NOT NULL AND to_regclass('public.norolink_endpoints') IS NOT NULL THEN
    CREATE TABLE public.norolink_logs (
      id UUID NOT NULL DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
      endpoint_id UUID NOT NULL REFERENCES public.norolink_endpoints(id) ON DELETE CASCADE,
      correlation_entity_id UUID,
      http_status INT,
      request_payload JSONB,
      response_payload JSONB,
      duration_ms INT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (id, created_at)
    ) PARTITION BY RANGE (created_at);
  END IF;

  IF to_regclass('public.norolink_logs') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public.norolink_logs_default
      PARTITION OF public.norolink_logs DEFAULT;
  END IF;

  -- Convert ai_audit_logs to partitioned table if it doesn't exist or was created as a regular table ('r')
  IF to_regclass('public.ai_audit_logs') IS NOT NULL AND
     (SELECT relkind FROM pg_class WHERE oid = to_regclass('public.ai_audit_logs')) = 'r' THEN
    DROP TABLE public.ai_audit_logs CASCADE;
  END IF;

  IF to_regclass('public.ai_audit_logs') IS NULL AND to_regclass('public.tenants') IS NOT NULL AND to_regclass('public.tenant_memberships') IS NOT NULL THEN
    CREATE TABLE public.ai_audit_logs (
      id UUID NOT NULL DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
      agent_membership_id UUID NOT NULL REFERENCES public.tenant_memberships(id),
      human_actor_id UUID REFERENCES public.tenant_memberships(id),
      execution_mode VARCHAR(30) NOT NULL,
      related_entity_id UUID,
      prompt_tokens INT NOT NULL DEFAULT 0,
      completion_tokens INT NOT NULL DEFAULT 0,
      confidence_score NUMERIC(4,3),
      human_review_status VARCHAR(30) DEFAULT 'AUTO_APPROVED',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (id, created_at)
    ) PARTITION BY RANGE (created_at);
  END IF;

  IF to_regclass('public.ai_audit_logs') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public.ai_audit_logs_default
      PARTITION OF public.ai_audit_logs DEFAULT;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. ENABLE & FORCE ROW LEVEL SECURITY + Tenant Isolation Policy on all 22 tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'tenant_memberships', 'core_strategic_goals', 'agent_module_triggers', 'background_jobs',
    'noroform_schemas', 'noroform_submissions', 'norodata_tables', 'norodata_records',
    'noroflow_definitions', 'noroflow_instances', 'noroflow_tasks',
    'norolink_endpoints', 'norolink_secrets', 'norolink_mappings', 'norolink_logs',
    'nororeport_dashboards', 'nororeport_rca_insights',
    'ai_tenant_settings', 'ai_knowledge_chunks', 'ai_feedback_memory', 'ai_tenant_glossary', 'ai_audit_logs'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);

      IF t = 'tenant_memberships' THEN
        -- Memberships must be resolvable by user_id before the tenant is known
        -- (login / session lookup), so allow tenant-scoped OR user-scoped access.
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I;', t);
        IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = t AND policyname = 'tenant_membership_policy'
        ) THEN
          EXECUTE format(
            'CREATE POLICY tenant_membership_policy ON public.%I USING (tenant_id = current_setting(''app.current_tenant'', true)::uuid OR user_id = current_setting(''app.current_user_id'', true)::uuid);',
            t
          );
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = t AND policyname = 'tenant_isolation_policy'
        ) THEN
          EXECUTE format(
            'CREATE POLICY tenant_isolation_policy ON public.%I USING (tenant_id = current_setting(''app.current_tenant'', true)::uuid);',
            t
          );
        END IF;
      END IF;
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Ensure HNSW Vector Indexes exist for pgvector tables
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.ai_knowledge_chunks') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_ai_knowledge_hnsw
      ON public.ai_knowledge_chunks USING hnsw (embedding vector_cosine_ops);
  END IF;

  IF to_regclass('public.ai_feedback_memory') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_ai_feedback_hnsw
      ON public.ai_feedback_memory USING hnsw (context_embedding vector_cosine_ops);
  END IF;
END $$;