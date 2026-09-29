import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { aiKnowledgeChunks, norodataRecords, norodataTables, type SecurityContext } from "@noroset/db";
import { placeholderEmbedding } from "../../common/embeddings";
import { DatabaseService } from "../../database/database.service";

@Injectable()
export class NoroFileService {
  constructor(private readonly databaseService: DatabaseService) {}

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
      const [table] = await tx
        .select({ id: norodataTables.id })
        .from(norodataTables)
        .where(eq(norodataTables.id, tableId))
        .limit(1);
      if (!table) throw new NotFoundException("جدول موردنظر یافت نشد.");

      return tx
        .select({
          id: norodataRecords.id,
          tableId: norodataRecords.tableId,
          data: norodataRecords.data,
          version: norodataRecords.version,
          createdAt: norodataRecords.createdAt,
        })
        .from(norodataRecords)
        .where(eq(norodataRecords.tableId, tableId))
        .orderBy(desc(norodataRecords.createdAt));
    });
  }

  async listDocuments(ctx: SecurityContext) {
    return this.databaseService.withTenantTransaction(ctx, (tx) =>
      tx
        .select({
          id: aiKnowledgeChunks.id,
          sourceModule: aiKnowledgeChunks.sourceModule,
          visibilityScope: aiKnowledgeChunks.visibilityScope,
          contentText: aiKnowledgeChunks.contentText,
          metadata: aiKnowledgeChunks.metadata,
          createdAt: aiKnowledgeChunks.createdAt,
        })
        .from(aiKnowledgeChunks)
        .where(eq(aiKnowledgeChunks.tenantId, ctx.tenantId))
        .orderBy(desc(aiKnowledgeChunks.createdAt)),
    );
  }

  async createDocument(ctx: SecurityContext, raw: unknown) {
    const { title, contentText } = this.parseDocumentBody(raw);
    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const id = randomUUID();
      await tx.insert(aiKnowledgeChunks).values({
        id,
        tenantId: ctx.tenantId,
        sourceModule: "NOROFILE",
        sourceEntityId: null,
        visibilityScope: "*",
        contentText,
        metadata: { title },
        embedding: placeholderEmbedding(contentText),
      });
      return { documentId: id };
    });
  }

  private parseDocumentBody(raw: unknown): { title: string; contentText: string } {
    const body = (raw ?? {}) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const contentText = typeof body.contentText === "string" ? body.contentText.trim() : "";
    if (!title) throw new BadRequestException("عنوان سند لازم است.");
    if (!contentText) throw new BadRequestException("محتوای سند لازم است.");
    return { title, contentText };
  }
}
