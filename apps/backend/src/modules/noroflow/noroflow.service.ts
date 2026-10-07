import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  aiFeedbackMemory,
  norodataRecords,
  norodataTables,
  noroflowDefinitions,
  noroflowInstances,
  noroflowTasks,
  noroformSubmissions,
  norolinkEndpoints,
  norolinkLogs,
  tenantMemberships,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { placeholderEmbedding } from "../../common/embeddings";
import { DatabaseService } from "../../database/database.service";
import { findStatusColumn, readColumnsSchema, type NoroDataColumn } from "../core/column-schema";
import {
  domainEventBus,
  type FlowStageEnteredPayload,
  type FormSubmittedPayload,
  type RecordCreatedPayload,
  type RecordMutatedPayload,
  type RecordStatusUpdatedPayload,
} from "../core/events";
import { runStageAgent, suggestEntityStatusField } from "./noroflow-ai.engine";
import {
  executeExternalApiCall,
  extractPatchValue,
  interpolateTemplate,
  renderHeaders,
  renderPayload,
} from "./external-api.engine";
import { findEndpoint, parseNoroLinkConfig } from "../core/integration-config";
import { resolveNoroLinkSecret } from "../core/secret-vault";
import {
  computeSla,
  evaluateCondition,
  findStage,
  nextStage,
  parseHistory,
  parseSlaConfig,
  parseStages,
  writeSlaConfig,
  type DefinitionSlaConfig,
  type FlowStage,
  type InstanceContextState,
  type StageHistoryEntry,
  type TaskDecisionPayload,
} from "./noroflow-schema";
import {
  findFlowTemplate,
  FLOW_TEMPLATES,
  templateSlaConfig,
  templateStages,
} from "./noroflow-templates";

/** Reviewer disposition on `POST /noroflow/tasks/:id/review`. */
export type ReviewDecision = "APPROVE" | "REJECT" | "SEND_BACK";

export interface ReviewTaskBody {
  /** New 4-way contract (slice 6C). */
  decision?: ReviewDecision;
  /** Legacy boolean contract, still accepted for backward compatibility. */
  approved?: boolean;
  correctedOutput?: Record<string, unknown>;
  extractedRule?: string;
  note?: string;
}

/** Where a definition originated (stored inside `sla_config.source`). */
export type DefinitionSource = "TEMPLATE" | "AI" | "MANUAL" | "MARKETPLACE";
/** An entity-bound flow with its binding + stages unwrapped for the API. */
export interface DefinitionView {
  id: string;
  title: string;
  isActive: boolean;
  alignedGoalId: string | null;
  createdAt: Date;
  linkedTableId: string | null;
  linkedTableName: string | null;
  entityStatusField: string | null;
  entryStatusValue: string | null;
  rejectedStatusValue: string | null;
  completedStatusValue: string | null;
  defaultSlaHours: number;
  stages: FlowStage[];
  source: DefinitionSource;
  activeInstances: number;
}

@Injectable()
export class NoroFlowService {
  constructor(private readonly databaseService: DatabaseService) {
    // -----------------------------------------------------------------------
    // 1. `form.submitted` — legacy NoroForm → NoroFlow handoff (unchanged).
    // -----------------------------------------------------------------------
    domainEventBus.register("form.submitted", async (event, tx) => {
      const payload = event.payload as FormSubmittedPayload;
      if (!payload.linkedFlowId) return;

      const [flow] = await tx
        .select({
          id: noroflowDefinitions.id,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, payload.linkedFlowId))
        .limit(1);
      if (!flow) return;

      const sla = parseSlaConfig(flow.slaConfig);
      const stages = parseStages(flow.nodesConfig, sla.defaultSlaHours ?? 24);
      const firstStage = stages[0];
      if (!firstStage) return;

      const instanceId = randomUUID();
      await tx.insert(noroflowInstances).values({
        id: instanceId,
        tenantId: event.ctx.tenantId,
        flowDefinitionId: payload.linkedFlowId,
        initiatedByMembershipId: payload.submittedByMembershipId,
        sourceSubmissionId: payload.submissionId,
        currentStageKey: firstStage.id,
        status: "RUNNING",
        contextState: {
          recordPayload: payload.submissionPayload,
          entityTableId: sla.linkedTableId ?? null,
          entityStatusField: sla.entityStatusField ?? null,
          history: [
            buildHistoryEntry(firstStage, null, "STARTED", null, firstStage.targetStatusValue),
          ],
        } satisfies InstanceContextState,
      });

      await tx
        .update(noroformSubmissions)
        .set({ spawnedFlowInstanceId: instanceId })
        .where(eq(noroformSubmissions.id, payload.submissionId));

      // Slice 11: an `EXTERNAL_API` first stage calls out immediately instead
      // of opening a cartable task (no human/agent owns it).
      if (firstStage.assigneeType === "EXTERNAL_API") {
        await this.runExternalApiStage(tx, event.ctx, {
          stage: firstStage,
          instanceId,
          recordId: null,
          tableId: sla.linkedTableId ?? null,
          recordPayload: payload.submissionPayload,
        });
        return;
      }

      const assigneeMembershipId = await this.resolveStageAssignee(
        tx,
        firstStage,
        payload.submittedByMembershipId ?? event.ctx.actorMembershipId,
      );

      await tx.insert(noroflowTasks).values({
        id: randomUUID(),
        tenantId: event.ctx.tenantId,
        instanceId,
        stageKey: firstStage.id,
        assigneeMembershipId,
        stageFormId: payload.schemaId,
        status: firstStage.assigneeType === "AI_AGENT" ? "NEEDS_HUMAN_REVIEW" : "PENDING",
        dueAt: addHours(new Date(), firstStage.slaHours),
        decisionPayload: {
          aiSummary: undefined,
        } satisfies TaskDecisionPayload,
      });
    });

    // -----------------------------------------------------------------------
    // 2. `record.mutated` — the ENTITY-DRIVEN entry trigger (slice 6C).
    // -----------------------------------------------------------------------
    domainEventBus.register("record.mutated", async (event, tx) => {
      const payload = event.payload as RecordMutatedPayload;
      await this.onRecordMutated(tx, event.ctx, payload);
    });

    // -----------------------------------------------------------------------
    // 3. `record.created` — creation-only trigger (Slice 11, Pillar 2).
    // -----------------------------------------------------------------------
    domainEventBus.register("record.created", async (event, tx) => {
      const payload = event.payload as RecordCreatedPayload;
      await this.onRecordMutated(
        tx,
        event.ctx,
        {
          recordId: payload.recordId,
          tableId: payload.tableId,
          sourceSubmissionId: payload.sourceSubmissionId,
          version: 1,
          data: payload.data,
        },
      );
    });
  }

  private get db() {
    return this.databaseService.db;
  }

  // -------------------------------------------------------------------------
  // ENTITY-DRIVEN ENTRY TRIGGER
  // -------------------------------------------------------------------------

  /**
   * Fires on every NoroData write. When the mutated record's status field
   * matches an active entity-bound definition's `entryStatusValue`, an instance
   * + its first task are spawned automatically.
   *
   * Guarded so a record never has two concurrently RUNNING instances.
   */
  private async onRecordMutated(
    tx: DbTransaction,
    ctx: SecurityContext,
    payload: RecordMutatedPayload,
  ): Promise<void> {
    const data = payload.data;
    if (!data) return;

    const candidates = await tx
      .select({
        id: noroflowDefinitions.id,
        title: noroflowDefinitions.title,
        nodesConfig: noroflowDefinitions.nodesConfig,
        slaConfig: noroflowDefinitions.slaConfig,
      })
      .from(noroflowDefinitions)
      .where(
        and(
          eq(noroflowDefinitions.tenantId, ctx.tenantId),
          eq(noroflowDefinitions.isActive, true),
        ),
      );

    for (const definition of candidates) {
      const sla = parseSlaConfig(definition.slaConfig);
      if (!sla.linkedTableId || sla.linkedTableId !== payload.tableId) continue;
      if (!sla.entityStatusField) continue;

      const currentStatus = data[sla.entityStatusField];
      if (
        currentStatus === undefined ||
        String(currentStatus) !== String(sla.entryStatusValue ?? "")
      ) {
        continue;
      }

      const stages = parseStages(definition.nodesConfig, sla.defaultSlaHours ?? 24);
      if (stages.length === 0) continue;

      // Never double-spawn: skip when this record already has a live instance.
      const [existing] = await tx
        .select({ id: noroflowInstances.id })
        .from(noroflowInstances)
        .where(
          and(
            eq(noroflowInstances.flowDefinitionId, definition.id),
            eq(noroflowInstances.primaryRecordId, payload.recordId),
            eq(noroflowInstances.status, "RUNNING"),
          ),
        )
        .limit(1);
      if (existing) continue;

      await this.spawnInstance(tx, ctx, {
        definitionId: definition.id,
        stages,
        sla,
        recordId: payload.recordId,
        tableId: payload.tableId,
        recordPayload: data,
        initiatedByMembershipId: null,
        note: "شروع خودکار بر اساس تغییر وضعیت رکورد",
      });
    }
  }

  /**
   * Creates `noroflow_instances` + the first `noroflow_tasks`, runs the Stage
   * Agent when stage #1 is AI-owned, and syncs the entity status column.
   */
  private async spawnInstance(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      definitionId: string;
      stages: FlowStage[];
      sla: DefinitionSlaConfig;
      recordId: string;
      tableId: string;
      recordPayload: Record<string, unknown>;
      initiatedByMembershipId: string | null;
      note: string;
    },
  ): Promise<{ instanceId: string; stageKey: string }> {
    const firstStage = input.stages[0];
    const instanceId = randomUUID();

    await tx.insert(noroflowInstances).values({
      id: instanceId,
      tenantId: ctx.tenantId,
      flowDefinitionId: input.definitionId,
      initiatedByMembershipId: input.initiatedByMembershipId,
      primaryRecordId: input.recordId,
      currentStageKey: firstStage.id,
      status: "RUNNING",
      contextState: {
        recordPayload: input.recordPayload,
        entityTableId: input.tableId,
        entityStatusField: input.sla.entityStatusField ?? null,
        history: [
          buildHistoryEntry(
            firstStage,
            input.initiatedByMembershipId,
            "STARTED",
            null,
            firstStage.targetStatusValue,
            input.note,
          ),
        ],
      } satisfies InstanceContextState,
    });

    await this.createStageTask(tx, ctx, {
      instanceId,
      stage: firstStage,
      tableId: input.tableId,
      recordId: input.recordId,
      recordPayload: input.recordPayload,
      fallbackAssigneeId: input.initiatedByMembershipId ?? ctx.actorMembershipId,
    });

    // Sync the entity's status column to stage #1's `targetStatusValue`.
    await this.syncEntityStatus(tx, ctx, {
      recordId: input.recordId,
      tableId: input.tableId,
      statusField: input.sla.entityStatusField ?? null,
      statusValue: firstStage.targetStatusValue,
      instanceId,
    });

    return { instanceId, stageKey: firstStage.id };
  }

  /**
   * Creates the task for `stage`. When the stage is AI-owned, the deterministic
   * Stage Agent runs immediately and pre-populates `aiSuggestedOutput`.
   */
  private async createStageTask(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      instanceId: string;
      stage: FlowStage;
      tableId: string;
      recordId: string;
      recordPayload: Record<string, unknown>;
      fallbackAssigneeId: string;
    },
  ): Promise<{ taskId: string; assigneeMembershipId: string }> {
    const taskId = randomUUID();

    // Slice 11: an `EXTERNAL_API` stage executes inline and owns no cartable
    // task. The assignee id is the initiating member purely for traceability.
    if (input.stage.assigneeType === "EXTERNAL_API") {
      await this.runExternalApiStage(tx, ctx, {
        stage: input.stage,
        instanceId: input.instanceId,
        recordId: input.recordId || null,
        tableId: input.tableId || null,
        recordPayload: input.recordPayload,
      });
      return { taskId: "", assigneeMembershipId: input.fallbackAssigneeId };
    }

    const assigneeMembershipId = await this.resolveStageAssignee(
      tx,
      input.stage,
      input.fallbackAssigneeId,
    );

    const dueAt = addHours(new Date(), input.stage.slaHours);
    let decisionPayload: TaskDecisionPayload = {};
    let confidenceScore: string | null = null;
    let reasoningSummary: string | null = input.stage.instructions ?? null;
    let status = "PENDING";

    if (input.stage.assigneeType === "AI_AGENT") {
      const [table] = await tx
        .select({ name: norodataTables.name, columnsSchema: norodataTables.columnsSchema })
        .from(norodataTables)
        .where(eq(norodataTables.id, input.tableId))
        .limit(1);
      const columns: NoroDataColumn[] = table
        ? readColumnsSchema(table.columnsSchema).columns
        : [];

      const agentOutput = runStageAgent({
        stageTitle: input.stage.title,
        instructions: input.stage.instructions,
        entityLabel: table?.name ?? "پرونده",
        payload: input.recordPayload,
        columns,
      });

      decisionPayload = { aiSuggestedOutput: { ...agentOutput } };
      confidenceScore = agentOutput.confidence.toFixed(3);
      reasoningSummary = agentOutput.summary;
      status = "NEEDS_HUMAN_REVIEW";
    }

    await tx.insert(noroflowTasks).values({
      id: taskId,
      tenantId: ctx.tenantId,
      instanceId: input.instanceId,
      stageKey: input.stage.id,
      assigneeMembershipId,
      status,
      confidenceScore,
      reasoningSummary,
      decisionPayload,
      dueAt,
    });

    return { taskId, assigneeMembershipId };
  }

  /**
   * Picks the task assignee for a stage:
   *   MEMBER   → the explicit membership id
   *   AI_AGENT → the first ACTIVE hired AI agent
   *   ROLE     → an ACTIVE human holding `assigneeRole` (fallback: the caller)
   */
  private async resolveStageAssignee(
    tx: DbTransaction,
    stage: FlowStage,
    fallbackMembershipId: string,
  ): Promise<string> {
    if (stage.assigneeType === "MEMBER" && stage.assigneeMembershipId) {
      const [member] = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, stage.assigneeMembershipId))
        .limit(1);
      if (member) return member.id;
    }

    if (stage.assigneeType === "AI_AGENT") {
      const [agent] = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.memberType, "AI_AGENT"),
            eq(tenantMemberships.status, "ACTIVE"),
          ),
        )
        .limit(1);
      if (agent) return agent.id;
    }

    if (stage.assigneeRole) {
      const [human] = await tx
        .select({ id: tenantMemberships.id })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.memberType, "HUMAN"),
            eq(tenantMemberships.roleName, stage.assigneeRole),
            eq(tenantMemberships.status, "ACTIVE"),
          ),
        )
        .limit(1);
      if (human) return human.id;
    }

    return fallbackMembershipId;
  }

  /**
   * Writes a stage's `targetStatusValue` into the bound `NoroData` entity — via
   * the `record.status_updated` bus command, never a direct module import.
   */
  private async syncEntityStatus(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      recordId: string | null;
      tableId: string | null;
      statusField: string | null;
      statusValue: string | null;
      instanceId: string;
      actorMembershipId?: string | null;
    },
  ): Promise<void> {
    if (!input.recordId || !input.tableId || !input.statusField || !input.statusValue) return;

    await domainEventBus.dispatch(
      {
        type: "record.status_updated",
        ctx,
        payload: {
          recordId: input.recordId,
          tableId: input.tableId,
          statusField: input.statusField,
          statusValue: input.statusValue,
          actorMembershipId: input.actorMembershipId ?? ctx.actorMembershipId,
          flowInstanceId: input.instanceId,
        } satisfies RecordStatusUpdatedPayload,
      },
      tx,
    );
  }

  // -------------------------------------------------------------------------
  // EXTERNAL_API stage runner (Vertical Slice 11, Pillar 3)
  // -------------------------------------------------------------------------

  /**
   * Executes an `EXTERNAL_API` stage: resolves the endpoint + its secrets from
   * the unified vault, interpolates `{{record.*}}` tokens against the instance's
   * record snapshot, performs the call, and logs the result to `norolink_logs`
   * (request headers are redacted — secrets are never persisted).
   *
   * Returns whether the flow may advance. A failed call halts the flow only
   * when the stage sets `failFlowOnError: true`.
   */
  private async runExternalApiStage(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      stage: FlowStage;
      instanceId: string;
      recordId: string | null;
      tableId: string | null;
      recordPayload: Record<string, unknown>;
    },
  ): Promise<{ advanced: boolean }> {
    const config = input.stage.externalApi;
    if (!config) return { advanced: true };

    const [tenant] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId))
      .limit(1);

    const branding = (tenant?.brandingTokens ?? {}) as Record<string, unknown>;
    const norolink = parseNoroLinkConfig(branding.norolink);
    const endpoint = findEndpoint(norolink, config.endpointId);

    // Context available to `{{...}}` tokens: the entity snapshot + flow row ids.
    const context: Record<string, unknown> = {
      ...input.recordPayload,
      record: input.recordPayload,
      flow: { instanceId: input.instanceId, stageKey: input.stage.id },
      stage: { key: input.stage.id, title: input.stage.title },
    };

    const failAdvance = config.failFlowOnError !== true;

    if (!endpoint || !endpoint.enabled || !endpoint.baseUrl) {
      await this.logExternalCall(tx, ctx, {
        endpointId: config.endpointId,
        correlationId: input.recordId ?? input.instanceId,
        status: null,
        request: { url: "", method: "POST", context },
        response: { error: "اتصال مقصد یافت نشد یا غیرفعال است." },
        durationMs: 0,
      });
      return { advanced: failAdvance };
    }

    const url = interpolateTemplate(endpoint.baseUrl, context);
    const headers: Record<string, string> = {};

    // Secret headers come from the vault (never from JSONB).
    for (let i = 0; i < endpoint.secretRefs.length; i += 1) {
      const ref = endpoint.secretRefs[i];
      const headerName = endpoint.secretHeaders[i] ?? "Authorization";
      const secret = await resolveNoroLinkSecret(tx, ctx.tenantId, endpoint.id, ref);
      if (secret) headers[headerName] = secret;
    }
    Object.assign(headers, renderHeaders(config.headerTemplate, context));

    const rendered = renderPayload(config, context);
    const result = await executeExternalApiCall({
      url,
      method: endpoint.method,
      headers,
      body: rendered.body,
      isJson: rendered.isJson,
      timeoutMs: endpoint.timeoutMs,
      context,
    });

    await this.logExternalCall(tx, ctx, {
      endpointId: config.endpointId,
      correlationId: input.recordId ?? input.instanceId,
      status: result.status,
      request: result.logRequest,
      response: result.ok ? { body: result.responseText.slice(0, 1000) } : { error: result.error },
      durationMs: result.durationMs,
    });

    // Optional write-back: patch a `data` key from the response body.
    if (result.ok && config.responsePatchField && input.recordId && input.tableId) {
      const patchValue = extractPatchValue(result, config.responsePatchPath);
      if (patchValue !== null) {
        await domainEventBus.dispatch(
          {
            type: "record.status_updated",
            ctx,
            payload: {
              recordId: input.recordId,
              tableId: input.tableId,
              statusField: config.responsePatchField,
              statusValue: patchValue,
              actorMembershipId: ctx.actorMembershipId,
              flowInstanceId: input.instanceId,
            } satisfies RecordStatusUpdatedPayload,
          },
          tx,
        );
      }
    }

    return { advanced: result.ok || failAdvance };
  }

  /** Persists one outbound call into the partitioned `norolink_logs` table. */
  private async logExternalCall(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      endpointId: string;
      correlationId: string | null;
      status: number | null;
      request: Record<string, unknown>;
      response: Record<string, unknown>;
      durationMs: number;
    },
  ): Promise<void> {
    // `norolink_logs.endpoint_id` is a hard FK to `norolink_endpoints`; an
    // unresolved endpoint must not break the workflow, so logging degrades
    // silently when the row is gone (the call itself already ran).
    const [exists] = await tx
      .select({ id: norolinkEndpoints.id })
      .from(norolinkEndpoints)
      .where(eq(norolinkEndpoints.id, input.endpointId))
      .limit(1);
    if (!exists) return;

    await tx.insert(norolinkLogs).values({
      id: randomUUID(),
      tenantId: ctx.tenantId,
      endpointId: input.endpointId,
      correlationEntityId: isValidUuid(input.correlationId) ? input.correlationId : null,
      httpStatus: input.status,
      requestPayload: input.request,
      responsePayload: input.response,
      durationMs: input.durationMs,
    });
  }

  // -------------------------------------------------------------------------
  // DEFINITIONS — list / create (template, AI prompt, blank) / patch
  // -------------------------------------------------------------------------

  /** All definitions with their entity binding, stages and live-instance count. */
  async listDefinitions(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: noroflowDefinitions.id,
          title: noroflowDefinitions.title,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
          isActive: noroflowDefinitions.isActive,
          alignedGoalId: noroflowDefinitions.alignedGoalId,
          createdAt: noroflowDefinitions.createdAt,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.tenantId, ctx.tenantId))
        .orderBy(desc(noroflowDefinitions.createdAt));

      const running = await tx
        .select({ definitionId: noroflowInstances.flowDefinitionId, id: noroflowInstances.id })
        .from(noroflowInstances)
        .where(
          and(
            eq(noroflowInstances.tenantId, ctx.tenantId),
            eq(noroflowInstances.status, "RUNNING"),
          ),
        );

      const counts = new Map<string, number>();
      for (const row of running) {
        counts.set(row.definitionId, (counts.get(row.definitionId) ?? 0) + 1);
      }

      const tableIds = rows
        .map((row) => parseSlaConfig(row.slaConfig).linkedTableId)
        .filter((id): id is string => Boolean(id));
      const tableNames = new Map<string, string>();
      if (tableIds.length > 0) {
        const tables = await tx
          .select({ id: norodataTables.id, name: norodataTables.name })
          .from(norodataTables)
          .where(inArray(norodataTables.id, tableIds));
        for (const table of tables) tableNames.set(table.id, table.name);
      }

      return rows.map((row) => this.toDefinitionView(row, tableNames, counts.get(row.id) ?? 0));
    });
  }

  /** The 4 canonical Persian templates + the tenant's status-column candidates. */
  async listTemplates(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const tables = await tx
        .select({
          id: norodataTables.id,
          name: norodataTables.name,
          columnsSchema: norodataTables.columnsSchema,
        })
        .from(norodataTables)
        .where(eq(norodataTables.tenantId, ctx.tenantId))
        .orderBy(norodataTables.name);

      return {
        templates: FLOW_TEMPLATES.map((template) => ({
          key: template.key,
          title: template.title,
          description: template.description,
          suggestedTableName: template.suggestedTableName,
          entityStatusField: template.entityStatusField,
          entryStatusValue: template.entryStatusValue,
          completedStatusValue: template.completedStatusValue,
          stageCount: template.stages.length,
          stageTitles: template.stages.map((stage) => stage.title),
        })),
        tables: tables.map((table) => {
          const columns = readColumnsSchema(table.columnsSchema).columns;
          const statusColumn = findStatusColumn(columns, null);
          return {
            id: table.id,
            name: table.name,
            columns: columns.map((column) => ({
              key: column.key,
              label: column.label,
              type: column.type,
              options: column.options ?? [],
            })),
            suggestedStatusField: suggestEntityStatusField(columns),
            statusOptions: statusColumn?.options ?? [],
          };
        }),
      };
    });
  }

  /**
   * Creates a definition from one of three sources:
   *   `template` key   → one of the 4 canonical Persian templates
   *   explicit stages  → blank/manual authoring in the Studio
   *   `source: "AI"`   → stages produced by `POST /noroflow/ai/generate-flow`
   */
  async createDefinition(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const templateKey = typeof body.templateKey === "string" ? body.templateKey : null;
    const linkedTableId = typeof body.linkedTableId === "string" ? body.linkedTableId : null;
    const entityStatusField =
      typeof body.entityStatusField === "string" ? body.entityStatusField.trim() : null;
    const explicitStages = Array.isArray(body.stages) ? body.stages : null;
    const source: DefinitionSource = body.source === "AI" ? "AI" : templateKey ? "TEMPLATE" : "MANUAL";

    if (!templateKey && (!explicitStages || explicitStages.length === 0)) {
      throw new BadRequestException("برای ساخت فرآیند، الگو، توضیح هوشمند یا حداقل یک مرحله لازم است.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = linkedTableId ? await this.loadTable(tx, linkedTableId) : null;
      const tableStatusColumn = table ? findStatusColumn(table.columns, entityStatusField) : null;

      let resolvedStages: FlowStage[];
      let resolvedTitle: string;
      let sla: DefinitionSlaConfig;

      if (templateKey) {
        const template = findFlowTemplate(templateKey);
        if (!template) throw new BadRequestException("الگوی انتخاب‌شده یافت نشد.");
        resolvedStages = templateStages(template);
        resolvedTitle = title || template.title;
        sla = templateSlaConfig(template, linkedTableId);
        if (entityStatusField) sla.entityStatusField = entityStatusField;
        if (typeof body.entryStatusValue === "string" && body.entryStatusValue.trim()) {
          sla.entryStatusValue = body.entryStatusValue.trim();
        }
      } else {
        resolvedStages = parseStages(explicitStages);
        resolvedTitle = title || "فرآیند بدون عنوان";
        sla = {
          linkedTableId,
          entityStatusField:
            entityStatusField ??
            tableStatusColumn?.key ??
            suggestEntityStatusField(table?.columns ?? []),
          entryStatusValue:
            typeof body.entryStatusValue === "string" ? body.entryStatusValue.trim() || null : null,
          rejectedStatusValue:
            typeof body.rejectedStatusValue === "string"
              ? body.rejectedStatusValue.trim() || null
              : null,
          completedStatusValue:
            typeof body.completedStatusValue === "string"
              ? body.completedStatusValue.trim() || null
              : null,
          defaultSlaHours: typeof body.defaultSlaHours === "number" ? body.defaultSlaHours : 24,
        };
      }

      if (resolvedStages.length === 0) {
        throw new BadRequestException("فرآیند باید حداقل یک مرحله داشته باشد.");
      }

      const definitionId = randomUUID();
      await tx.insert(noroflowDefinitions).values({
        id: definitionId,
        tenantId: ctx.tenantId,
        title: resolvedTitle.slice(0, 200),
        nodesConfig: resolvedStages,
        slaConfig: { ...writeSlaConfig(sla), source },
        isActive: body.isActive === false ? false : true,
      });

      return {
        definitionId,
        title: resolvedTitle,
        stageCount: resolvedStages.length,
        source,
        stages: resolvedStages,
        entityBinding: {
          linkedTableId: sla.linkedTableId ?? null,
          linkedTableName: table?.name ?? null,
          entityStatusField: sla.entityStatusField ?? null,
          entryStatusValue: sla.entryStatusValue ?? null,
        },
      };
    });
  }

  /** Patch title / stages / entity binding / active flag of a definition. */
  async updateDefinition(ctx: SecurityContext, definitionId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [existing] = await tx
        .select({
          id: noroflowDefinitions.id,
          title: noroflowDefinitions.title,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, definitionId))
        .limit(1);
      if (!existing) throw new NotFoundException("فرآیند موردنظر یافت نشد.");

      const currentSla = parseSlaConfig(existing.slaConfig);
      const nextSla: DefinitionSlaConfig = {
        ...currentSla,
        ...(typeof body.linkedTableId === "string"
          ? { linkedTableId: body.linkedTableId || null }
          : {}),
        ...(typeof body.entityStatusField === "string"
          ? { entityStatusField: body.entityStatusField.trim() || null }
          : {}),
        ...(typeof body.entryStatusValue === "string"
          ? { entryStatusValue: body.entryStatusValue.trim() || null }
          : {}),
        ...(typeof body.rejectedStatusValue === "string"
          ? { rejectedStatusValue: body.rejectedStatusValue.trim() || null }
          : {}),
        ...(typeof body.completedStatusValue === "string"
          ? { completedStatusValue: body.completedStatusValue.trim() || null }
          : {}),
        ...(typeof body.defaultSlaHours === "number"
          ? { defaultSlaHours: body.defaultSlaHours }
          : {}),
      };

      const nextStages = Array.isArray(body.stages)
        ? parseStages(body.stages, nextSla.defaultSlaHours ?? 24)
        : parseStages(existing.nodesConfig, nextSla.defaultSlaHours ?? 24);

      if (nextStages.length === 0) {
        throw new BadRequestException("فرآیند باید حداقل یک مرحله داشته باشد.");
      }

      const nextTitle =
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim().slice(0, 200)
          : existing.title;

      await tx
        .update(noroflowDefinitions)
        .set({
          title: nextTitle,
          nodesConfig: nextStages,
          slaConfig: writeSlaConfig(nextSla),
          ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
        })
        .where(eq(noroflowDefinitions.id, definitionId));

      return { definitionId, title: nextTitle, stageCount: nextStages.length };
    });
  }

  /**
   * Manual start (`POST /noroflow/definitions/:id/start`) — spawns an instance
   * for a record even when its status is not the definition's entry status.
   */
  async startDefinition(ctx: SecurityContext, definitionId: string, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const recordId = typeof body.recordId === "string" ? body.recordId : "";
    if (!recordId) {
      throw new BadRequestException("شناسه رکورد (recordId) برای شروع فرآیند لازم است.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [definition] = await tx
        .select({
          id: noroflowDefinitions.id,
          title: noroflowDefinitions.title,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, definitionId))
        .limit(1);
      if (!definition) throw new NotFoundException("فرآیند موردنظر یافت نشد.");

      const sla = parseSlaConfig(definition.slaConfig);
      const stages = parseStages(definition.nodesConfig, sla.defaultSlaHours ?? 24);
      if (stages.length === 0) {
        throw new BadRequestException("این فرآیند هیچ مرحله‌ای ندارد و قابل اجرا نیست.");
      }

      const record = await this.loadRecordPayload(tx, recordId);
      if (record.payload === null) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const [live] = await tx
        .select({ id: noroflowInstances.id })
        .from(noroflowInstances)
        .where(
          and(
            eq(noroflowInstances.flowDefinitionId, definitionId),
            eq(noroflowInstances.primaryRecordId, recordId),
            eq(noroflowInstances.status, "RUNNING"),
          ),
        )
        .limit(1);
      if (live) {
        throw new BadRequestException("برای این رکورد یک نمونه در جریان وجود دارد.");
      }

      const spawned = await this.spawnInstance(tx, ctx, {
        definitionId,
        stages,
        sla,
        recordId,
        tableId: record.tableId ?? sla.linkedTableId ?? "",
        recordPayload: record.payload,
        initiatedByMembershipId: ctx.actorMembershipId,
        note: "شروع دستی از استودیوی فرآیند",
      });

      return { ...spawned, definitionTitle: definition.title };
    });
  }

  // -------------------------------------------------------------------------
  // CARTABLE — tasks with computed SLA metrics + embedded entity payload
  // -------------------------------------------------------------------------

  /**
   * Unified inbox rows. Each task carries:
   *   • computed `dueAt` / `remainingHours` / `slaStatus` (SLA Radar)
   *   • the full ordered `stageProgress` stepper
   *   • `aiSuggestedOutput` awaiting human review
   *   • the EMBEDDED linked NoroData record payload (already RLS-scoped to this
   *     tenant by `withTenantTransaction`)
   */
  async listTasks(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const taskRows = await tx
        .select({
          id: noroflowTasks.id,
          instanceId: noroflowTasks.instanceId,
          stageKey: noroflowTasks.stageKey,
          assigneeMembershipId: noroflowTasks.assigneeMembershipId,
          status: noroflowTasks.status,
          confidenceScore: noroflowTasks.confidenceScore,
          reasoningSummary: noroflowTasks.reasoningSummary,
          decisionPayload: noroflowTasks.decisionPayload,
          dueAt: noroflowTasks.dueAt,
          createdAt: noroflowTasks.createdAt,
          completedAt: noroflowTasks.completedAt,
          assigneeName: tenantMemberships.displayName,
          assigneeType: tenantMemberships.memberType,
        })
        .from(noroflowTasks)
        .leftJoin(tenantMemberships, eq(tenantMemberships.id, noroflowTasks.assigneeMembershipId))
        .where(eq(noroflowTasks.tenantId, ctx.tenantId))
        .orderBy(desc(noroflowTasks.createdAt));

      if (taskRows.length === 0) return [];

      const instanceIds = [...new Set(taskRows.map((row) => row.instanceId))];
      const contexts = await this.loadInstanceContexts(tx, instanceIds);

      const definitionIds = [...new Set(contexts.map((c) => c.definitionId))];
      const definitions = await this.loadDefinitions(tx, definitionIds);
      const definitionTitles = new Map(definitions.map((d) => [d.id, d.title]));

      const recordIds = contexts
        .map((c) => c.primaryRecordId)
        .filter((id): id is string => Boolean(id));
      const records = await this.loadRecords(tx, recordIds);

      return taskRows.map((row) => {
        const context = contexts.find((c) => c.instanceId === row.instanceId);
        const stage = context ? findStage(context.stages, row.stageKey) : null;
        const sla = computeSla(row.dueAt, row.createdAt);
        const record = context?.primaryRecordId
          ? records.get(context.primaryRecordId) ?? null
          : null;

        return {
          id: row.id,
          instanceId: row.instanceId,
          stageKey: row.stageKey,
          stageTitle: stage?.title ?? row.stageKey,
          stageInstructions: stage?.instructions ?? null,
          stageTargetStatus: stage?.targetStatusValue ?? null,
          assigneeMembershipId: row.assigneeMembershipId,
          assigneeName: row.assigneeName ?? null,
          assigneeType: row.assigneeType ?? null,
          status: row.status,
          confidenceScore: row.confidenceScore,
          reasoningSummary: row.reasoningSummary,
          decisionPayload: row.decisionPayload,
          aiSuggestedOutput: readAiSuggestion(row.decisionPayload),
          aiSummary: readAiSummary(row.decisionPayload),
          createdAt: row.createdAt,
          completedAt: row.completedAt,
          dueAt: sla.dueAt,
          remainingHours: sla.remainingHours,
          slaStatus: sla.slaStatus,
          elapsedPercent: sla.elapsedPercent,
          definitionId: context?.definitionId ?? null,
          definitionTitle: context ? definitionTitles.get(context.definitionId) ?? null : null,
          entityStatusField: context?.entityStatusField ?? null,
          recordId: context?.primaryRecordId ?? null,
          tableId: context?.primaryTableId ?? null,
          stageProgress: buildStageProgress(context?.stages ?? [], row.stageKey),
          record,
        };
      });
    });
  }

  /** All instances (running + completed) with SLA health for the radar. */
  async listInstances(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: noroflowInstances.id,
          flowDefinitionId: noroflowInstances.flowDefinitionId,
          currentStageKey: noroflowInstances.currentStageKey,
          status: noroflowInstances.status,
          contextState: noroflowInstances.contextState,
          primaryRecordId: noroflowInstances.primaryRecordId,
          startedAt: noroflowInstances.startedAt,
          completedAt: noroflowInstances.completedAt,
        })
        .from(noroflowInstances)
        .where(eq(noroflowInstances.tenantId, ctx.tenantId))
        .orderBy(desc(noroflowInstances.startedAt));

      if (rows.length === 0) return [];

      const definitionIds = [...new Set(rows.map((row) => row.flowDefinitionId))];
      const definitions = await this.loadDefinitions(tx, definitionIds);
      const definitionMap = new Map(definitions.map((d) => [d.id, d]));

      const recordIds = rows
        .map((row) => row.primaryRecordId)
        .filter((id): id is string => Boolean(id));
      const records = await this.loadRecords(tx, recordIds);

      // The latest OPEN task per instance drives the SLA badge.
      const taskRows = await tx
        .select({
          instanceId: noroflowTasks.instanceId,
          status: noroflowTasks.status,
          dueAt: noroflowTasks.dueAt,
          createdAt: noroflowTasks.createdAt,
        })
        .from(noroflowTasks)
        .where(eq(noroflowTasks.tenantId, ctx.tenantId))
        .orderBy(desc(noroflowTasks.createdAt));

      return rows.map((row) => {
        const definition = definitionMap.get(row.flowDefinitionId);
        const stages = definition?.stages ?? [];
        const context = readContext(row.contextState);
        const openTask = taskRows.find(
          (task) => task.instanceId === row.id && isOpenTaskStatus(task.status),
        );
        const sla = openTask
          ? computeSla(openTask.dueAt, openTask.createdAt)
          : {
              dueAt: null,
              remainingHours: null,
              slaStatus: "ON_TRACK" as const,
              elapsedPercent: 100,
            };
        const stage = findStage(stages, row.currentStageKey);
        const record = row.primaryRecordId ? records.get(row.primaryRecordId) ?? null : null;
        const entityStatusField =
          context.entityStatusField ?? definition?.entityStatusField ?? null;

        return {
          id: row.id,
          definitionId: row.flowDefinitionId,
          definitionTitle: definition?.title ?? null,
          currentStageKey: row.currentStageKey,
          currentStageTitle: stage?.title ?? row.currentStageKey,
          status: row.status,
          startedAt: row.startedAt,
          completedAt: row.completedAt,
          dueAt: sla.dueAt,
          remainingHours: sla.remainingHours,
          slaStatus: row.status === "RUNNING" ? sla.slaStatus : "ON_TRACK",
          elapsedPercent: sla.elapsedPercent,
          entityStatusField,
          entityStatusValue:
            entityStatusField && record ? String(record.data[entityStatusField] ?? "") : null,
          recordId: row.primaryRecordId,
          tableId: context.entityTableId ?? definition?.linkedTableId ?? null,
          stageProgress: buildStageProgress(stages, row.currentStageKey),
          history: parseHistory(row.contextState),
          record,
        };
      });
    });
  }

  // -------------------------------------------------------------------------
  // 4-WAY REVIEW — APPROVE (advance + entity sync) / SEND_BACK / REJECT
  // -------------------------------------------------------------------------

  /**
   * The heart of the entity-driven engine.
   *
   *  APPROVE   → complete the task, record the human correction into
   *              `ai_feedback_memory`, advance the instance to the next stage,
   *              write the new `targetStatusValue` into the bound NoroData row,
   *              and run the Stage Agent when the next stage is AI-owned.
   *  SEND_BACK → return the case to the SAME stage (rework) with a fresh task.
   *  REJECT    → terminate the instance/task and set the entity's rejected
   *              status value.
   *
   * The legacy `{ approved: boolean }` contract is still accepted so pre-6C
   * clients keep working.
   */
  async review(ctx: SecurityContext, taskId: string, raw: unknown) {
    const body = this.parseReviewBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [task] = await tx
        .select({
          id: noroflowTasks.id,
          instanceId: noroflowTasks.instanceId,
          stageKey: noroflowTasks.stageKey,
          assigneeMembershipId: noroflowTasks.assigneeMembershipId,
          decisionPayload: noroflowTasks.decisionPayload,
        })
        .from(noroflowTasks)
        .where(eq(noroflowTasks.id, taskId))
        .limit(1);
      if (!task) throw new NotFoundException("وظیفه موردنظر یافت نشد.");

      const [instance] = await tx
        .select({
          id: noroflowInstances.id,
          flowDefinitionId: noroflowInstances.flowDefinitionId,
          primaryRecordId: noroflowInstances.primaryRecordId,
          contextState: noroflowInstances.contextState,
          status: noroflowInstances.status,
        })
        .from(noroflowInstances)
        .where(eq(noroflowInstances.id, task.instanceId))
        .limit(1);
      if (!instance) throw new NotFoundException("نمونه فرآیند یافت نشد.");
      if (instance.status !== "RUNNING") {
        throw new BadRequestException("این فرآیند بسته شده است و قابل بررسی نیست.");
      }

      const [definition] = await tx
        .select({
          title: noroflowDefinitions.title,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, instance.flowDefinitionId))
        .limit(1);
      if (!definition) throw new NotFoundException("تعریف فرآیند یافت نشد.");

      const sla = parseSlaConfig(definition.slaConfig);
      const stages = parseStages(definition.nodesConfig, sla.defaultSlaHours ?? 24);
      const currentStage = findStage(stages, task.stageKey);
      const context = readContext(instance.contextState);
      const payload = context.recordPayload ?? {};
      const entityStatusField: string | null = context.entityStatusField ?? sla.entityStatusField ?? null;
      const tableId: string | null = context.entityTableId ?? sla.linkedTableId ?? null;

      const [assignee] = await tx
        .select({ memberType: tenantMemberships.memberType })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, task.assigneeMembershipId))
        .limit(1);

      const finalDecision = body.correctedOutput ?? task.decisionPayload ?? {};

      // Self-learning loop: record human corrections against an AI agent output.
      if (assignee?.memberType === "AI_AGENT" && body.correctedOutput) {
        await tx.insert(aiFeedbackMemory).values({
          tenantId: ctx.tenantId,
          agentMembershipId: task.assigneeMembershipId,
          correctedByMembershipId: ctx.actorMembershipId,
          targetModule: "NOROFLOW",
          sourceEntityId: instance.primaryRecordId ?? instance.id,
          inputContextSummary: `بررسی مرحله «${currentStage?.title ?? task.stageKey}» در فرآیند «${definition.title}»`,
          aiOriginalOutput: task.decisionPayload ?? {},
          humanCorrectedOutput: body.correctedOutput,
          extractedRule: body.extractedRule ?? "",
          contextEmbedding: placeholderEmbedding(JSON.stringify(body.correctedOutput)),
        });
      }

      const reviewedPayload: TaskDecisionPayload = {
        ...(isRecord(task.decisionPayload) ? task.decisionPayload : {}),
        humanReview: { decision: body.decision, note: body.note, at: new Date().toISOString() },
      };

      if (body.decision === "REJECT") {
        return this.rejectCase(tx, ctx, {
          taskId,
          taskAssigneeId: task.assigneeMembershipId,
          instanceId: instance.id,
          stage: currentStage,
          stages,
          recordId: instance.primaryRecordId,
          tableId,
          statusField: entityStatusField,
          rejectedStatusValue: sla.rejectedStatusValue ?? null,
          context,
          payload,
          note: body.note,
          reviewedPayload,
        });
      }

      if (body.decision === "SEND_BACK") {
        return this.sendBackCase(tx, ctx, {
          taskId,
          instanceId: instance.id,
          stage: currentStage,
          stages,
          recordId: instance.primaryRecordId,
          tableId,
          recordPayload: payload,
          context,
          note: body.note,
          reviewedPayload,
        });
      }

      return this.approveCase(tx, ctx, {
        taskId,
        instanceId: instance.id,
        currentStage,
        stages,
        definitionTitle: definition.title,
        recordId: instance.primaryRecordId,
        tableId,
        statusField: entityStatusField,
        completedStatusValue: sla.completedStatusValue ?? null,
        context,
        payload,
        note: body.note,
        reviewedPayload,
      });
    });
  }

  /** APPROVE — advance to the next stage (or complete) + sync entity status. */
  private async approveCase(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      taskId: string;
      instanceId: string;
      currentStage: FlowStage | null;
      stages: FlowStage[];
      definitionTitle: string;
      recordId: string | null;
      tableId: string | null;
      statusField: string | null;
      completedStatusValue: string | null;
      context: InstanceContextState;
      payload: Record<string, unknown>;
      note?: string;
      reviewedPayload: TaskDecisionPayload;
    },
  ) {
    await tx
      .update(noroflowTasks)
      .set({ status: "APPROVED", completedAt: new Date(), decisionPayload: input.reviewedPayload })
      .where(eq(noroflowTasks.id, input.taskId));

    const fromStatus =
      (input.statusField ? String(input.payload[input.statusField] ?? "") : "") || null;
    const successor = input.currentStage ? nextStage(input.stages, input.currentStage.id) : null;

    // ---- Terminal stage: complete the instance and write the completed status.
    if (!successor) {
      const finalStatus = input.completedStatusValue ?? input.currentStage?.targetStatusValue ?? null;
      const history = [
        ...(input.context.history ?? []),
        buildHistoryEntry(
          input.currentStage ??
            { id: "completed", title: "پایان", targetStatusValue: finalStatus ?? "" } as FlowStage,
          ctx.actorMembershipId,
          "APPROVE",
          fromStatus,
          finalStatus,
          input.note,
        ),
      ];

      await tx
        .update(noroflowInstances)
        .set({
          status: "COMPLETED",
          completedAt: new Date(),
          contextState: { ...input.context, history, recordPayload: input.payload },
        })
        .where(eq(noroflowInstances.id, input.instanceId));

      await this.syncEntityStatus(tx, ctx, {
        recordId: input.recordId,
        tableId: input.tableId,
        statusField: input.statusField,
        statusValue: finalStatus,
        instanceId: input.instanceId,
      });

      return {
        taskId: input.taskId,
        decision: "APPROVE" as const,
        status: "COMPLETED",
        nextStageKey: null,
        nextStageTitle: null,
        targetStatusValue: finalStatus,
        stageAgentRan: false,
      };
    }

    // ---- Advance to the successor stage (condition rule may skip it).
    const conditionOk = evaluateCondition(successor.conditionRule, input.payload);
    const effectiveStage = conditionOk ? successor : nextStage(input.stages, successor.id);

    if (!effectiveStage) {
      const finalStatus = input.completedStatusValue ?? null;
      await tx
        .update(noroflowInstances)
        .set({
          status: "COMPLETED",
          completedAt: new Date(),
          contextState: {
            ...input.context,
            history: [
              ...(input.context.history ?? []),
              buildHistoryEntry(successor, ctx.actorMembershipId, "APPROVE", fromStatus, finalStatus),
            ],
            recordPayload: input.payload,
          },
        })
        .where(eq(noroflowInstances.id, input.instanceId));

      await this.syncEntityStatus(tx, ctx, {
        recordId: input.recordId,
        tableId: input.tableId,
        statusField: input.statusField,
        statusValue: finalStatus,
        instanceId: input.instanceId,
      });

      return {
        taskId: input.taskId,
        decision: "APPROVE" as const,
        status: "COMPLETED",
        nextStageKey: null,
        nextStageTitle: null,
        targetStatusValue: finalStatus,
        stageAgentRan: false,
      };
    }

    const history = [
      ...(input.context.history ?? []),
      buildHistoryEntry(
        effectiveStage,
        ctx.actorMembershipId,
        "APPROVE",
        fromStatus,
        effectiveStage.targetStatusValue,
        input.note,
      ),
    ];

    await tx
      .update(noroflowInstances)
      .set({
        currentStageKey: effectiveStage.id,
        contextState: { ...input.context, history, recordPayload: input.payload },
      })
      .where(eq(noroflowInstances.id, input.instanceId));

    // Create the successor task (runs the Stage Agent when it is AI-owned).
    const created = await this.createStageTask(tx, ctx, {
      instanceId: input.instanceId,
      stage: effectiveStage,
      tableId: input.tableId ?? "",
      recordId: input.recordId ?? "",
      recordPayload: input.payload,
      fallbackAssigneeId: ctx.actorMembershipId,
    });

    // Entity-driven progression: write the successor's target status.
    await this.syncEntityStatus(tx, ctx, {
      recordId: input.recordId,
      tableId: input.tableId,
      statusField: input.statusField,
      statusValue: effectiveStage.targetStatusValue,
      instanceId: input.instanceId,
    });

    await domainEventBus.dispatch(
      {
        type: "flow.stage_entered",
        ctx,
        payload: {
          instanceId: input.instanceId,
          definitionId: "",
          recordId: input.recordId,
          tableId: input.tableId,
          stageKey: effectiveStage.id,
          stageTitle: effectiveStage.title,
          targetStatusValue: effectiveStage.targetStatusValue,
          assigneeMembershipId: created.assigneeMembershipId,
          assigneeType: effectiveStage.assigneeType,
        } satisfies FlowStageEnteredPayload,
      },
      tx,
    );

    return {
      taskId: input.taskId,
      decision: "APPROVE" as const,
      status: "RUNNING",
      nextStageKey: effectiveStage.id,
      nextStageTitle: effectiveStage.title,
      targetStatusValue: effectiveStage.targetStatusValue,
      stageAgentRan: effectiveStage.assigneeType === "AI_AGENT",
      nextTaskId: created.taskId,
    };
  }

  /** SEND_BACK — rework: close this task and re-open the SAME stage. */
  private async sendBackCase(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      taskId: string;
      instanceId: string;
      stage: FlowStage | null;
      stages: FlowStage[];
      recordId: string | null;
      tableId: string | null;
      recordPayload: Record<string, unknown>;
      context: InstanceContextState;
      note?: string;
      reviewedPayload: TaskDecisionPayload;
    },
  ) {
    await tx
      .update(noroflowTasks)
      .set({
        status: "IN_PROGRESS",
        completedAt: new Date(),
        decisionPayload: input.reviewedPayload,
        ...(input.note ? { reasoningSummary: `بازگشت برای اصلاح: ${input.note}` } : {}),
      })
      .where(eq(noroflowTasks.id, input.taskId));

    if (!input.stage) {
      return {
        taskId: input.taskId,
        decision: "SEND_BACK" as const,
        status: "RUNNING",
        nextStageKey: null,
        nextStageTitle: null,
        targetStatusValue: null,
        stageAgentRan: false,
      };
    }

    const history = [
      ...(input.context.history ?? []),
      buildHistoryEntry(
        input.stage,
        ctx.actorMembershipId,
        "SEND_BACK",
        null,
        input.stage.targetStatusValue,
        input.note,
      ),
    ];

    await tx
      .update(noroflowInstances)
      .set({ contextState: { ...input.context, history } })
      .where(eq(noroflowInstances.id, input.instanceId));

    // A fresh task for the same stage, re-instating the same target status.
    const created = await this.createStageTask(tx, ctx, {
      instanceId: input.instanceId,
      stage: input.stage,
      tableId: input.tableId ?? "",
      recordId: input.recordId ?? "",
      recordPayload: input.recordPayload,
      fallbackAssigneeId: ctx.actorMembershipId,
    });

    return {
      taskId: input.taskId,
      decision: "SEND_BACK" as const,
      status: "RUNNING",
      nextStageKey: input.stage.id,
      nextStageTitle: input.stage.title,
      targetStatusValue: input.stage.targetStatusValue,
      stageAgentRan: input.stage.assigneeType === "AI_AGENT",
      nextTaskId: created.taskId,
    };
  }

  /** REJECT — terminate the case and write the rejected entity status. */
  private async rejectCase(
    tx: DbTransaction,
    ctx: SecurityContext,
    input: {
      taskId: string;
      taskAssigneeId: string;
      instanceId: string;
      stage: FlowStage | null;
      stages: FlowStage[];
      recordId: string | null;
      tableId: string | null;
      statusField: string | null;
      rejectedStatusValue: string | null;
      context: InstanceContextState;
      payload: Record<string, unknown>;
      note?: string;
      reviewedPayload: TaskDecisionPayload;
    },
  ) {
    await tx
      .update(noroflowTasks)
      .set({ status: "REJECTED", completedAt: new Date(), decisionPayload: input.reviewedPayload })
      .where(eq(noroflowTasks.id, input.taskId));

    const fromStatus =
      (input.statusField ? String(input.payload[input.statusField] ?? "") : "") || null;
    const rejectedStatus = input.rejectedStatusValue ?? "رد‌شده";

    const history = [
      ...(input.context.history ?? []),
      buildHistoryEntry(
        input.stage ?? ({ id: "rejected", title: "رد", targetStatusValue: rejectedStatus } as FlowStage),
        ctx.actorMembershipId,
        "REJECT",
        fromStatus,
        rejectedStatus,
        input.note,
      ),
    ];

    await tx
      .update(noroflowInstances)
      .set({
        status: "REJECTED",
        completedAt: new Date(),
        contextState: { ...input.context, history, recordPayload: input.payload },
      })
      .where(eq(noroflowInstances.id, input.instanceId));

    await this.syncEntityStatus(tx, ctx, {
      recordId: input.recordId,
      tableId: input.tableId,
      statusField: input.statusField,
      statusValue: rejectedStatus,
      instanceId: input.instanceId,
    });

    return {
      taskId: input.taskId,
      decision: "REJECT" as const,
      status: "REJECTED",
      nextStageKey: null,
      nextStageTitle: null,
      targetStatusValue: rejectedStatus,
      stageAgentRan: false,
    };
  }

  // -------------------------------------------------------------------------
  // Internals — parsing + batched loaders
  // -------------------------------------------------------------------------

  /**
   * Normalizes the review body. Accepts BOTH the new `decision` contract and
   * the legacy `approved: boolean`, so older clients keep working.
   */
  private parseReviewBody(raw: unknown): ReviewTaskBody & { decision: ReviewDecision } {
    const body = (raw ?? {}) as Record<string, unknown>;

    let decision: ReviewDecision;
    if (body.decision === "APPROVE" || body.decision === "REJECT" || body.decision === "SEND_BACK") {
      decision = body.decision;
    } else if (typeof body.approved === "boolean") {
      decision = body.approved ? "APPROVE" : "REJECT";
    } else {
      throw new BadRequestException("مقدار decision (تایید/رد/بازگشت) لازم است.");
    }

    const correctedOutput =
      body.correctedOutput && typeof body.correctedOutput === "object"
        ? (body.correctedOutput as Record<string, unknown>)
        : undefined;
    const extractedRule = typeof body.extractedRule === "string" ? body.extractedRule : undefined;
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : undefined;

    return { decision, correctedOutput, extractedRule, note };
  }

  /** Loads the bound table (+ parsed columns) or `null`. */
  private async loadTable(tx: DbTransaction, tableId: string) {
    const [table] = await tx
      .select({
        id: norodataTables.id,
        name: norodataTables.name,
        columnsSchema: norodataTables.columnsSchema,
      })
      .from(norodataTables)
      .where(eq(norodataTables.id, tableId))
      .limit(1);
    if (!table) return null;
    return {
      id: table.id,
      name: table.name,
      columns: readColumnsSchema(table.columnsSchema).columns,
    };
  }

  /** Reads a bound entity's JSONB row (returns `null` payload when missing). */
  private async loadRecordPayload(
    tx: DbTransaction,
    recordId: string,
  ): Promise<{ payload: Record<string, unknown> | null; tableId: string | null }> {
    const [record] = await tx
      .select({ data: norodataRecords.data, tableId: norodataRecords.tableId })
      .from(norodataRecords)
      .where(eq(norodataRecords.id, recordId))
      .limit(1);
    if (!record) return { payload: null, tableId: null };
    return { payload: readRecordValues(record.data), tableId: record.tableId };
  }

  /** Batched instance-context loader (definition + stages + record coords). */
  private async loadInstanceContexts(tx: DbTransaction, instanceIds: string[]) {
    if (instanceIds.length === 0) return [];
    const rows = await tx
      .select({
        id: noroflowInstances.id,
        flowDefinitionId: noroflowInstances.flowDefinitionId,
        primaryRecordId: noroflowInstances.primaryRecordId,
        contextState: noroflowInstances.contextState,
      })
      .from(noroflowInstances)
      .where(inArray(noroflowInstances.id, instanceIds));

    const definitionIds = [...new Set(rows.map((row) => row.flowDefinitionId))];
    const definitions = await this.loadDefinitions(tx, definitionIds);
    const stageMap = new Map(definitions.map((d) => [d.id, d.stages]));

    return rows.map((row) => {
      const context = readContext(row.contextState);
      return {
        instanceId: row.id,
        definitionId: row.flowDefinitionId,
        primaryRecordId: row.primaryRecordId,
        primaryTableId: context.entityTableId ?? null,
        entityStatusField: context.entityStatusField ?? null,
        stages: stageMap.get(row.flowDefinitionId) ?? [],
      };
    });
  }

  /** Batched definition loader returning parsed stages + entity binding. */
  private async loadDefinitions(tx: DbTransaction, definitionIds: string[]) {
    if (definitionIds.length === 0) return [];
    const rows = await tx
      .select({
        id: noroflowDefinitions.id,
        title: noroflowDefinitions.title,
        nodesConfig: noroflowDefinitions.nodesConfig,
        slaConfig: noroflowDefinitions.slaConfig,
      })
      .from(noroflowDefinitions)
      .where(inArray(noroflowDefinitions.id, definitionIds));

    return rows.map((row) => {
      const sla = parseSlaConfig(row.slaConfig);
      return {
        id: row.id,
        title: row.title,
        linkedTableId: sla.linkedTableId ?? null,
        entityStatusField: sla.entityStatusField ?? null,
        stages: parseStages(row.nodesConfig, sla.defaultSlaHours ?? 24),
      };
    });
  }

  /** Batched record loader keyed by id, for the embedded entity preview. */
  private async loadRecords(tx: DbTransaction, recordIds: string[]) {
    const map = new Map<
      string,
      { id: string; tableId: string; data: Record<string, unknown>; updatedAt: Date }
    >();
    if (recordIds.length === 0) return map;

    const rows = await tx
      .select({
        id: norodataRecords.id,
        tableId: norodataRecords.tableId,
        data: norodataRecords.data,
        updatedAt: norodataRecords.updatedAt,
      })
      .from(norodataRecords)
      .where(inArray(norodataRecords.id, recordIds));

    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        tableId: row.tableId,
        data: readRecordValues(row.data),
        updatedAt: row.updatedAt,
      });
    }
    return map;
  }

  /** Unwraps a definition row into the API-facing `DefinitionView`. */
  private toDefinitionView(
    row: {
      id: string;
      title: string;
      nodesConfig: unknown;
      slaConfig: unknown;
      isActive: boolean;
      alignedGoalId: string | null;
      createdAt: Date;
    },
    tableNames: Map<string, string>,
    activeInstances: number,
  ): DefinitionView {
    const sla = parseSlaConfig(row.slaConfig);
    const raw = isRecord(row.slaConfig) ? row.slaConfig : {};
    const source: DefinitionSource =
      raw.source === "AI" || raw.source === "TEMPLATE" || raw.source === "MARKETPLACE"
        ? (raw.source as DefinitionSource)
        : "MANUAL";

    return {
      id: row.id,
      title: row.title,
      isActive: row.isActive,
      alignedGoalId: row.alignedGoalId,
      createdAt: row.createdAt,
      linkedTableId: sla.linkedTableId ?? null,
      linkedTableName: sla.linkedTableId ? tableNames.get(sla.linkedTableId) ?? null : null,
      entityStatusField: sla.entityStatusField ?? null,
      entryStatusValue: sla.entryStatusValue ?? null,
      rejectedStatusValue: sla.rejectedStatusValue ?? null,
      completedStatusValue: sla.completedStatusValue ?? null,
      defaultSlaHours: sla.defaultSlaHours ?? 24,
      stages: parseStages(row.nodesConfig, sla.defaultSlaHours ?? 24),
      source,
      activeInstances,
    };
  }
}

// ---------------------------------------------------------------------------
// Module-level pure helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Unwraps `norodata_records.data` — accepts a bare object or `{ values: {...} }`. */
function readRecordValues(raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) return {};
  const values = raw.values;
  if (isRecord(values)) return values;
  const data = raw.data;
  if (isRecord(data)) return data;
  return raw;
}

/** Reads the instance context, always returning a usable object. */
function readContext(raw: unknown): InstanceContextState {
  return isRecord(raw) ? (raw as InstanceContextState) : {};
}

function readAiSuggestion(raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw)) return null;
  const suggestion = raw.aiSuggestedOutput;
  return isRecord(suggestion) ? suggestion : null;
}

function readAiSummary(raw: unknown): TaskDecisionPayload["aiSummary"] | null {
  if (!isRecord(raw)) return null;
  const summary = raw.aiSummary;
  return isRecord(summary) ? (summary as TaskDecisionPayload["aiSummary"]) : null;
}

/** `PENDING` / `IN_PROGRESS` / `NEEDS_HUMAN_REVIEW` are the open task states. */
function isOpenTaskStatus(status: string): boolean {
  return status === "PENDING" || status === "IN_PROGRESS" || status === "NEEDS_HUMAN_REVIEW";
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 3_600_000);
}

/** Maps the ordered stages + the active stage key into a stepper array. */
function buildStageProgress(stages: FlowStage[], currentStageKey: string) {
  const currentIndex = stages.findIndex((stage) => stage.id === currentStageKey);
  return stages.map((stage, index) => ({
    key: stage.id,
    title: stage.title,
    order: index,
    targetStatusValue: stage.targetStatusValue,
    assigneeType: stage.assigneeType,
    slaHours: stage.slaHours,
    isCurrent: stage.id === currentStageKey,
    isComplete: currentIndex >= 0 && index < currentIndex,
  }));
}

/** Appends an immutable audit entry to the instance history. */
function buildHistoryEntry(
  stage: FlowStage,
  actorMembershipId: string | null,
  decision: StageHistoryEntry["decision"],
  fromStatusValue: string | null,
  toStatusValue: string | null,
  note?: string,
): StageHistoryEntry {
  return {
    stageKey: stage.id,
    stageTitle: stage.title,
    actorMembershipId,
    decision,
    fromStatusValue,
    toStatusValue,
    ...(note ? { note } : {}),
    at: new Date().toISOString(),
  };
}


/** True only for a canonical 8-4-4-4-12 UUID (used to null out log FKs). */
function isValidUuid(value: string | null): value is string {
  return Boolean(value) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value!);
}

