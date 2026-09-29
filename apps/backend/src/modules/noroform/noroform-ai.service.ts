import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { noroformSchemas, type SecurityContext } from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { extractFieldValues, generateFieldSuggestions } from "./noroform-ai.engine";
import { parseFieldsSchema, type CaptureChannel, type FormField } from "./form-fields";

/**
 * NoroForm General AI Skills — always charged at `1x` (base NoroAI, no
 * specialized agent multiplier) through the INTERACTIVE channel, which checks
 * the per-member credit quota in `tenant_memberships.permissions`.
 *
 * The gateway itself is deterministic for now (see `noroform-ai.engine.ts`);
 * the credit deduction is real and happens inside the caller's ACID tx.
 */
@Injectable()
export class NoroFormAiService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
  ) {}

  /** `1x` Natural-language → ready-to-edit `fieldsSchema`. */
  async generateFields(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 3) {
      throw new BadRequestException("برای طراحی هوشمند، توضیح فرم را وارد کنید.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const charge = await this.creditMeter.charge(tx, {
        ctx,
        channel: "INTERACTIVE",
        baseCost: 1,
      });
      if (!charge.allowed) {
        throw new ForbiddenException(charge.reason ?? "شارژ اعتبار برای این عملیات ممکن نیست.");
      }

      const fieldsSchema = generateFieldSuggestions(prompt);
      return {
        prompt,
        fieldsSchema,
        charged: charge.charged,
        creditMultiplier: 1,
        source: "deterministic-engine",
      };
    });
  }

  /**
   * `1x` Voice / OCR text → structured key-value pairs matching the form's own
   * `fields_schema`. Values are returned for review only — the client always
   * shows them in the form and the human submits.
   */
  async autofill(ctx: SecurityContext, raw: unknown) {
    const body = (raw ?? {}) as Record<string, unknown>;
    const schemaId = typeof body.schemaId === "string" ? body.schemaId : "";
    const inputText = typeof body.inputText === "string" ? body.inputText.trim() : "";
    const mode: CaptureChannel | null =
      body.mode === "VOICE_AI" ? "VOICE_AI" : body.mode === "VISION_OCR" ? "VISION_OCR" : null;

    if (!schemaId) throw new BadRequestException("شناسه فرم (schemaId) لازم است.");
    if (!mode) throw new BadRequestException("حالت استخراج باید VOICE_AI یا VISION_OCR باشد.");
    if (inputText.length < 2) {
      throw new BadRequestException("متن ورودی برای استخراج اطلاعات خالی است.");
    }

    return this.databaseService.withTenantTransaction(ctx, async (tx) => {
      const [schema] = await tx
        .select({ id: noroformSchemas.id, fieldsSchema: noroformSchemas.fieldsSchema })
        .from(noroformSchemas)
        .where(and(eq(noroformSchemas.id, schemaId), eq(noroformSchemas.tenantId, ctx.tenantId)))
        .limit(1);
      if (!schema) throw new NotFoundException("فرم موردنظر یافت نشد.");

      const charge = await this.creditMeter.charge(tx, {
        ctx,
        channel: "INTERACTIVE",
        baseCost: 1,
      });
      if (!charge.allowed) {
        throw new ForbiddenException(charge.reason ?? "شارژ اعتبار برای این عملیات ممکن نیست.");
      }

      const fields: FormField[] = parseFieldsSchema(schema.fieldsSchema);
      const { values, matched } = extractFieldValues(fields, inputText);

      return {
        schemaId,
        mode,
        values,
        matchedFields: matched,
        unmatchedFields: fields.filter((f) => !matched.includes(f.name)).map((f) => f.name),
        charged: charge.charged,
        creditMultiplier: 1,
        source: "deterministic-engine",
      };
    });
  }
}
