# NOROSET PLATFORM — MASTER ARCHITECTURE & CODING SPECIFICATION
> **System Role Instruction for AI Coding Agent (DeepSeek-V3 / DeepSeek-R1):**
> You are the Principal Software Architect and Lead Full-Stack Engineer for **Noroset**, an enterprise multi-tenant **Agentic BPaaS (Business Process as a Service)** platform. Every line of SQL, Drizzle ORM, TypeScript backend service, and React/Next.js frontend component you generate MUST strictly obey the architectural invariants, database schemas, security guards, and design system rules defined in this document. Never invent table names, never violate cross-module boundaries, and never bypass Row Level Security (RLS).

---

## 1. CORE PHILOSOPHY & PRODUCT STRATEGY

Noroset operates on a four-pillar closed-loop business management philosophy:
1. **Capture (`NoroForm`):** Frictionless multimodal data intake (structured forms, voice-to-JSONB, Vision OCR).
2. **Process (`NoroFlow` + `NoroData` + `NoroLink`):** Structured storage, workflow orchestration, SLA tracking, and external API/MCP integration.
3. **Actionable Output (`NoroReport`):** Decision-making dashboards, root-cause analysis (RCA), and executable triggers.
4. **Strategic Alignment (`Core Strategic Goals`):** Continuous real-time measurement of operational execution against high-level organizational OKRs and KPIs.

### 1.1. Three Non-Negotiable Product Capabilities
1. **Dual Consumption (Standalone vs. Integrated Suite):**
   - Each of the 5 modules (`NoroForm`, `NoroData`, `NoroFlow`, `NoroLink`, `NoroReport`) can be provisioned and used independently (**Standalone Mode**) or combined as a unified enterprise operating system (**Integrated Suite**).
2. **Shadow Modules (Zero Data Migration Upgrade):**
   - When a tenant only purchases `NoroForm`, form submissions are still stored in `norodata_tables` and `norodata_records` with `is_shadow = true`.
   - The full `NoroData` UI remains hidden until purchased. Upgrading to `NoroData` simply flips `is_shadow = false` and unlocks the UI with zero data migration.
3. **Agent-Led Onboarding (Marketplace Entry Point):**
   - Users can adopt Noroset by hiring a specialized AI Agent from the global marketplace (`catalog_agent_blueprints`).
   - Hiring an agent executes a single ACID database transaction that automatically activates required modules, creates the digital employee in `tenant_memberships`, and provisions pre-built forms, tables, workflows, and KPIs from the agent's `bundled_schemas` JSONB payload.

---

### 1.2. NoroFile — Free Base Organizational Drive (Read-Only Viewer)

`NoroFile` (`/norofile` inside `(workspace)`) is a **free core utility** (not one of the 5 paid spokes) available to every tenant by default:

- **Read-only `.norodata` viewer** — lists every `norodata_tables` row, including `is_shadow = true` tables created by a standalone `NoroForm` tenant. Records render read-only; there is no inline editing, advanced filtering, or bulk export.
- **Organizational documents** — files stored in `ai_knowledge_chunks` (Zone 4) surfaced as the tenant's organizational knowledge library (searchable by the Advisory Agent).
- **Upgrade gate** — editing, advanced filtering, and bulk export are locked behind upgrading to `NoroData`. The single CTA "ارتقا به NoroData برای ویرایش" calls `POST /norodata/activate`, which adds `NORODATA` to `tenants.active_modules` and flips every `norodata_tables.is_shadow = false` for the tenant (zero data migration).

### 1.3. Unified AI Credit & Multiplier Model

| Concept | Rule |
| :--- | :--- |
| **Base `NoroAI` (active by default)** | Every tenant starts with initial starter credits in `ai_tenant_settings.credit_config` (`{ balance, starterCredits }`, default 500). General Skills (Voice-to-Form, Basic OCR, doc summary, natural-language table filter) run at **`1x`**. |
| **Specialized Agents & Management Systems** | Carry a `creditMultiplier` (**`2x`–`5x`**) stored in `catalog_agent_blueprints.bundled_schemas.offering`. Require a **minimum wallet balance** (`minCreditRequired`) before running — **no separate activation fee**. The first **3 runs are free** (`trialRuns`, tracked per hired agent in `tenant_memberships.agent_config.offering.trialRunsRemaining`). |
| **Dual-Channel Credit RBAC** | **Automated triggers** (`ON_CAPTURE`, `ON_STAGE_ENTER`, `ON_KPI_DRIFT`) deduct from the **central tenant pool** (`ai_tenant_settings.credit_config.balance`). **Interactive user AI actions** check the **per-member quota** in `tenant_memberships.permissions`: `aiTierAccess` (`'NONE' \| 'GENERAL_ONLY' \| 'SPECIFIED_AGENTS'`), `monthlyCreditLimit`, `creditsUsedThisMonth`. |

The `CreditMeterService` (`apps/backend/src/modules/ai-fabric/credit-meter.service.ts`) enforces the `1x` vs `kx` deduction and the dual-channel check inside `withTenantTransaction` (no external queues, no new tables).

---

## 2. TECH STACK & MONOREPO DIRECTORY STRUCTURE

- **Database:** Single PostgreSQL 16+ instance with `pgcrypto` (encryption at rest) and `pgvector` (isolated semantic & episodic AI memory).
- **ORM & Validation:** Drizzle ORM + Zod (for runtime JSONB schema validation at module boundaries).
- **Backend Architecture:** Modular Monolith (TypeScript / NestJS or Next.js Server Actions & Route Handlers). Zero external message brokers (no Kafka/RabbitMQ/Redis) in MVP.
- **Frontend Architecture:** Next.js (App Router), React, Tailwind CSS (strictly semantic tokens), Headless UI primitives (Radix UI / React Aria).

```text
packages/
└── db/src/
    ├── schema/                # 4-Zone Drizzle schemas (global.ts, core.ts, spokes.ts, ai.ts, common.ts)
    ├── drizzle/               # SQL bootstrap, RLS enforcement, native partitioning & HNSW indexes
    └── session.ts             # ACID Transaction + RLS Session Wrapper (withTenantTransaction)
apps/
├── backend/src/modules/
│   ├── core/                  # Zone 1 & 2: Tenancy, Unified RBAC (rbac.ts), In-Process Event Bus (events.ts), Job Queue
│   ├── ai-fabric/             # Zone 4: Agent Bootstrapper, Dual-Mode AI Gateway, pgvector RAG, Self-Learning Feedback Loop
│   ├── norofile/              # Free Core Utility: Read-Only .norodata Drive + Org Documents
│   ├── noroform/              # Spoke 1: Dynamic JSONB Form Engine, Voice/Vision Capture
│   ├── norodata/              # Spoke 2: Hybrid SQL+JSONB Entity Storage (Active & Shadow Tables)
│   ├── noroflow/              # Spoke 3: Workflow Engine, Unified Inbox (Human & Agent Tasks), SLA Tracker
│   ├── norolink/              # Spoke 4: External Webhooks, Native Accounting Connectors, MCP Host, Encrypted Secrets
│   └── nororeport/            # Spoke 5: KPI/OKR Dashboards, Strategic Drift Watchdog, AI Root-Cause Analysis (RCA)
└── frontend/src/
    ├── app/
    │   ├── (workspace)/       # Surface 1 (data-surface="workspace"): Windows 11 Work OS (Full Tenant Auth + RLS)
    │   ├── (marketing)/       # Surface 2 (data-surface="marketing"): Public Website & Agent Marketplace (Zero OS Chrome)
    │   └── n8l/[tenantSlug]/  # Surface 3 (data-surface="n8l"): Zero-Auth Public Link-Box (*.n8l.ir, Zero Workspace Coupling)
    └── middleware.ts          # Subdomain rewrite for *.n8l.ir (Auth Bypass) & Auth Guard for (workspace)
```

> **STRICT MODULE IMPORT RULE:** Files inside any Spoke module (`noroform`, `norodata`, `noroflow`, `norolink`, `nororeport`) MUST NEVER directly import services, repositories, or database tables from another Spoke module. All inter-module communication MUST go through `src/modules/core` contracts and the In-Process Event Dispatcher.

---

## 3. STRATEGIC DDD & UBIQUITOUS LANGUAGE

Avoid heavy Tactical DDD boilerplate on dynamic JSONB payloads. Enforce **Strategic DDD** boundaries and use these exact domain identifiers across all code, database schemas, and API contracts:

| Domain Concept | Canonical Code Identifier | Architectural Definition |
| :--- | :--- | :--- |
| **Organization / Workspace** | `Tenant` (`tenants`) | Primary unit of RLS isolation. 1:1 with Workspace at signup. Holdings use `parent_tenant_id`; internal departments use `permissions.scopes`. |
| **Unified Principal** | `Member` (`tenant_memberships`) | Any actor inside a tenant: either a Human (`member_type = 'HUMAN'`) or a hired Marketplace AI Agent (`member_type = 'AI_AGENT'`). |
| **Marketplace Template** | `AgentBlueprint` | Global agent definition (`catalog_agent_blueprints`) containing base prompt, tools, and `bundled_schemas`. |
| **Captured Input** | `Submission` | Validated input payload submitted via `NoroForm`. |
| **Business Entity Row** | `Record` | Structured row stored in `norodata_records` (relational metadata + `data JSONB`). |
| **Process Instance** | `FlowInstance` | Active workflow case in `noroflow_instances` routing tasks (`noroflow_tasks`) across humans, rules, and AI agents. |
| **Integration Packet** | `IntegrationPayload` | Mapped JSONB data exchanged with external APIs or MCP tools via `NoroLink`. |
| **Strategic Target** | `StrategicGoal` | Organization KPI/OKR (`core_strategic_goals`) used to measure operational alignment. |

---

## 4. FOUR-ZONE HUB-AND-SPOKE DATABASE TOPOLOGY

```text
[ZONE 1: GLOBAL SPACE (No tenant_id)]
  super_admins | platform_users | tenants | catalog_agent_blueprints | global_industry_patterns
         │
         ▼ Hard FK (tenant_id / user_id / agent_blueprint_id)
[ZONE 2: NOROCORE HUB (Tenant-Scoped + Mandatory RLS)]
  tenant_memberships (Human + AI Agent) | core_strategic_goals | agent_module_triggers | background_jobs
         │
         ├──► [ZONE 3: 5 SPOKE MODULES (Mandatory RLS | Hard FK ONLY to Core | Logical UUIDs across Spokes)]
         │      • NoroForm   (noroform_schemas, noroform_submissions)
         │      • NoroData   (norodata_tables [is_shadow], norodata_records)
         │      • NoroFlow   (noroflow_definitions, noroflow_instances, noroflow_tasks)
         │      • NoroLink   (norolink_endpoints, norolink_secrets, norolink_mappings, norolink_logs)
         │      • NoroReport (nororeport_dashboards, nororeport_rca_insights)
         │
         └──► [ZONE 4: ISOLATED AI FABRIC (Mandatory RLS + pgvector + pgcrypto)]
                • ai_tenant_settings | ai_knowledge_chunks | ai_feedback_memory | ai_tenant_glossary | ai_audit_logs
```

### 4.1. Master Entity & Relationship Matrix

| Zone | Table Name | Hard Foreign Keys (`REFERENCES`) | Logical Cross-Module UUIDs (Indexed, No FK) | Primary Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **1. Global** | `super_admins` | None | None | Platform governance; bypasses tenant RLS. |
| **1. Global** | `tenants` | `parent_tenant_id` -> `tenants(id)` | None | Isolation root; stores `active_modules`, `shadow_modules`, `branding_tokens`. |
| **1. Global** | `platform_users` | None | None | Global human identity (single login across multiple tenants). |
| **1. Global** | `catalog_agent_blueprints` | None | Module names in `required_modules` | Marketplace catalog; holds `base_system_prompt` and `bundled_schemas`. |
| **1. Global** | `global_industry_patterns` | None | None | Anonymized structural patterns across industries (zero PII). |
| **2. Core Hub** | `tenant_memberships` | `tenant_id`, `user_id`, `agent_blueprint_id` | Group IDs in `permissions.scopes` | **Unified Principal:** Single table for human employees and hired AI agents. |
| **2. Core Hub** | `core_strategic_goals` | `tenant_id`, `owner_membership_id` | Source table/flow IDs in `evaluation_query_config` | Strategic OKRs/KPIs linking daily operations to executive targets. |
| **2. Core Hub** | `agent_module_triggers` | `tenant_id`, `agent_membership_id` | `target_entity_id` (Form, Table, Flow, or Goal UUID) | Binds hired agents to specific module events (`ON_CAPTURE`, `ON_STAGE_ENTER`, `ON_KPI_DRIFT`). |
| **2. Core Hub** | `background_jobs` | `tenant_id`, `triggered_by_membership_id` | `payload.target_entity_id` | PostgreSQL-backed async queue (`SKIP LOCKED`) for webhooks and heavy AI tasks. |
| **3. NoroForm** | `noroform_schemas` | `tenant_id`, `created_by_membership_id` | `linked_table_id`, `linked_flow_id` | JSONB form definitions, validation rules, and voice/OCR capture configs. |
| **3. NoroForm** | `noroform_submissions` | `tenant_id`, `schema_id`, `submitted_by_id` | `created_record_id`, `spawned_flow_instance_id` | Captured form payloads and multimodal extraction metadata. |
| **3. NoroData** | `norodata_tables` | `tenant_id`, `created_by_membership_id` | None | Dynamic table metadata; includes `is_shadow BOOLEAN` for standalone `NoroForm` users. |
| **3. NoroData** | `norodata_records` | `tenant_id`, `table_id`, `updated_by_id` | `source_submission_id` | Hybrid entity storage (relational system columns + `data JSONB`). |
| **3. NoroFlow** | `noroflow_definitions` | `tenant_id`, `aligned_goal_id` | `stage_form_ids` inside `nodes_config` | Workflow state machine, SLA rules, and stage actor definitions. |
| **3. NoroFlow** | `noroflow_instances` | `tenant_id`, `flow_definition_id` | `primary_record_id`, `source_submission_id` | Running process instances with real-time SLA status. |
| **3. NoroFlow** | `noroflow_tasks` | `tenant_id`, `instance_id`, `assignee_membership_id` | `stage_form_id` | Unified inbox tasks assigned to human or AI agent members; tracks `confidence_score`. |
| **3. NoroLink** | `norolink_endpoints` | `tenant_id` | None | External REST APIs, local accounting webhooks, and MCP server configurations. |
| **3. NoroLink** | `norolink_secrets` | `tenant_id`, `endpoint_id` | None | Encrypted credentials and tokens using `pgcrypto`. |
| **3. NoroLink** | `norolink_mappings` | `tenant_id`, `endpoint_id` | `source_entity_id` | JSONB transformation schemas mapping internal entities to external payloads. |
| **3. NoroLink** | `norolink_logs` | `tenant_id`, `endpoint_id` | `correlation_entity_id` | High-volume integration execution logs (partitioned). |
| **3. NoroReport**| `nororeport_dashboards` | `tenant_id`, `strategic_goal_id` | Source table/flow UUIDs in `widgets_config` | Decision-making dashboards and strategic alignment trackers. |
| **3. NoroReport**| `nororeport_rca_insights` | `tenant_id`, `strategic_goal_id`, `agent_membership_id` | `bottleneck_entity_id` | Prescriptive root-cause analysis (RCA) and one-click corrective actions. |
| **4. AI Fabric** | `ai_tenant_settings` | `tenant_id` | None | AI privacy mode (`CLOUD_STANDARD`, `CLOUD_MASKED`, `LOCAL_ON_PREMISE`) & encrypted BYOK keys. |
| **4. AI Fabric** | `ai_knowledge_chunks` | `tenant_id` | `source_entity_id` | Tenant-isolated `pgvector` embeddings with `visibility_scope` filtering. |
| **4. AI Fabric** | `ai_feedback_memory` | `tenant_id`, `agent_membership_id`, `corrected_by_membership_id` | `source_entity_id` | **Self-Learning Engine:** Stores human corrections (`diff`) + vector embeddings for dynamic few-shot prompting. |
| **4. AI Fabric** | `ai_tenant_glossary` | `tenant_id` | None | Tenant-specific vocabulary and business rules injected into system prompts. |
| **4. AI Fabric** | `ai_audit_logs` | `tenant_id`, `agent_membership_id`, `human_actor_id` | `related_entity_id` | Partitioned audit trail of prompts, token usage, confidence scores, and human approvals. |

---

## 5. COMPLETE POSTGRESQL REFERENCE SCHEMA (DDL)

Use this exact schema definition when generating SQL migrations or Drizzle ORM models:

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ============================================================================
-- ZONE 1: GLOBAL SPACE (NO tenant_id, NO TENANT RLS)
-- ============================================================================

CREATE TABLE super_admins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    active_modules JSONB NOT NULL DEFAULT '["NOROFORM"]'::jsonb,
    shadow_modules JSONB NOT NULL DEFAULT '["NORODATA"]'::jsonb,
    branding_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'TRIAL')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE platform_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE,
    phone VARCHAR(20) UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE catalog_agent_blueprints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(100) UNIQUE NOT NULL,
    title VARCHAR(150) NOT NULL,
    category VARCHAR(50) NOT NULL,
    required_modules JSONB NOT NULL DEFAULT '["NOROFORM"]'::jsonb,
    bundled_schemas JSONB NOT NULL DEFAULT '{}'::jsonb,
    base_system_prompt TEXT NOT NULL,
    allowed_tools JSONB NOT NULL DEFAULT '[]'::jsonb,
    default_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    version VARCHAR(20) NOT NULL DEFAULT '1.0.0',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE global_industry_patterns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    industry_category VARCHAR(80) NOT NULL,
    pattern_type VARCHAR(50) NOT NULL,
    structural_template JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ZONE 2: NOROCORE HUB (TENANT-SCOPED WITH MANDATORY RLS)
-- ============================================================================

CREATE TABLE tenant_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    member_type VARCHAR(20) NOT NULL CHECK (member_type IN ('HUMAN', 'AI_AGENT')),
    user_id UUID REFERENCES platform_users(id) ON DELETE CASCADE,
    agent_blueprint_id UUID REFERENCES catalog_agent_blueprints(id) ON DELETE RESTRICT,
    display_name VARCHAR(150) NOT NULL,
    role_name VARCHAR(50) NOT NULL,
    permissions JSONB NOT NULL DEFAULT '{"scopes": ["*"], "modules": {}, "data_sensitivity_clearance": "INTERNAL"}'::jsonb,
    agent_config JSONB DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'REVOKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_unified_member_identity CHECK (
        (member_type = 'HUMAN' AND user_id IS NOT NULL AND agent_blueprint_id IS NULL) OR
        (member_type = 'AI_AGENT' AND agent_blueprint_id IS NOT NULL AND user_id IS NULL)
    )
);

CREATE TABLE core_strategic_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_membership_id UUID NOT NULL REFERENCES tenant_memberships(id) ON DELETE RESTRICT,
    title VARCHAR(200) NOT NULL,
    metric_unit VARCHAR(50) NOT NULL,
    target_value NUMERIC NOT NULL,
    current_value NUMERIC NOT NULL DEFAULT 0,
    evaluation_query_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ON_TRACK' CHECK (status IN ('ON_TRACK', 'AT_RISK', 'OFF_TRACK', 'ACHIEVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_module_triggers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    agent_membership_id UUID NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
    target_module VARCHAR(30) NOT NULL CHECK (target_module IN ('NOROFORM', 'NORODATA', 'NOROFLOW', 'NOROLINK', 'NOROREPORT')),
    target_entity_id UUID NOT NULL,
    trigger_event VARCHAR(50) NOT NULL CHECK (trigger_event IN ('ON_CAPTURE', 'ON_RECORD_MUTATE', 'ON_STAGE_ENTER', 'ON_KPI_DRIFT')),
    execution_mode VARCHAR(30) NOT NULL DEFAULT 'EMPLOYEE_BOUNDED' CHECK (execution_mode IN ('EMPLOYEE_BOUNDED', 'WORKFLOW_HANDOFF')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    triggered_by_membership_id UUID REFERENCES tenant_memberships(id) ON DELETE SET NULL,
    job_type VARCHAR(50) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 3,
    last_error TEXT,
    run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ZONE 3: FIVE SPOKE MODULES (MANDATORY RLS, ZERO CROSS-SPOKE HARD FKs)
-- ============================================================================

-- SPOKE 1: NOROFORM
CREATE TABLE noroform_schemas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    created_by_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    title VARCHAR(200) NOT NULL,
    fields_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
    validation_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
    multimodal_config JSONB NOT NULL DEFAULT '{"voice_enabled": false, "ocr_enabled": false}'::jsonb,
    linked_table_id UUID, -- Logical UUID -> norodata_tables(id)
    linked_flow_id UUID,  -- Logical UUID -> noroflow_definitions(id)
    status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE noroform_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    schema_id UUID NOT NULL REFERENCES noroform_schemas(id) ON DELETE CASCADE,
    submitted_by_membership_id UUID REFERENCES tenant_memberships(id),
    submission_payload JSONB NOT NULL,
    capture_channel VARCHAR(20) NOT NULL DEFAULT 'WEB' CHECK (capture_channel IN ('WEB', 'VOICE_AI', 'VISION_OCR', 'API')),
    created_record_id UUID,        -- Logical UUID -> norodata_records(id)
    spawned_flow_instance_id UUID, -- Logical UUID -> noroflow_instances(id)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SPOKE 2: NORODATA
CREATE TABLE norodata_tables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    created_by_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    name VARCHAR(150) NOT NULL,
    columns_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
    views_config JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_shadow BOOLEAN NOT NULL DEFAULT FALSE,
    visibility_scope VARCHAR(50) NOT NULL DEFAULT '*',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE norodata_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    table_id UUID NOT NULL REFERENCES norodata_tables(id) ON DELETE CASCADE,
    updated_by_membership_id UUID REFERENCES tenant_memberships(id),
    source_submission_id UUID, -- Logical UUID -> noroform_submissions(id)
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SPOKE 3: NOROFLOW
CREATE TABLE noroflow_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    aligned_goal_id UUID REFERENCES core_strategic_goals(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    nodes_config JSONB NOT NULL DEFAULT '[]'::jsonb,
    sla_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE noroflow_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    flow_definition_id UUID NOT NULL REFERENCES noroflow_definitions(id) ON DELETE RESTRICT,
    initiated_by_membership_id UUID REFERENCES tenant_memberships(id),
    primary_record_id UUID,    -- Logical UUID -> norodata_records(id)
    source_submission_id UUID, -- Logical UUID -> noroform_submissions(id)
    current_stage_key VARCHAR(100) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'COMPLETED', 'REJECTED', 'SLA_BREACHED')),
    context_state JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE noroflow_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    instance_id UUID NOT NULL REFERENCES noroflow_instances(id) ON DELETE CASCADE,
    stage_key VARCHAR(100) NOT NULL,
    assignee_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    stage_form_id UUID, -- Logical UUID -> noroform_schemas(id)
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'NEEDS_HUMAN_REVIEW', 'APPROVED', 'REJECTED')),
    confidence_score NUMERIC(4,3),
    reasoning_summary TEXT,
    decision_payload JSONB DEFAULT NULL,
    due_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- SPOKE 4: NOROLINK
CREATE TABLE norolink_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    protocol_type VARCHAR(30) NOT NULL CHECK (protocol_type IN ('REST_API', 'WEBHOOK', 'MCP_SERVER', 'IRAN_ACCOUNTING')),
    base_url TEXT NOT NULL,
    connection_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE norolink_secrets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES norolink_endpoints(id) ON DELETE CASCADE,
    secret_key_name VARCHAR(100) NOT NULL,
    encrypted_value BYTEA NOT NULL, -- Encrypted via pgp_sym_encrypt
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE norolink_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES norolink_endpoints(id) ON DELETE CASCADE,
    source_module VARCHAR(30) NOT NULL,
    source_entity_id UUID NOT NULL, -- Logical UUID
    mapping_rules JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE norolink_logs (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    endpoint_id UUID NOT NULL REFERENCES norolink_endpoints(id) ON DELETE CASCADE,
    correlation_entity_id UUID,
    http_status INT,
    request_payload JSONB,
    response_payload JSONB,
    duration_ms INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- SPOKE 5: NOROREPORT
CREATE TABLE nororeport_dashboards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    strategic_goal_id UUID REFERENCES core_strategic_goals(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    widgets_config JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE nororeport_rca_insights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    strategic_goal_id UUID NOT NULL REFERENCES core_strategic_goals(id) ON DELETE CASCADE,
    agent_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    bottleneck_module VARCHAR(30) NOT NULL,
    bottleneck_entity_id UUID NOT NULL, -- Logical UUID
    finding_summary TEXT NOT NULL,
    suggested_action_payload JSONB NOT NULL,
    is_applied BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ZONE 4: ISOLATED AI LEARNING & SECURITY FABRIC (MANDATORY RLS + PGVECTOR)
-- ============================================================================

CREATE TABLE ai_tenant_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID UNIQUE NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ai_execution_mode VARCHAR(30) NOT NULL DEFAULT 'CLOUD_STANDARD' CHECK (ai_execution_mode IN ('CLOUD_STANDARD', 'CLOUD_MASKED', 'LOCAL_ON_PREMISE')),
    local_llm_endpoint TEXT,
    encrypted_byok_key BYTEA,
    pii_redaction_rules JSONB NOT NULL DEFAULT '["NATIONAL_ID", "IBAN", "PHONE"]'::jsonb,
    credit_config JSONB NOT NULL DEFAULT '{"balance":500,"starterCredits":500}'::jsonb,
    monthly_token_limit BIGINT NOT NULL DEFAULT 1000000,
    tokens_used_this_month BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ai_knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_module VARCHAR(30) NOT NULL,
    source_entity_id UUID,
    visibility_scope VARCHAR(50) NOT NULL DEFAULT '*',
    content_text TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(1536) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ai_feedback_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    agent_membership_id UUID NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
    corrected_by_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    target_module VARCHAR(30) NOT NULL,
    source_entity_id UUID,
    input_context_summary TEXT NOT NULL,
    ai_original_output JSONB NOT NULL,
    human_corrected_output JSONB NOT NULL,
    extracted_rule TEXT NOT NULL,
    context_embedding vector(1536) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ai_tenant_glossary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    term VARCHAR(120) NOT NULL,
    organizational_definition TEXT NOT NULL,
    module_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, term)
);

CREATE TABLE ai_audit_logs (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    agent_membership_id UUID NOT NULL REFERENCES tenant_memberships(id),
    human_actor_id UUID REFERENCES tenant_memberships(id),
    execution_mode VARCHAR(30) NOT NULL,
    related_entity_id UUID,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    confidence_score NUMERIC(4,3),
    human_review_status VARCHAR(30) DEFAULT 'AUTO_APPROVED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- ============================================================================
-- MANDATORY INDEXES (B-TREE, GIN FOR JSONB, HNSW FOR PGVECTOR)
-- ============================================================================

CREATE INDEX idx_tenants_parent ON tenants(parent_tenant_id);
CREATE INDEX idx_memberships_tenant ON tenant_memberships(tenant_id);
CREATE INDEX idx_memberships_permissions_gin ON tenant_memberships USING GIN (permissions);
CREATE INDEX idx_triggers_lookup ON agent_module_triggers(tenant_id, target_module, target_entity_id);
CREATE INDEX idx_jobs_poll ON background_jobs(status, run_at) WHERE status = 'PENDING';
CREATE INDEX idx_records_table_tenant ON norodata_records(tenant_id, table_id);
CREATE INDEX idx_records_data_gin ON norodata_records USING GIN (data);
CREATE INDEX idx_tasks_assignee ON noroflow_tasks(tenant_id, assignee_membership_id, status);
CREATE INDEX idx_ai_knowledge_hnsw ON ai_knowledge_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_ai_feedback_hnsw ON ai_feedback_memory USING hnsw (context_embedding vector_cosine_ops);

-- ============================================================================
-- MANDATORY ROW LEVEL SECURITY (RLS) FOR ALL TENANT-SCOPED TABLES
-- ============================================================================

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
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_policy ON %I USING (tenant_id = current_setting(''app.current_tenant'', true)::uuid);',
            t
        );
    END LOOP;
END $$;
```

---

## 6. BACKEND IMPLEMENTATION CONTRACTS (TYPESCRIPT PATTERNS)

### 6.1. Database Transaction & RLS Context Wrapper (`src/db/session.ts`)
Every database operation for a tenant MUST execute inside `withTenantTransaction` so PostgreSQL RLS is guaranteed to be active:

```typescript
import { sql } from 'drizzle-orm';
import { db, DbTransaction } from './client';

export interface SecurityContext {
  tenantId: string;
  actorMembershipId: string;
}

export async function withTenantTransaction<T>(
  ctx: SecurityContext,
  callback: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_tenant', ${ctx.tenantId}, true)`);
    await tx.execute(sql`SELECT set_config('app.current_actor_id', ${ctx.actorMembershipId}, true)`);
    return await callback(tx);
  });
}
```

### 6.2. Unified RBAC & Employee-Bounded Agent Access (`src/modules/core/rbac.ts`)
When an AI Agent collaborates interactively with a human employee (`EMPLOYEE_BOUNDED`), the employee's permission is the hard ceiling:

```typescript
export interface ModulePermission {
  read: boolean;
  write?: boolean;
  act?: boolean;
  execute?: boolean;
  manage: boolean;
  allowed_ids?: string[];
}

export interface MemberPermissions {
  scopes: string[];
  modules: Record<string, ModulePermission>;
  data_sensitivity_clearance: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
}

export function intersectPermissions(
  employee: MemberPermissions,
  agent: MemberPermissions
): MemberPermissions {
  const scopes = employee.scopes.includes('*')
    ? agent.scopes
    : agent.scopes.includes('*')
      ? employee.scopes
      : employee.scopes.filter((s) => agent.scopes.includes(s));

  const clearanceRank = { PUBLIC: 1, INTERNAL: 2, CONFIDENTIAL: 3, RESTRICTED: 4 };
  const minClearance =
    clearanceRank[employee.data_sensitivity_clearance] <= clearanceRank[agent.data_sensitivity_clearance]
      ? employee.data_sensitivity_clearance
      : agent.data_sensitivity_clearance;

  const modules: Record<string, ModulePermission> = {};
  for (const mod of Object.keys(employee.modules)) {
    const empMod = employee.modules[mod];
    const agtMod = agent.modules[mod];
    if (!empMod || !agtMod) continue;

    const allowedIds =
      empMod.allowed_ids?.includes('*')
        ? agtMod.allowed_ids
        : agtMod.allowed_ids?.includes('*')
          ? empMod.allowed_ids
          : empMod.allowed_ids?.filter((id) => agtMod.allowed_ids?.includes(id));

    modules[mod] = {
      read: Boolean(empMod.read && agtMod.read),
      write: Boolean(empMod.write && agtMod.write),
      act: Boolean(empMod.act && agtMod.act),
      execute: Boolean(empMod.execute && agtMod.execute),
      manage: Boolean(empMod.manage && agtMod.manage),
      allowed_ids: allowedIds ?? [],
    };
  }

  return { scopes, modules, data_sensitivity_clearance: minClearance };
}
```

### 6.3. In-Process ACID Event Dispatcher (`src/modules/core/events.ts`)
Cross-module chains execute synchronously inside the same PostgreSQL transaction without external message queues:

```typescript
import { DbTransaction } from '../../db/client';
import { SecurityContext } from '../../db/session';

export type DomainEventType =
  | 'form.submitted'
  | 'record.mutated'
  | 'flow.stage_entered'
  | 'goal.kpi_drifted';

export interface DomainEvent<TPayload unknown> {
  type: DomainEventType;
  ctx: SecurityContext;
  payload: TPayload;
}

type EventHandler = (event: DomainEvent, tx: DbTransaction) => Promise<void>;

class InProcessEventBus {
  private handlers: Map<DomainEventType, EventHandler[]> = new Map();

  register(type: DomainEventType, handler: EventHandler): void {
    const existing = this.handlers.get(type) ?? [];
    this.handlers.set(type, [...existing, handler]);
  }

  async dispatch(event: DomainEvent, tx: DbTransaction): Promise<void> {
    const listeners = this.handlers.get(event.type) ?? [];
    for (const handler of listeners) {
      await handler(event, tx);
    }
  }
}

export const domainEventBus = new InProcessEventBus();
```

---

## 7. FRONTEND DESIGN SYSTEM & 3-SURFACE TOPOLOGY (`noroset-design-system.md` v3.2)

Whenever generating React / Next.js / Tailwind CSS code inside `apps/frontend`, strictly obey `.clinerules/noroset-design-system.md`:

1. **Component Foundation (`@persianlabsui` + `shadcn/ui`):**
   - Wrap root layouts in `<DirectionProvider direction="rtl">` from `@persianlabsui/direction`.
   - Preserve `data-slot` attributes and merge classes via `cn()` and `cva`.
   - Use mandatory `@persianlabsui` domain components (`calendar`, `date-picker`, `time-picker`, `bank-input`, `toman-icon`, `city-selector`, `mobile-number-input`, `qr-code`, `receipt-printer`, `pagination`, `breadcrumb`, `command`, `message`).
   - Use ONLY logical CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`, `border-s-*`, `rounded-s-*`), apply `rtl:-scale-x-100` to directional icons, `tabular-nums` to all numbers/scores, and `<bdi dir="ltr" className="font-mono">` for technical LTR strings.

2. **Three Isolated UI Surfaces & Light/Dark Theme Parity:**
   - **Surface 1 (`workspace` — `app/(workspace)`):** Authenticated Windows 11 Desktop (`tenants.branding_tokens.wallpaper`) + standalone Module Mica Windows (`win11-mica-window` with Snap Layouts) + Solid Internal Cards (`win11-card` / `win11-nested`) + Unified Primary CTA (`bg-[#0b57d0]` in light / `dark:bg-blue-500` in dark).
   - **Surface 2 (`marketing` — `app/(marketing)`):** Public website and `catalog_agent_blueprints` Marketplace with zero OS chrome.
   - **Surface 3 (`n8l` — `app/n8l/[tenantSlug]`):** Public Zero-Auth Organization Link-Box served on `*.n8l.ir`. Binds directly to `tenants.branding_tokens` (from Zone 1 `tenants` table by `slug` without requiring user session/RLS auth) and must NEVER import `(workspace)` layouts, auth providers, or internal stores.

3. **URL-Synchronized Pagination & Dual Density:**
   - Sync pagination, sorting, filters, and multi-window Snap Layouts (`?apps=noroflow,norodata&focus=noroflow`) with URL query params (ASCII integers in URL, Persian `tabular-nums` in UI).
   - Use Cursor-Based Keyset Pagination (`?cursor=...`) on partitioned log tables (`norolink_logs`, `ai_audit_logs`) — NEVER use `OFFSET`.
   - Support `data-density="comfortable" | "compact"` and collapse mobile viewports (`< 768px`) into a single-app full-screen shell with bottom `<Drawer />` pickers.

4. **Mandatory 6-State Component Matrix:**
   - Every component must implement all 6 states: `loading` (`CLS = 0` skeleton), `empty` (Dual CTA: Manual + Marketplace AI Agent), `error` (rose alert with `trace_id`), `disabled`/`shadow-locked` (`<ShadowModuleUpsell />` when `norodata_tables.is_shadow = true`), `populated`, and `ai-review` (`NEEDS_HUMAN_REVIEW` amber alert + `<AgentDiffReview />` feeding `ai_feedback_memory`).

---

## 8. STRICT NEGATIVE CONSTRAINTS (DO NOT VIOLATE)

1. **NO Cross-Spoke Foreign Keys:** Never write `REFERENCES noroform_*`, `REFERENCES norodata_*`, or `REFERENCES noroflow_*` inside another Spoke module's table. Use plain `UUID` columns with `B-Tree` indexes.
2. **NO Direct Cross-Spoke Code Imports:** Never import `src/modules/norodata/*` directly inside `src/modules/noroform/*`. Always communicate via `domainEventBus.dispatch(event, tx)`.
3. **NO External Queues in MVP:** Do not introduce Redis, BullMQ, RabbitMQ, or Kafka. Use synchronous `db.transaction` for internal state changes and the PostgreSQL `background_jobs` table (`FOR UPDATE SKIP LOCKED`) for external webhooks or heavy LLM tasks.
4. **NO Shared Model Fine-Tuning:** Never design features that fine-tune shared LLM weights on tenant data. All tenant adaptation MUST use `ai_feedback_memory` (dynamic few-shot RAG) and `ai_tenant_glossary` isolated by `tenant_id` RLS.
5. **NO Unscoped Vector Queries:** Every `pgvector` cosine distance query (`<=>`) MUST run inside `withTenantTransaction` and filter by `visibility_scope = ANY(...)` matching the effective permissions of the calling human/agent.
6. **NO Plaintext Secrets:** Never store API keys or tokens in `JSONB` columns. Always encrypt secrets using `pgcrypto` into `norolink_secrets` or `ai_tenant_settings.encrypted_byok_key`.