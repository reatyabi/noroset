import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import {
  aiTenantSettings,
  norodataRecords,
  norodataTables,
  noroflowDefinitions,
  noroflowInstances,
  noroflowTasks,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { LlmConfigService } from "../ai-fabric/llm-config.service";
import { LlmGatewayService } from "../ai-fabric/llm-gateway.service";
import { llmCaseSummarySchema, llmFlowDefinitionSchema, safeParse } from "../ai-fabric/llm-contracts";
import { PiiRedactorService, type PiiCategory } from "../ai-fabric/pii-redactor.service";
import { findStatusColumn, readColumnsSchema, type NoroDataColumn } from "../core/column-schema";
import {
  buildCaseSummary,
  generateFlowDefinition,
  safeStageKey,
  suggestEntityStatusField,
} from "./noroflow-ai.engine";
import {
  computeSla,
  findStage,
  parseSlaConfig,
  parseStages,
  type FlowStage,
  type InstanceContextState,
  type TaskDecisionPayload,
} from "./noroflow-schema";

/** Provenance of an AI result — the live gateway or the deterministic fallback. */
export type FlowAiSource = "llm-gateway" | "deterministic-engine";

/**
 * System prompts for the live gateway. Both demand a single strict JSON object;
 * the gateway extracts the first balanced `{...}` and Zod-validates it.
 */
const NOROFLOW_FLOW_SYSTEM_PROMPT = [
  "شما طراح فرآیند سازمانی نوروست هستید.",
  "بر پایه درخواست کاربر، یک گردش کار چندمرحله‌ای فارسی پیشنهاد دهید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر و بدون متن اضافه برگردانید با این ساختار:",
  '{"title": string, "description": string, "entityStatusField": string (نام فیلد وضعیت),',
  '"entryStatusValue": string, "completedStatusValue": string,',
  '"stages": [{"key": string (انگلیسی snake_case), "title": string (فارسی),',
  '"assigneeType": "ROLE"|"AI_AGENT"|"SPECIFIC_USER", "slaHours": number,',
  '"instructions": string, "targetStatusValue": string}]}',
  "حداکثر ۸ مرحله بازگردانید و ترتیب مراحل را منطقی نگه دارید.",
].join("\n");

const NOROFLOW_SUMMARY_SYSTEM_PROMPT = [
  "شما کارشناس تحلیل پرونده نوروست هستید و یک خلاصه مدیریتی سه‌سطری فارسی می‌نویسید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر برگردانید با این ساختار:",
  '{"summary": [string, string, string], "referralNote": string (متن اداری ارجاع)}',
  "دقیقاً سه سطر خلاصه بنویسید و به توکن‌های ماسک‌شده مانند [MASKED_NID] اشاره نکنید.",
].join("\n");


/**
 * NoroFlow General AI Skills — always charged at `1x` (base NoroAI, no
 * specialized agent multiplier) through the INTERACTIVE channel, which checks
 * the per-member quota in `tenant_memberships.permissions`.
 *
 * Vertical Slice 9: flow generation and task summarization now run against the
 * live `LlmGatewayService`; every payload is passed through
 * `PiiRedactorService.redact()` before leaving the server. When no LLM is
 * configured, or the model call fails, the deterministic engine serves the same
 * response shape. The credit deduction is real and happens inside the caller's
 * ACID transaction.
 */
@Injectable()
export class NoroFlowAiService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
    private readonly llmGateway: LlmGatewayService,
    private readonly llmConfig: LlmConfigService,
    private readonly redactor: PiiRedactorService,
  ) {}


  /**
   * `1x` Persian prompt → a structured, entity-aware multi-stage workflow.
   *
   * When `linkedTableId` is supplied, the generated stages reuse the bound
   * table's real status-column options as `targetStatusValue`, so the draft is
   * immediately coherent with the entity's state machine.
   */
  async generateFlow(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const linkedTableId = typeof body.linkedTableId === "string" ? body.linkedTableId : null;
    if (prompt.length < 3) {
      throw new BadRequestException("برای طراحی هوشمند، توضیح فرآیند موردنیاز را وارد کنید.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const charge = await this.chargeInteractive(tx, ctx);

      const table = linkedTableId ? await this.loadTable(tx, linkedTableId) : null;
      const statusColumn = table ? findStatusColumn(table.columns, null) : null;

      const draft = generateFlowDefinition(prompt, {
        tableName: table?.name ?? null,
        statusColumn,
      });

      // Live LLM path; the deterministic draft is the fallback.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: FlowAiSource = "deterministic-engine";
      let model: string | null = null;
      let title = draft.title;
      let description = draft.description;
      let entityStatusField = draft.entityStatusField || (table ? suggestEntityStatusField(table.columns) : null) || "status";
      let entryStatusValue = draft.entryStatusValue;
      let completedStatusValue = draft.completedStatusValue;
      let stages = draft.stages;

      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            prompt,
            linkedTableName: table?.name ?? null,
            availableStatusOptions: statusColumn?.options ?? [],
          },
          rules,
        );
        const result = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROFLOW_FLOW_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmFlowDefinitionSchema, json),
          maxTokens: 1800,
        });
        if (result.ok && result.data) {
          source = "llm-gateway";
          model = result.model;
          title = result.data.title;
          description = result.data.description ?? "";
          entityStatusField = result.data.entityStatusField || entityStatusField;
          entryStatusValue = result.data.entryStatusValue ?? entryStatusValue;
          completedStatusValue = result.data.completedStatusValue ?? completedStatusValue;
          stages = result.data.stages.map<FlowStage>((stage, index) => ({
            id: safeStageKey(stage.key, index + 1),
            order: index + 1,
            title: stage.title,
            targetStatusValue: stage.targetStatusValue ?? entryStatusValue,
            assigneeType: stage.assigneeType ?? "ROLE",
            slaHours: stage.slaHours ?? 24,
            instructions: stage.instructions ?? "",
          }));
        }
      }

      return {
        prompt,
        title,
        description,
        entityStatusField,
        entryStatusValue,
        completedStatusValue,
        stages,
        linkedTableId,
        linkedTableName: table?.name ?? null,
        availableStatusOptions: statusColumn?.options ?? [],
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
      };
    });
  }

  /**
   * `1x` Concise 3-line executive case summary + a suggested Persian
   * administrative referral note for a cartable task.
   *
   * The result is persisted into `noroflow_tasks.decision_payload.aiSummary`
   * (existing JSONB column) so the inbox renders it without recomputation.
   */
  async summarizeTask(ctx: SecurityContext, taskId: string) {
    if (!taskId) throw new BadRequestException("شناسه وظیفه لازم است.");

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [task] = await tx
        .select({
          id: noroflowTasks.id,
          instanceId: noroflowTasks.instanceId,
          stageKey: noroflowTasks.stageKey,
          decisionPayload: noroflowTasks.decisionPayload,
          dueAt: noroflowTasks.dueAt,
          createdAt: noroflowTasks.createdAt,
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
        })
        .from(noroflowInstances)
        .where(eq(noroflowInstances.id, task.instanceId))
        .limit(1);
      if (!instance) throw new NotFoundException("نمونه فرآیند یافت نشد.");

      const [definition] = await tx
        .select({
          title: noroflowDefinitions.title,
          nodesConfig: noroflowDefinitions.nodesConfig,
          slaConfig: noroflowDefinitions.slaConfig,
        })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, instance.flowDefinitionId))
        .limit(1);

      const charge = await this.chargeInteractive(tx, ctx);

      const sla = definition ? parseSlaConfig(definition.slaConfig) : null;
      const stages = definition
        ? parseStages(definition.nodesConfig, sla?.defaultSlaHours ?? 24)
        : [];
      const stage = findStage(stages, task.stageKey);
      const context = (instance.contextState ?? {}) as InstanceContextState;

      const table = sla?.linkedTableId ? await this.loadTable(tx, sla.linkedTableId) : null;
      const columns: NoroDataColumn[] = table?.columns ?? [];

      const payload = await this.loadRecordPayload(tx, instance.primaryRecordId, context);
      const metrics = computeSla(task.dueAt, task.createdAt);

      const result = buildCaseSummary({
        instanceTitle: definition?.title ?? "پرونده",
        stageTitle: stage?.title ?? task.stageKey,
        entityLabel: table?.name ?? "پرونده",
        payload,
        columns,
        slaLabel: slaLabelOf(metrics.slaStatus, metrics.remainingHours),
      });

      // Live LLM path over the redacted case payload; deterministic summary falls back.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: FlowAiSource = "deterministic-engine";
      let model: string | null = null;
      let summary = result.summary;
      let referralNote = result.referralNote;

      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            instanceTitle: definition?.title ?? "پرونده",
            stageTitle: stage?.title ?? task.stageKey,
            entityLabel: table?.name ?? "پرونده",
            payload,
            slaLabel: slaLabelOf(metrics.slaStatus, metrics.remainingHours),
          },
          rules,
        );
        const llm = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROFLOW_SUMMARY_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmCaseSummarySchema, json),
          maxTokens: 900,
        });
        if (llm.ok && llm.data) {
          source = "llm-gateway";
          model = llm.model;
          summary = llm.data.summary;
          referralNote = llm.data.referralNote;
        }
      }

      const generatedAt = new Date().toISOString();
      const existingPayload =
        task.decisionPayload && typeof task.decisionPayload === "object"
          ? (task.decisionPayload as TaskDecisionPayload)
          : {};

      await tx
        .update(noroflowTasks)
        .set({
          decisionPayload: {
            ...existingPayload,
            aiSummary: { summary, referralNote, generatedAt, source, model },
          } satisfies TaskDecisionPayload,
        })
        .where(eq(noroflowTasks.id, taskId));

      return {
        taskId,
        instanceId: instance.id,
        stageTitle: stage?.title ?? task.stageKey,
        summary,
        referralNote,
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
      };
    });
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  /**
   * Reads the tenant's `pii_redaction_rules` (existing Zone 4 JSONB column) to
   * decide which categories the redactor masks before any outbound LLM call.
   */
  private async readRedactionRules(tx: DbTransaction, tenantId: string): Promise<PiiCategory[]> {
    const [settings] = await tx
      .select({ piiRedactionRules: aiTenantSettings.piiRedactionRules })
      .from(aiTenantSettings)
      .where(eq(aiTenantSettings.tenantId, tenantId))
      .limit(1);
    return this.redactor.rulesFrom(settings?.piiRedactionRules);
  }

  private async chargeInteractive(tx: DbTransaction, ctx: SecurityContext) {
    const charge = await this.creditMeter.charge(tx, { ctx, channel: "INTERACTIVE", baseCost: 1 });
    if (!charge.allowed) {
      throw new ForbiddenException(charge.reason ?? "شارژ اعتبار برای این عملیات ممکن نیست.");
    }
    return charge;
  }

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

  /** Prefers the live entity row; falls back to the instance's frozen snapshot. */
  private async loadRecordPayload(
    tx: DbTransaction,
    recordId: string | null,
    context: InstanceContextState,
  ): Promise<Record<string, unknown>> {
    if (recordId) {
      const [record] = await tx
        .select({ data: norodataRecords.data })
        .from(norodataRecords)
        .where(eq(norodataRecords.id, recordId))
        .limit(1);
      if (record?.data && typeof record.data === "object" && !Array.isArray(record.data)) {
        return record.data as Record<string, unknown>;
      }
    }
    return context.recordPayload ?? {};
  }
}

/** Persian SLA phrasing for the summary line and the referral note. */
function slaLabelOf(status: string, remainingHours: number | null): string {
  if (status === "BREACHED") return "از مهلت گذشته است (نقض SLA)";
  if (remainingHours === null) return "بدون مهلت تعیین‌شده";
  if (status === "AT_RISK") return `در آستانه نقض مهلت با ${remainingHours} ساعت باقی‌مانده`;
  return `در محدوده مجاز با ${remainingHours} ساعت باقی‌مانده`;
}
