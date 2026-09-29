import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { noroformSchemas, noroformSubmissions, type SecurityContext } from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { domainEventBus, type FormSubmittedPayload } from "../core/events";

export interface SubmitFormBody {
  submissionPayload: Record<string, unknown>;
  captureChannel?: "WEB" | "VOICE_AI" | "VISION_OCR" | "API";
}

@Injectable()
export class NoroFormService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  async listSchemas(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      return tx
        .select({
          id: noroformSchemas.id,
          title: noroformSchemas.title,
          fieldsSchema: noroformSchemas.fieldsSchema,
          validationRules: noroformSchemas.validationRules,
          multimodalConfig: noroformSchemas.multimodalConfig,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
          status: noroformSchemas.status,
          createdAt: noroformSchemas.createdAt,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.tenantId, ctx.tenantId))
        .orderBy(noroformSchemas.createdAt);
    });
  }

  async submit(ctx: SecurityContext, schemaId: string, raw: unknown) {
    const body = this.parseSubmitBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [schema] = await tx
        .select({
          id: noroformSchemas.id,
          linkedTableId: noroformSchemas.linkedTableId,
          linkedFlowId: noroformSchemas.linkedFlowId,
        })
        .from(noroformSchemas)
        .where(eq(noroformSchemas.id, schemaId))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const submissionId = randomUUID();
      const captureChannel = body.captureChannel ?? "WEB";

      await tx.insert(noroformSubmissions).values({
        id: submissionId,
        tenantId: ctx.tenantId,
        schemaId: schema.id,
        submittedByMembershipId: ctx.actorMembershipId,
        submissionPayload: body.submissionPayload,
        captureChannel,
      });

      // Closed-loop: NoroData (record) and NoroFlow (instance/task) react
      // synchronously within this same transaction via the in-process bus.
      const event: { type: "form.submitted"; ctx: SecurityContext; payload: FormSubmittedPayload } = {
        type: "form.submitted",
        ctx,
        payload: {
          submissionId,
          schemaId: schema.id,
          linkedTableId: schema.linkedTableId ?? null,
          linkedFlowId: schema.linkedFlowId ?? null,
          submissionPayload: body.submissionPayload,
          captureChannel,
          submittedByMembershipId: ctx.actorMembershipId,
        },
      };
      await domainEventBus.dispatch(event, tx);

      const [created] = await tx
        .select({
          id: noroformSubmissions.id,
          createdRecordId: noroformSubmissions.createdRecordId,
          spawnedFlowInstanceId: noroformSubmissions.spawnedFlowInstanceId,
        })
        .from(noroformSubmissions)
        .where(eq(noroformSubmissions.id, submissionId))
        .limit(1);

      return {
        submissionId,
        createdRecordId: created?.createdRecordId ?? null,
        spawnedFlowInstanceId: created?.spawnedFlowInstanceId ?? null,
      };
    });
  }

  private parseSubmitBody(raw: unknown): SubmitFormBody {
    const body = (raw ?? {}) as Record<string, unknown>;
    const submissionPayload =
      body.submissionPayload && typeof body.submissionPayload === "object"
        ? (body.submissionPayload as Record<string, unknown>)
        : null;
    if (!submissionPayload) throw new BadRequestException("محتوای فرم (submissionPayload) لازم است.");

    let captureChannel: SubmitFormBody["captureChannel"] = "WEB";
    if (body.captureChannel === "VOICE_AI" || body.captureChannel === "VISION_OCR" || body.captureChannel === "API" || body.captureChannel === "WEB") {
      captureChannel = body.captureChannel;
    }
    return { submissionPayload, captureChannel };
  }
}
