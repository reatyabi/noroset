import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { aiTenantSettings, noroformSchemas, type DbTransaction, type SecurityContext } from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { CreditMeterService } from "../ai-fabric/credit-meter.service";
import { LlmConfigService } from "../ai-fabric/llm-config.service";
import { LlmGatewayService } from "../ai-fabric/llm-gateway.service";
import { llmAutofillSchema, llmFormFieldsSchema, safeParse } from "../ai-fabric/llm-contracts";
import { PiiRedactorService, type PiiCategory } from "../ai-fabric/pii-redactor.service";
import { extractFieldValues, generateFieldSuggestions } from "./noroform-ai.engine";
import { parseFieldsSchema, type CaptureChannel, type FormField } from "./form-fields";

/** Provenance of an AI result — the live gateway or the deterministic fallback. */
export type FormAiSource = "llm-gateway" | "deterministic-engine";

/**
 * System prompts for the live gateway. Both demand a single strict JSON object;
 * the gateway extracts the first balanced `{...}` and Zod-validates it.
 */
const NOROFORM_FIELDS_SYSTEM_PROMPT = [
  "شما طراح فرم سازمانی نوروست هستید.",
  "بر پایه درخواست کاربر، فیلدهای فرم را پیشنهاد دهید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر برگردانید با این ساختار:",
  '{"fields": [{"key": string (انگلیسی snake_case), "label": string (فارسی),',
  '"type": "text"|"textarea"|"number"|"currency_irr"|"jalali_date"|"select"|"checkbox"|"mobile_ir"|"national_id"|"iban_sheba"|"province_city"|"file",',
  '"required": boolean, "options": string[] (فقط برای select)}]}',
  "حداکثر ۲۰ فیلد بازگردانید و ترتیب منطقی را حفظ کنید.",
].join("\n");

const NOROFORM_AUTOFILL_SYSTEM_PROMPT = [
  "شما موتور استخراج اطلاعات نوروست هستید (صوت/تصویر به داده ساختاریافته).",
  "تنها مقادیر فیلدهای اعلام‌شده را از متن استخراج کنید و چیزی از خود نسازید.",
  "خروجی را فقط به صورت یک آبجکت JSON معتبر برگردانید با این ساختار:",
  '{"values": {"<fieldName>": string|number|boolean}}',
  "اگر مقداری یافت نشد، آن کلید را حذف کنید.",
].join("\n");

/**
 * NoroForm General AI Skills — always charged at `1x` (base NoroAI, no
 * specialized agent multiplier) through the INTERACTIVE channel, which checks
 * the per-member credit quota in `tenant_memberships.permissions`.
 *
 * Vertical Slice 9: field generation and voice/OCR autofill now run against the
 * live `LlmGatewayService`; every payload is redacted by `PiiRedactorService`
 * before leaving the server. When no LLM is configured, or the model call
 * fails, the deterministic engine serves the same response shape. The credit
 * deduction is real and happens inside the caller's ACID tx.
 */
@Injectable()
export class NoroFormAiService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly creditMeter: CreditMeterService,
    private readonly llmGateway: LlmGatewayService,
    private readonly llmConfig: LlmConfigService,
    private readonly redactor: PiiRedactorService,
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

      const deterministic = generateFieldSuggestions(prompt);

      // Live LLM path (PII-redacted); deterministic suggestions are the fallback.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: FormAiSource = "deterministic-engine";
      let model: string | null = null;
      let fieldsSchema = deterministic;

      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked({ prompt }, rules);
        const result = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROFORM_FIELDS_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmFormFieldsSchema, json),
          maxTokens: 1500,
        });
        if (result.ok && result.data) {
          source = "llm-gateway";
          model = result.model;
          fieldsSchema = result.data.fields.map((field, index) => ({
            name: field.key || `field_${index + 1}`,
            label: field.label,
            type: field.type,
            required: field.required ?? false,
            ...(field.options ? { options: field.options } : {}),
          })) as FormField[];
        }
      }

      return {
        prompt,
        fieldsSchema,
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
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

      // Live LLM path over redacted text; deterministic extraction falls back.
      const endpoint = await this.llmConfig.resolve(tx);
      let source: FormAiSource = "deterministic-engine";
      let model: string | null = null;
      let finalValues: Record<string, string> = values;
      let matchedFields = matched;

      if (endpoint) {
        const rules = await this.readRedactionRules(tx, ctx.tenantId);
        const redacted = this.redactor.redactMarked(
          {
            mode,
            inputText,
            fields: fields.map((f) => ({ name: f.name, label: f.label, type: f.type })),
            heuristicValues: values,
          },
          rules,
        );
        const result = await this.llmGateway.completeJson({
          ...endpoint,
          system: NOROFORM_AUTOFILL_SYSTEM_PROMPT,
          user: JSON.stringify(redacted),
          redacted,
          parse: (json) => safeParse(llmAutofillSchema, json),
          maxTokens: 1200,
        });
        if (result.ok && result.data) {
          const allowed = new Set(fields.map((f) => f.name));
          const picked: Record<string, string> = {};
          for (const [key, value] of Object.entries(result.data.values)) {
            if (allowed.has(key)) picked[key] = String(value);
          }
          if (Object.keys(picked).length > 0) {
            source = "llm-gateway";
            model = result.model;
            finalValues = picked;
            matchedFields = fields.map((f) => f.name).filter((name) => name in picked);
          }
        }
      }

      return {
        schemaId,
        mode,
        values: finalValues,
        matchedFields,
        unmatchedFields: fields.filter((f) => !matchedFields.includes(f.name)).map((f) => f.name),
        charged: charge.charged,
        creditMultiplier: 1,
        source,
        model,
      };
    });
  }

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
}
