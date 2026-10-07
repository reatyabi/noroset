import { z } from "zod";

/**
 * Shared, spoke-agnostic LLM output contracts (Vertical Slice 9).
 *
 * These Zod schemas are the security boundary for every model reply: an engine
 * hands its `parse` validator to `LlmGatewayService.completeJson`, and a reply
 * that fails validation is treated exactly like a transport failure — the
 * deterministic engine then serves the response. Zod lives in `ai-fabric`
 * (already a dependency) so no spoke gains a new dependency.
 */

/** Anything the model returns must be an object we can narrow field-by-field. */
export const llmObjectSchema = z.record(z.unknown());

/** A single Persian column definition proposed by the model. */
export const llmColumnSchema = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(120),
  type: z.enum([
    "text",
    "textarea",
    "number",
    "currency_irr",
    "jalali_date",
    "select",
    "checkbox",
    "mobile_ir",
    "national_id",
    "iban_sheba",
    "province_city",
    "file",
    "formula",
  ]),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().max(120)).max(50).optional(),
});

export const llmTableDefinitionSchema = z.object({
  name: z.string().min(1).max(150),
  sensitivityLevel: z.enum(["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"]).optional(),
  domainCategory: z
    .enum(["FINANCE", "HR", "SALES", "OPERATIONS", "QUALITY_ISO", "STRATEGY", "GENERAL"])
    .optional(),
  columns: z.array(llmColumnSchema).min(1).max(60),
});

export const llmFlowStageSchema = z.object({
  key: z.string().min(1).max(60),
  title: z.string().min(1).max(150),
  assigneeType: z.enum(["ROLE", "MEMBER", "AI_AGENT"]).default("ROLE"),
  slaHours: z.number().int().min(1).max(720).default(24),
  instructions: z.string().max(500).default(""),
  targetStatusValue: z.string().max(120).optional(),
});

export const llmFlowDefinitionSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(500).default(""),
  entityStatusField: z.string().max(60).default("status"),
  entryStatusValue: z.string().max(120).default("در جریان"),
  completedStatusValue: z.string().max(120).default("تکمیل‌شده"),
  stages: z.array(llmFlowStageSchema).min(1).max(12),
});


export const llmCaseSummarySchema = z.object({
  summary: z.array(z.string().max(400)).min(1).max(3),
  referralNote: z.string().min(1).max(2000),
});

export const llmReportDraftSchema = z.object({
  title: z.string().min(1).max(200),
  sourceModule: z.enum(["NORODATA", "NOROFLOW", "NOROFORM"]),
  sourceTableId: z.string().uuid().nullable().optional(),
  groupByField: z.string().max(60).nullable().optional(),
  aggregation: z.enum(["SUM", "AVG", "COUNT", "MIN", "MAX"]),
  metricField: z.string().max(60).nullable().optional(),
  chartType: z.enum(["BAR", "LINE", "PIE", "KPI"]),
  rationale: z.string().max(600).optional().default(""),
});

export const llmRcaSchema = z.object({
  findingSummary: z.string().min(1).max(2000),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  recommendations: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        detail: z.string().max(600).optional().default(""),
      }),
    )
    .max(5)
    .optional(),
});

export const llmFormFieldsSchema = z.object({
  fields: z.array(llmColumnSchema).min(1).max(60),
});

export const llmAutofillSchema = z.object({
  values: z.record(z.union([z.string(), z.number(), z.boolean()])),
});

export const llmQueryAnswerSchema = z.object({
  answer: z.string().min(1).max(2000),
  aggregate: z.enum(["all", "sum", "avg", "count"]).optional(),
  keywords: z.array(z.string().max(60)).max(12).optional(),
});

/** Safely runs a Zod schema, returning `null` instead of throwing. */
export function safeParse<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}
