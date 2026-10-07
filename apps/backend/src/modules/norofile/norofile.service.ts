import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  aiKnowledgeChunks,
  norodataRecords,
  norodataTables,
  tenants,
  type DbTransaction,
  type SecurityContext,
} from "@noroset/db";
import { placeholderEmbedding } from "../../common/embeddings";
import { DatabaseService } from "../../database/database.service";
import {
  buildObjectKey,
  globalS3ConfigFromEnv,
  globalS3SecretFromEnv,
  isTenantScopedKey,
  maxFileSizeBytes,
  objectUrl,
  parseTenantS3Config,
  presignExpiresSeconds,
  writeTenantS3Config,
  type NoroFileS3Action,
  type ResolvedNoroFileS3Config,
} from "../core/norofile-s3";
import {
  resolveNoroFileS3Secret,
  writeNoroFileS3Secret,
} from "../core/secret-vault";

@Injectable()
export class NoroFileService {
  constructor(private readonly databaseService: DatabaseService) {}

  private get db() {
    return this.databaseService.db;
  }

  /**
   * Issues a time-limited pre-signed S3 URL. The backend NEVER touches the file
   * bytes — the browser uploads/downloads/deletes directly against the bucket.
   *
   * - `PUT`: builds an isolated key `tenantId/workspaceId/{uuid}-{filename}`.
   * - `GET`/`DELETE`: requires an existing `key` scoped to the caller's tenant
   *   prefix (`tenantId/...`), the hard boundary against cross-tenant access.
   */
  async presign(ctx: SecurityContext, raw: unknown): Promise<PresignResponse> {
    const body = parsePresignBody(raw);

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const config = await this.resolveS3Config(tx, ctx.tenantId);
      const workspaceId = await this.workspaceId(tx, ctx.tenantId);
      const expiresIn = presignExpiresSeconds();
      const client = this.buildClient(config);

      if (body.action === "PUT") {
        if (!body.filename) throw new BadRequestException("نام فایل لازم است.");
        const size = body.size ?? 0;
        if (size > maxFileSizeBytes()) {
          throw new BadRequestException("اندازه فایل از حد مجاز بیشتر است.");
        }
        const key = buildObjectKey(ctx.tenantId, workspaceId, body.filename, randomUUID());
        const contentType = body.mimeType?.trim() || "application/octet-stream";
        const uploadUrl = await getSignedUrl(
          client,
          new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: contentType }),
          { expiresIn },
        );
        const url = objectUrl(config.bucket, key);
        return {
          action: "PUT",
          key,
          url,
          uploadUrl,
          contentType,
          expiresIn,
          metadata: { key, url, name: body.filename, size, mimeType: contentType },
        };
      }

      if (!body.key) throw new BadRequestException("کلید شیء (key) لازم است.");
      if (!isTenantScopedKey(body.key, ctx.tenantId)) {
        throw new ForbiddenException("دسترسی به شیء این فضای کاری مجاز نیست.");
      }

      if (body.action === "GET") {
        const downloadUrl = await getSignedUrl(
          client,
          new GetObjectCommand({ Bucket: config.bucket, Key: body.key }),
          { expiresIn },
        );
        return { action: "GET", key: body.key, downloadUrl, expiresIn };
      }

      const deleteUrl = await getSignedUrl(
        client,
        new DeleteObjectCommand({ Bucket: config.bucket, Key: body.key }),
        { expiresIn },
      );
      return { action: "DELETE", key: body.key, deleteUrl, expiresIn };
    });
  }

  /**
   * Tenant BYOK: stores the non-secret S3 fields in
   * `tenants.branding_tokens.norofile` and merges `s3SecretKey` into the
   * encrypted vault (`ai_tenant_settings.encrypted_byok_key`). Never plaintext.
   */
  async configureS3(ctx: SecurityContext, raw: unknown): Promise<{ configured: boolean }> {
    const body = (raw ?? {}) as Record<string, unknown>;
    const incoming = parseTenantS3Config(body);
    const secret =
      typeof body.s3SecretKey === "string" && body.s3SecretKey.trim()
        ? body.s3SecretKey.trim()
        : null;

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [tenant] = await tx
        .select({ brandingTokens: tenants.brandingTokens })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId))
        .limit(1);
      if (!tenant) throw new NotFoundException("فضای کاری یافت نشد.");

      const branding = (tenant.brandingTokens ?? {}) as Record<string, unknown>;
      const merged = { ...parseTenantS3Config(branding.norofile), ...incoming };

      await tx
        .update(tenants)
        .set({ brandingTokens: { ...branding, norofile: writeTenantS3Config(merged) } })
        .where(eq(tenants.id, ctx.tenantId));
      await writeNoroFileS3Secret(tx, ctx.tenantId, secret);

      return { configured: true };
    });
  }

  /** Resolves tenant BYOK first, then falls back to the global platform S3. */
  private async resolveS3Config(
    tx: DbTransaction,
    tenantId: string,
  ): Promise<ResolvedNoroFileS3Config> {
    const [tenant] = await tx
      .select({ brandingTokens: tenants.brandingTokens })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    const branding = (tenant?.brandingTokens ?? {}) as Record<string, unknown>;
    const tenantConfig = parseTenantS3Config(branding.norofile);
    const secret = await resolveNoroFileS3Secret(tx, tenantId);

    const global = globalS3ConfigFromEnv();

    if (tenantConfig.bucket && tenantConfig.accessKeyId && secret) {
      return {
        endpoint: tenantConfig.endpoint ?? global?.endpoint ?? "",
        region: tenantConfig.region ?? global?.region ?? "us-east-1",
        bucket: tenantConfig.bucket,
        accessKeyId: tenantConfig.accessKeyId,
        forcePathStyle: tenantConfig.forcePathStyle ?? global?.forcePathStyle ?? false,
        secretAccessKey: secret,
        source: "TENANT_BYOK",
      };
    }

    if (global) {
      return { ...global, secretAccessKey: globalS3SecretFromEnv(), source: "GLOBAL" };
    }

    throw new BadRequestException(
      "پیکربندی ذخیره‌سازی فایل (S3) برای این فضای کاری فعال نیست.",
    );
  }

  private async workspaceId(tx: DbTransaction, tenantId: string): Promise<string> {
    const [tenant] = await tx
      .select({ parentTenantId: tenants.parentTenantId })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    return tenant?.parentTenantId ?? tenantId;
  }

  private buildClient(config: ResolvedNoroFileS3Config): S3Client {
    return new S3Client({
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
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

// ---------------------------------------------------------------------------
// Pre-signed gateway contracts (Slice 14)
// ---------------------------------------------------------------------------

export interface PresignRequest {
  action: NoroFileS3Action;
  filename?: string;
  mimeType?: string;
  size?: number;
  key?: string;
}

export type PresignResponse =
  | {
      action: "PUT";
      key: string;
      url: string;
      uploadUrl: string;
      contentType: string;
      expiresIn: number;
      metadata: { key: string; url: string; name: string; size: number; mimeType: string };
    }
  | { action: "GET"; key: string; downloadUrl: string; expiresIn: number }
  | { action: "DELETE"; key: string; deleteUrl: string; expiresIn: number };

const PRESIGN_ACTIONS: NoroFileS3Action[] = ["PUT", "GET", "DELETE"];

export function parsePresignBody(raw: unknown): PresignRequest {
  const body = (raw ?? {}) as Record<string, unknown>;
  const action = PRESIGN_ACTIONS.includes(body.action as NoroFileS3Action)
    ? (body.action as NoroFileS3Action)
    : null;
  if (!action) throw new BadRequestException("عملیات (action) نامعتبر است.");

  const size = typeof body.size === "number" && Number.isFinite(body.size) ? body.size : undefined;

  return {
    action,
    filename: typeof body.filename === "string" ? body.filename.trim() : undefined,
    mimeType: typeof body.mimeType === "string" ? body.mimeType.trim() : undefined,
    size: size !== undefined && size >= 0 ? size : undefined,
    key: typeof body.key === "string" ? body.key.trim() : undefined,
  };
}
