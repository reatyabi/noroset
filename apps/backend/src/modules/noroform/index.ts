/**
 * NoroForm — Spoke 1: dynamic JSONB form engine, Iranian native business
 * fields, 1x AI form builder/autofill, publication (INTERNAL / PUBLIC_N8L) and
 * digital tracking receipts.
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
  parseFieldsSchema,
  parseMultimodalConfig,
  validateSubmission,
  type DigitalReceipt,
  type FormField,
  type FormFieldType,
  type FormMultimodalConfig,
  type FormStatus,
  type FormVisibility,
} from "./form-fields";
export { FORM_TEMPLATES, type FormTemplate } from "./form-templates";


