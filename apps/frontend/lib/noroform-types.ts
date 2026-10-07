/**
 * NoroForm — frontend Zod schemas + inferred types (mirror of
 * `apps/backend/src/modules/core/noroform-types.ts`).
 *
 * Kept in sync manually (decision (a) from the plan): a shared
 * `packages/contracts` workspace is a future tech-debt slice. These schemas
 * power `@hookform/resolvers/zod` and type the form config returned by the API.
 */

import { z } from "zod";

export const FORM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "select",
  "checkbox",
  "file",
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const formFieldTypeSchema = z.enum(FORM_FIELD_TYPES);

export const fieldDataSourceTypeSchema = z.enum([
  "STATIC",
  "INTERNAL_NORODATA_REF",
  "EXTERNAL_NOROLINK_REF",
]);
export type FieldDataSourceType = z.infer<typeof fieldDataSourceTypeSchema>;

export const fieldDataSourceSchema = z.object({
  type: fieldDataSourceTypeSchema,
  refId: z.string().optional(),
});
export type FieldDataSource = z.infer<typeof fieldDataSourceSchema>;

export const fieldValidationSchema = z.object({
  regex: z.string().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});
export type FieldValidation = z.infer<typeof fieldValidationSchema>;

export const formFieldSchema = z.object({
  name: z.string().min(1),
  label: z.string(),
  type: formFieldTypeSchema,
  required: z.boolean().optional().default(false),
  options: z.array(z.string()).optional(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  currencyUnit: z.enum(["TOMAN", "RIAL"]).optional(),
  dataSource: fieldDataSourceSchema.optional(),
  validation: fieldValidationSchema.optional(),
  order: z.number().int().nonnegative(),
});
export type FormField = z.infer<typeof formFieldSchema>;

export const formStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
export type FormStatus = z.infer<typeof formStatusSchema>;

export const formTypeSchema = z.enum(["INTERNAL", "EXTERNAL_PUBLIC"]);
export type FormType = z.infer<typeof formTypeSchema>;

/** Legacy alias — earlier slices read `visibility`. */
export type FormVisibility = FormType;

export const captureChannelSchema = z.enum(["WEB", "VOICE_AI", "VISION_OCR", "API"]);
export type CaptureChannel = z.infer<typeof captureChannelSchema>;

export const conditionalOperatorSchema = z.enum([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "is_empty",
  "is_not_empty",
]);
export type ConditionalOperator = z.infer<typeof conditionalOperatorSchema>;

export const conditionalRuleSchema = z.object({
  when: z.object({
    field: z.string(),
    operator: conditionalOperatorSchema,
    value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  }),
  then: z.object({
    show: z.array(z.string()).optional(),
    hide: z.array(z.string()).optional(),
  }),
});
export type ConditionalRule = z.infer<typeof conditionalRuleSchema>;

export const formSettingsSchema = z.object({
  submitLabel: z.string().optional(),
  successMessage: z.string().optional(),
  offlineAutoSave: z.boolean().optional(),
});
export type FormSettings = z.infer<typeof formSettingsSchema>;

export const multimodalConfigSchema = z
  .object({
    voiceAiEnabled: z.boolean().optional().default(false),
    visionOcrEnabled: z.boolean().optional().default(false),
    formType: formTypeSchema.optional().default("INTERNAL"),
    description: z.string().optional(),
    onCaptureAgentMembershipId: z.string().nullable().optional(),
    conditionalLogic: z.array(conditionalRuleSchema).optional(),
    formSettings: formSettingsSchema.optional(),
  })
  .passthrough();

export interface FormMultimodalConfig {
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  formType: FormType;
  visibility: FormType;
  description?: string;
  onCaptureAgentMembershipId?: string | null;
  conditionalLogic?: ConditionalRule[];
  formSettings?: FormSettings;
  voice_enabled: boolean;
  ocr_enabled: boolean;
  [key: string]: unknown;
}

export type DigitalReceipt = {
  submissionId: string;
  trackingCode: string;
  submittedAt: string;
  createdRecordId: string | null;
  formTitle: string;
  spawnedFlowInstanceId: string | null;
  captureChannel: CaptureChannel;
};

// ---------------------------------------------------------------------------
// Field-level RBAC overrides (NoroFlow prep)
// ---------------------------------------------------------------------------

/**
 * Field-level RBAC contract the renderer accepts. `NoroFlow` (or any host)
 * passes `{ [fieldName]: { state } }` to gate individual fields without schema
 * drift:
 *  - `READONLY`  → field rendered but disabled
 *  - `HIDDEN`    → field not rendered (and its value excluded from submission)
 *  - `EDITABLE`  → field rendered normally (default)
 */
export type FieldOverrideState = "READONLY" | "HIDDEN" | "EDITABLE";
export type FieldOverrides = Record<string, { state: FieldOverrideState }>;

