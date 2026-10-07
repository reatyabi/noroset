/**
 * NoroForm — canonical Zod schemas + inferred types (Enterprise slice).
 *
 * This file is the single source of truth for the form configuration shape
 * that lives inside the frozen `noroform_schemas` JSONB columns
 * (`fields_schema`, `validation_rules`, `multimodal_config`). It lives in
 * `modules/core` (Zone 2) so both `NoroForm` (builder) and `NoroLink` (public
 * gateway) can import it without a cross-spoke import.
 *
 * Zod is used for runtime validation AT THE MODULE BOUNDARY (ARCHITECTURE §2).
 * The tolerant, Persian-error coercing parsers remain in `form-fields.ts`.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Field types
// ---------------------------------------------------------------------------

export const FORM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "select",
  "checkbox",
  "file",
  // Iranian native fields
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const formFieldTypeSchema = z.enum(FORM_FIELD_TYPES);

export const IRANIAN_NATIVE_FIELD_TYPES: FormFieldType[] = [
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
];

// ---------------------------------------------------------------------------
// Field `dataSource` (select fields)
// ---------------------------------------------------------------------------

export const fieldDataSourceTypeSchema = z.enum([
  "STATIC",
  "INTERNAL_NORODATA_REF",
  "EXTERNAL_NOROLINK_REF",
]);
export type FieldDataSourceType = z.infer<typeof fieldDataSourceTypeSchema>;

export const fieldDataSourceSchema = z.object({
  type: fieldDataSourceTypeSchema,
  /** Logical UUID → `norodata_tables.id` (INTERNAL) or `norolink_endpoints.id` (EXTERNAL). */
  refId: z.string().optional(),
});
export type FieldDataSource = z.infer<typeof fieldDataSourceSchema>;

// ---------------------------------------------------------------------------
// Field
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Status & type enums
// ---------------------------------------------------------------------------

export const formStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
export type FormStatus = z.infer<typeof formStatusSchema>;

export const formTypeSchema = z.enum(["INTERNAL", "EXTERNAL_PUBLIC"]);
export type FormType = z.infer<typeof formTypeSchema>;

/** Legacy alias — kept so earlier slices that read `visibility` keep working. */
export type FormVisibility = FormType;

export const captureChannelSchema = z.enum(["WEB", "VOICE_AI", "VISION_OCR", "API"]);
export type CaptureChannel = z.infer<typeof captureChannelSchema>;

// ---------------------------------------------------------------------------
// Conditional logic
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Form settings
// ---------------------------------------------------------------------------

export const formSettingsSchema = z.object({
  submitLabel: z.string().optional(),
  successMessage: z.string().optional(),
  offlineAutoSave: z.boolean().optional(),
});
export type FormSettings = z.infer<typeof formSettingsSchema>;

// ---------------------------------------------------------------------------
// multimodal_config (JSONB)
// ---------------------------------------------------------------------------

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
  // Legacy keys (`voice_enabled`, `ocr_enabled`, `visibility`) and arbitrary UI
  // metadata are permitted — they still ride in this same JSONB column.
  .passthrough();

/**
 * Rich config shape used throughout the codebase. Carries an index signature
 * so arbitrary UI metadata (e.g. saved preview width) can round-trip.
 */
export interface FormMultimodalConfig {
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  formType: FormType;
  /** Legacy alias kept in sync with `formType` for earlier slices. */
  visibility: FormType;
  description?: string;
  onCaptureAgentMembershipId?: string | null;
  conditionalLogic?: ConditionalRule[];
  formSettings?: FormSettings;
  voice_enabled: boolean;
  ocr_enabled: boolean;
  [key: string]: unknown;
}

export const DEFAULT_MULTIMODAL_CONFIG: FormMultimodalConfig = {
  voiceAiEnabled: false,
  visionOcrEnabled: false,
  formType: "INTERNAL",
  visibility: "INTERNAL",
  voice_enabled: false,
  ocr_enabled: false,
};

