import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  agentModuleTriggers,
  aiFeedbackMemory,
  noroflowDefinitions,
  noroflowInstances,
  noroflowTasks,
  noroformSubmissions,
  tenantMemberships,
  type SecurityContext,
} from "@noroset/db";
import { placeholderEmbedding } from "../../common/embeddings";
import { DatabaseService } from "../../database/database.service";
import { domainEventBus, type FormSubmittedPayload } from "../core/events";

export interface ReviewTaskBody {
  approved: boolean;
  correctedOutput?: Record<string, unknown>;
  extractedRule?: string;
}

@Injectable()
export class NoroFlowService {
  constructor(private readonly databaseService: DatabaseService) {
    domainEventBus.register("form.submitted", async (event, tx) => {
      const payload = event.payload as FormSubmittedPayload;
      if (!payload.linkedFlowId) return;

      const [flow] = await tx
        .select({ id: noroflowDefinitions.id, nodesConfig: noroflowDefinitions.nodesConfig })
        .from(noroflowDefinitions)
        .where(eq(noroflowDefinitions.id, payload.linkedFlowId))
        .limit(1);
      if (!flow) return;

      const firstStage = extractFirstStage(flow.nodesConfig);
      const instanceId = randomUUID();

      await tx.insert(noroflowInstances).values({
        id: instanceId,
        tenantId: event.ctx.tenantId,
        flowDefinitionId: payload.linkedFlowId,
        initiatedByMembershipId: payload.submittedByMembershipId,
        sourceSubmissionId: payload.submissionId,
        currentStageKey: firstStage,
        status: "RUNNING",
        contextState: payload.submissionPayload,
      });

      await tx
        .update(noroformSubmissions)
        .set({ spawnedFlowInstanceId: instanceId })
        .where(eq(noroformSubmissions.id, payload.submissionId));

      const [trigger] = await tx
        .select({ agentMembershipId: agentModuleTriggers.agentMembershipId })
        .from(agentModuleTriggers)
        .where(
          and(
            eq(agentModuleTriggers.tenantId, event.ctx.tenantId),
            eq(agentModuleTriggers.targetModule, "NOROFLOW"),
            eq(agentModuleTriggers.targetEntityId, payload.linkedFlowId),
            eq(agentModuleTriggers.triggerEvent, "ON_STAGE_ENTER"),
            eq(agentModuleTriggers.isActive, true),
          ),
        )
        .limit(1);

      const assigneeMembershipId =
        trigger?.agentMembershipId ?? payload.submittedByMembershipId ?? event.ctx.actorMembershipId;

      await tx.insert(noroflowTasks).values({
        id: randomUUID(),
        tenantId: event.ctx.tenantId,
        instanceId,
        stageKey: firstStage,
        assigneeMembershipId,
        stageFormId: payload.schemaId,
        status: "NEEDS_HUMAN_REVIEW",
        confidenceScore: "0.500",
        reasoningSummary: "خروجی اولیه هوش مصنوعی آماده بررسی انسانی است.",
        decisionPayload: payload.submissionPayload,
      });
    });
  }

  private get db() {
    return this.databaseService.db;
  }

  async listTasks(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, (tx) =>
      tx
        .select({
          id: noroflowTasks.id,
          instanceId: noroflowTasks.instanceId,
          stageKey: noroflowTasks.stageKey,
          assigneeMembershipId: noroflowTasks.assigneeMembershipId,
          status: noroflowTasks.status,
          confidenceScore: noroflowTasks.confidenceScore,
          reasoningSummary: noroflowTasks.reasoningSummary,
          decisionPayload: noroflowTasks.decisionPayload,
          createdAt: noroflowTasks.createdAt,
          completedAt: noroflowTasks.completedAt,
        })
        .from(noroflowTasks)
        .where(eq(noroflowTasks.tenantId, ctx.tenantId))
        .orderBy(desc(noroflowTasks.createdAt)),
    );
  }

  async review(ctx: SecurityContext, taskId: string, raw: unknown) {
    const body = this.parseReviewBody(raw);
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [task] = await tx
        .select({
          id: noroflowTasks.id,
          instanceId: noroflowTasks.instanceId,
          assigneeMembershipId: noroflowTasks.assigneeMembershipId,
          decisionPayload: noroflowTasks.decisionPayload,
        })
        .from(noroflowTasks)
        .where(eq(noroflowTasks.id, taskId))
        .limit(1);
      if (!task) throw new NotFoundException("وظیفه موردنظر یافت نشد.");

      const [assignee] = await tx
        .select({ memberType: tenantMemberships.memberType })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.id, task.assigneeMembershipId))
        .limit(1);

      const newStatus = body.approved ? "APPROVED" : "REJECTED";
      const finalDecision = body.correctedOutput ?? task.decisionPayload ?? {};

      await tx
        .update(noroflowTasks)
        .set({ status: newStatus, completedAt: new Date(), decisionPayload: finalDecision })
        .where(eq(noroflowTasks.id, taskId));

      // Self-learning loop: record human corrections against an AI agent's output.
      if (assignee?.memberType === "AI_AGENT" && body.correctedOutput) {
        await tx.insert(aiFeedbackMemory).values({
          tenantId: ctx.tenantId,
          agentMembershipId: task.assigneeMembershipId,
          correctedByMembershipId: ctx.actorMembershipId,
          targetModule: "NOROFLOW",
          sourceEntityId: task.instanceId,
          inputContextSummary: "بررسی وظیفه گردش‌کار",
          aiOriginalOutput: task.decisionPayload ?? {},
          humanCorrectedOutput: body.correctedOutput,
          extractedRule: body.extractedRule ?? "",
          contextEmbedding: placeholderEmbedding(JSON.stringify(body.correctedOutput)),
        });
      }

      return { taskId, status: newStatus };
    });
  }

  private parseReviewBody(raw: unknown): ReviewTaskBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    if (typeof body.approved !== "boolean") {
      throw new BadRequestException("مقدار approved لازم است.");
    }
    const correctedOutput =
      body.correctedOutput && typeof body.correctedOutput === "object"
        ? (body.correctedOutput as Record<string, unknown>)
        : undefined;
    const extractedRule = typeof body.extractedRule === "string" ? body.extractedRule : undefined;
    return { approved: body.approved, correctedOutput, extractedRule };
  }
}

function extractFirstStage(nodesConfig: unknown): string {
  if (Array.isArray(nodesConfig) && nodesConfig.length > 0) {
    const first = nodesConfig[0] as Record<string, unknown>;
    if (typeof first.stage === "string") return first.stage;
  }
  return "start";
}
