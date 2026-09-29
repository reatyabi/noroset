import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  coreStrategicGoals,
  norodataRecords,
  noroflowTasks,
  noroformSubmissions,
  nororeportDashboards,
  nororeportRcaInsights,
  tenantMemberships,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { domainEventBus, type GoalKpiDriftedPayload } from "../core/events";

export type DriftStatus = "ON_TRACK" | "AT_RISK" | "OFF_TRACK" | "ACHIEVED";

export interface EvaluateGoalBody {
  currentValue: number;
  bottleneckModule?: string;
  bottleneckEntityId?: string;
  findingSummary?: string;
  suggestedAction?: Record<string, unknown>;
}

@Injectable()
export class NoroReportService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
  ) {}

  private get db() {
    return this.databaseService.db;
  }

  async overview(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const goals = await tx
        .select({
          id: coreStrategicGoals.id,
          title: coreStrategicGoals.title,
          metricUnit: coreStrategicGoals.metricUnit,
          targetValue: coreStrategicGoals.targetValue,
          currentValue: coreStrategicGoals.currentValue,
          evaluationQueryConfig: coreStrategicGoals.evaluationQueryConfig,
          periodStart: coreStrategicGoals.periodStart,
          periodEnd: coreStrategicGoals.periodEnd,
          status: coreStrategicGoals.status,
          createdAt: coreStrategicGoals.createdAt,
        })
        .from(coreStrategicGoals)
        .where(eq(coreStrategicGoals.tenantId, ctx.tenantId))
        .orderBy(coreStrategicGoals.createdAt);

      const dashboards = await tx
        .select({
          id: nororeportDashboards.id,
          strategicGoalId: nororeportDashboards.strategicGoalId,
          title: nororeportDashboards.title,
          widgetsConfig: nororeportDashboards.widgetsConfig,
          createdAt: nororeportDashboards.createdAt,
        })
        .from(nororeportDashboards)
        .where(eq(nororeportDashboards.tenantId, ctx.tenantId))
        .orderBy(nororeportDashboards.createdAt);

      const insights = await tx
        .select({
          id: nororeportRcaInsights.id,
          strategicGoalId: nororeportRcaInsights.strategicGoalId,
          bottleneckModule: nororeportRcaInsights.bottleneckModule,
          bottleneckEntityId: nororeportRcaInsights.bottleneckEntityId,
          findingSummary: nororeportRcaInsights.findingSummary,
          suggestedActionPayload: nororeportRcaInsights.suggestedActionPayload,
          isApplied: nororeportRcaInsights.isApplied,
          createdAt: nororeportRcaInsights.createdAt,
        })
        .from(nororeportRcaInsights)
        .where(eq(nororeportRcaInsights.tenantId, ctx.tenantId))
        .orderBy(desc(nororeportRcaInsights.createdAt));

      const counters = await this.liveCounters(tx, ctx.tenantId);

      return { goals, dashboards, insights, counters };
    });
  }

  async evaluateGoal(ctx: SecurityContext, goalId: string, raw: unknown) {
    const body = this.parseEvaluateBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [goal] = await tx
        .select({
          id: coreStrategicGoals.id,
          title: coreStrategicGoals.title,
          targetValue: coreStrategicGoals.targetValue,
          ownerMembershipId: coreStrategicGoals.ownerMembershipId,
        })
        .from(coreStrategicGoals)
        .where(eq(coreStrategicGoals.id, goalId))
        .limit(1);
      if (!goal) throw new NotFoundException("هدف استراتژیک موردنظر یافت نشد.");

      const currentValue = body.currentValue;
      const targetValue = Number(goal.targetValue);
      const status = computeStatus(currentValue, targetValue);

      await tx
        .update(coreStrategicGoals)
        .set({ currentValue: String(currentValue), status })
        .where(eq(coreStrategicGoals.id, goalId));

      let rcaId: string | null = null;
      if (status === "AT_RISK" || status === "OFF_TRACK") {
        const agentMembershipId = await this.resolveAgentMembership(tx, ctx, goal.ownerMembershipId);
        const bottleneckModule = body.bottleneckModule ?? "NORODATA";
        const bottleneckEntityId = body.bottleneckEntityId ?? goalId;

        await domainEventBus.dispatch(
          {
            type: "goal.kpi_drifted",
            ctx,
            payload: {
              goalId,
              driftStatus: status,
              currentValue: String(currentValue),
              targetValue: String(targetValue),
              bottleneckModule,
              bottleneckEntityId,
            } satisfies GoalKpiDriftedPayload,
          },
          tx,
        );

        await this.creditMeter.charge(tx, {
          ctx,
          channel: "TRIGGER",
          baseCost: 1,
          agentMembershipId: agentMembershipId ?? undefined,
        });

        rcaId = randomUUID();
        await tx.insert(nororeportRcaInsights).values({
          id: rcaId,
          tenantId: ctx.tenantId,
          strategicGoalId: goalId,
          agentMembershipId: agentMembershipId ?? goal.ownerMembershipId,
          bottleneckModule,
          bottleneckEntityId,
          findingSummary:
            body.findingSummary ??
            `هدف «${goal.title}» دچار انحراف شده است (وضعیت ${status}؛ پیشرفت ${currentValue} از ${targetValue}).`,
          suggestedActionPayload: body.suggestedAction ?? {
            action: "review_bottleneck",
            module: bottleneckModule,
            entityId: bottleneckEntityId,
            goalId,
          },
          isApplied: false,
        });
      }

      return { goalId, status, currentValue, targetValue, rcaInsightId: rcaId };
    });
  }

  async applyInsight(ctx: SecurityContext, insightId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [insight] = await tx
        .select({ id: nororeportRcaInsights.id })
        .from(nororeportRcaInsights)
        .where(eq(nororeportRcaInsights.id, insightId))
        .limit(1);
      if (!insight) throw new NotFoundException("تحلیل ریشه‌ای موردنظر یافت نشد.");

      await tx
        .update(nororeportRcaInsights)
        .set({ isApplied: true })
        .where(eq(nororeportRcaInsights.id, insightId));

      return { insightId, applied: true };
    });
  }

  /** Resolve an active AI_AGENT membership, else the goal owner, else the actor. */
  private async resolveAgentMembership(
    tx: DbTransaction,
    ctx: SecurityContext,
    ownerMembershipId: string,
  ): Promise<string | null> {
    const [agent] = await tx
      .select({ id: tenantMemberships.id })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.tenantId, ctx.tenantId),
          eq(tenantMemberships.memberType, "AI_AGENT"),
          eq(tenantMemberships.status, "ACTIVE"),
        ),
      )
      .limit(1);
    return agent?.id ?? ownerMembershipId ?? ctx.actorMembershipId ?? null;
  }

  private async liveCounters(tx: DbTransaction, tenantId: string) {
    const [records] = await tx
      .select({ count: count() })
      .from(norodataRecords)
      .where(eq(norodataRecords.tenantId, tenantId));
    const [submissions] = await tx
      .select({ count: count() })
      .from(noroformSubmissions)
      .where(eq(noroformSubmissions.tenantId, tenantId));
    const [pendingTasks] = await tx
      .select({ count: count() })
      .from(noroflowTasks)
      .where(
        and(eq(noroflowTasks.tenantId, tenantId), eq(noroflowTasks.status, "PENDING")),
      );
    const [openInsights] = await tx
      .select({ count: count() })
      .from(nororeportRcaInsights)
      .where(
        and(eq(nororeportRcaInsights.tenantId, tenantId), eq(nororeportRcaInsights.isApplied, false)),
      );

    return {
      records: Number(records?.count ?? 0),
      submissions: Number(submissions?.count ?? 0),
      pendingTasks: Number(pendingTasks?.count ?? 0),
      openInsights: Number(openInsights?.count ?? 0),
    };
  }

  private parseEvaluateBody(raw: unknown): EvaluateGoalBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const currentValue = typeof body.currentValue === "number" ? body.currentValue : NaN;
    if (Number.isNaN(currentValue)) {
      throw new BadRequestException("مقدار جاری (currentValue) عددی لازم است.");
    }
    const bottleneckModule =
      typeof body.bottleneckModule === "string" ? body.bottleneckModule : undefined;
    const bottleneckEntityId =
      typeof body.bottleneckEntityId === "string" ? body.bottleneckEntityId : undefined;
    const findingSummary =
      typeof body.findingSummary === "string" ? body.findingSummary : undefined;
    const suggestedAction =
      body.suggestedAction && typeof body.suggestedAction === "object"
        ? (body.suggestedAction as Record<string, unknown>)
        : undefined;
    return { currentValue, bottleneckModule, bottleneckEntityId, findingSummary, suggestedAction };
  }
}

function computeStatus(current: number, target: number): DriftStatus {
  if (target <= 0) return current >= target ? "ACHIEVED" : "OFF_TRACK";
  if (current >= target) return "ACHIEVED";
  const ratio = current / target;
  if (ratio >= 0.8) return "ON_TRACK";
  if (ratio >= 0.5) return "AT_RISK";
  return "OFF_TRACK";
}
