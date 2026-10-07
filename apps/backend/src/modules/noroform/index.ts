/**
 * NoroForm — Spoke 1: dynamic JSONB form engine, Iranian native business
 * fields, 1x AI form builder/autofill, publication (INTERNAL / EXTERNAL_PUBLIC)
 * and digital tracking receipts.
 *
 * Emits `form.submitted` (in-process, same ACID tx) for the closed loop with
 * NoroData (record creation) and NoroFlow (instance + review task).
 */
export { NoroFormModule } from "./noroform.module";
export { NoroFormService } from "./noroform.service";
export { NoroFormAiService } from "./noroform-ai.service";
export {
  FORM_FIELD_TYPES,
  IRANIAN_NATIVE_FIELD_TYPES,
  deriveTrackingCode,
  parseConditionalLogic,
  parseFieldDataSource,
  parseFieldsSchema,
  parseFormSettings,
  parseFormType,
  parseMultimodalConfig,
  validateSubmission,
  type ConditionalRule,
  type DigitalReceipt,
  type FieldDataSource,
  type FormField,
  type FormFieldType,
  type FormMultimodalConfig,
  type FormSettings,
  type FormStatus,
  type FormType,
  type FormVisibility,
} from "./form-fields";
export { FORM_TEMPLATES, type FormTemplate } from "./form-templates";


