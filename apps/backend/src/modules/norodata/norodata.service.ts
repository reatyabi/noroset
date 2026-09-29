import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  norodataRecords,
  norodataTables,
  noroformSubmissions,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { domainEventBus, type FormSubmittedPayload, type RecordMutatedPayload } from "../core/events";

@Injectable()
export class NoroDataService {
  constructor(private readonly databaseService: DatabaseService) {
    domainEventBus.register("form.submitted", async (event, tx) => {
      const payload = event.payload as FormSubmittedPayload;
      if (!payload.linkedTableId) return;

      const recordId = randomUUID();
      await tx.insert(norodataRecords).values({
        id: recordId,
        tenantId: event.ctx.tenantId,
        tableId: payload.linkedTableId,
        updatedByMembershipId: payload.submittedByMembershipId,
        sourceSubmissionId: payload.submissionId,
        data: payload.submissionPayload,
        version: 1,
      });
      await tx
        .update(noroformSubmissions)
        .set({ createdRecordId: recordId })
        .where(eq(noroformSubmissions.id, payload.submissionId));

      await domainEventBus.dispatch(
        {
          type: "record.mutated",
          ctx: event.ctx,
          payload: {
            recordId,
            tableId: payload.linkedTableId,
            sourceSubmissionId: payload.submissionId,
            version: 1,
          } satisfies RecordMutatedPayload,
        },
        tx,
      );
    });
  }

  private get db() {
    return this.databaseService.db;
  }

  async listTables(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, (tx) =>
      tx
        .select({
          id: norodataTables.id,
          name: norodataTables.name,
          columnsSchema: norodataTables.columnsSchema,
          viewsConfig: norodataTables.viewsConfig,
          isShadow: norodataTables.isShadow,
          visibilityScope: norodataTables.visibilityScope,
          createdAt: norodataTables.createdAt,
        })
        .from(norodataTables)
        .where(eq(norodataTables.tenantId, ctx.tenantId))
        .orderBy(norodataTables.createdAt),
    );
  }

  async listRecords(ctx: SecurityContext, tableId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      await this.requireTable(tx, tableId);
      return tx
        .select({
          id: norodataRecords.id,
          tableId: norodataRecords.tableId,
          sourceSubmissionId: norodataRecords.sourceSubmissionId,
          data: norodataRecords.data,
          version: norodataRecords.version,
          createdAt: norodataRecords.createdAt,
          updatedAt: norodataRecords.updatedAt,
        })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId))
        .orderBy(desc(norodataRecords.createdAt));
    });
  }

  async createRecord(ctx: SecurityContext, tableId: string, data: Record<string, unknown>) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const table = await this.requireTable(tx, tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }
      const id = randomUUID();
      await tx.insert(norodataRecords).values({
        id,
        tenantId: ctx.tenantId,
        tableId,
        updatedByMembershipId: ctx.actorMembershipId,
        data,
        version: 1,
      });
      return { recordId: id };
    });
  }

  async updateRecord(ctx: SecurityContext, recordId: string, data: Record<string, unknown>) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [record] = await tx
        .select({ tableId: norodataRecords.tableId, version: norodataRecords.version })
        .from(norodataRecords)
        .where(eq(norodataRecords.id, recordId))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const table = await this.requireTable(tx, record.tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }

      await tx
        .update(norodataRecords)
        .set({ data, version: record.version + 1, updatedByMembershipId: ctx.actorMembershipId })
        .where(eq(norodataRecords.id, recordId));
      return { recordId, version: record.version + 1 };
    });
  }

  async deleteRecord(ctx: SecurityContext, recordId: string) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [record] = await tx
        .select({ tableId: norodataRecords.tableId })
        .from(norodataRecords)
        .where(eq(norodataRecords.id, recordId))
        .limit(1);
      if (!record) throw new NotFoundException("رکورد موردنظر یافت نشد.");

      const table = await this.requireTable(tx, record.tableId);
      if (table.isShadow) {
        throw new ConflictException("این جدول در حالت سایه است. برای ویرایش، NoroData را فعال کنید.");
      }

      await tx.delete(norodataRecords).where(eq(norodataRecords.id, recordId));
      return { deleted: true };
    });
  }

  async activate(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [tenantRow] = await tx
        .select({ activeModules: tenants.activeModules, shadowModules: tenants.shadowModules })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);

      const active = new Set<string>(tenantRow?.activeModules ?? []);
      const shadow = new Set<string>(tenantRow?.shadowModules ?? []);
      active.add("NORODATA");
      shadow.delete("NORODATA");

      await tx
        .update(tenants)
        .set({ activeModules: [...active], shadowModules: [...shadow] })
        .where(eq(tenants.id, ctx.tenantId));

      await tx
        .update(norodataTables)
        .set({ isShadow: false })
        .where(eq(norodataTables.tenantId, ctx.tenantId));

      return { activeModules: [...active], shadowModules: [...shadow], activated: true };
    });
  }

  private async requireTable(tx: DbTransaction, tableId: string) {
    const [table] = await tx
      .select({ id: norodataTables.id, isShadow: norodataTables.isShadow })
      .from(norodataTables)
      .where(eq(norodataTables.id, tableId))
      .limit(1);
    if (!table) throw new NotFoundException("جدول موردنظر یافت نشد.");
    return table;
  }
}
