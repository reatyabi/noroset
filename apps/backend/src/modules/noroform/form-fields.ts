/**
 * NoroForm — shared field-schema, Iranian-native validation and receipt
 * primitives.
 *
 * RE-EXPORT SHIM: the implementation now lives in
 * `modules/core/form-fields.ts` (Zone 2) so `NoroLink` can validate public
 * submissions WITHOUT a cross-spoke import. Every existing
 * `./form-fields` / `../noroform/form-fields` path keeps working unchanged.
 *
 * `FORM_FIELD_TYPE_LABEL` is NoroForm-specific presentation metadata and stays
 * here (it is not part of the shared contract).
 */
export {
  FORM_FIELD_TYPES,
  IRANIAN_NATIVE_FIELD_TYPES,
  DEFAULT_MULTIMODAL_CONFIG,
  deriveTrackingCode,
  isValidFieldName,
  isValidIbanMod97,
  isValidIranianMobile,
  isValidIranianSheba,
  isValidNationalId,
  normalizeSheba,
  normalizeFileMetadata,
  parseConditionalLogic,
  parseFieldDataSource,
  parseFieldsSchema,
  parseFormSettings,
  parseFormStatus,
  parseFormType,
  parseMultimodalConfig,
  toAsciiDigits,
  toJalaliYear,
  validateSubmission,
  type CaptureChannel,
  type ConditionalOperator,
  type ConditionalRule,
  type DigitalReceipt,
  type FieldDataSource,
  type FieldDataSourceType,
  type FieldValidationError,
  type FileMetadata,
  type FormField,
  type FormFieldType,
  type FormMultimodalConfig,
  type FormSettings,
  type FormStatus,
  type FormType,
  type FormVisibility,
  type ValidationOutcome,
} from "../core/form-fields";

import { parseFieldsSchema, type FormField } from "../core/form-fields";

const FIELD_NAME_RE = /^[a-z][a-z0-9_]{0,49}$/;

export interface FieldParseResult {
  fields: FormField[];
  error: string | null;
}

/** Validating parser used by the create / PATCH endpoints (NoroForm-only). */
export function parseFieldsSchemaStrict(raw: unknown): FieldParseResult {
  if (raw === undefined || raw === null) return { fields: [], error: null };
  if (!Array.isArray(raw)) return { fields: [], error: "ساختار فیلدهای فرم باید یک آرایه باشد." };

  const fields = parseFieldsSchema(raw);
  for (const field of fields) {
    if (!FIELD_NAME_RE.test(field.name)) {
      return {
        fields: [],
        error: `نام فنی فیلد «${field.name}» نامعتبر است (حروف کوچک انگلیسی، عدد و زیرخط).`,
      };
    }
    if (field.type === "select" && (!field.options || field.options.length === 0)) {
      return { fields: [], error: `فیلد انتخابی «${field.label}» بدون گزینه است.` };
    }
  }

  const names = new Set<string>();
  for (const field of fields) {
    if (names.has(field.name)) {
      return { fields: [], error: `نام فنی فیلد «${field.name}» تکراری است.` };
    }
    names.add(field.name);
  }

  return { fields, error: null };
}

/** Maps a form field into a `norodata_tables.columns_schema` entry. */
export function toColumnSchema(fields: FormField[]): Array<Record<string, unknown>> {
  return fields.map((field) => ({
    key: field.name,
    label: field.label,
    type: field.type,
    required: field.required,
    ...(field.options ? { options: field.options } : {}),
    ...(field.currencyUnit ? { currencyUnit: field.currencyUnit } : {}),
  }));
}

/** Derives a valid, unique field key (`f1`, `f2`, …) from a Persian label. */
export function nextFieldKey(existing: FormField[]): string {
  const used = new Set(existing.map((f) => f.name));
  let index = existing.length + 1;
  while (used.has(`f${index}`)) index += 1;
  return `f${index}`;
}


/** Persian label per field type (NoroForm builder UI). */
export const FORM_FIELD_TYPE_LABELS: Record<string, string> = {
  text: "متن کوتاه",
  textarea: "متن بلند",
  number: "عدد",
  select: "انتخابی",
  checkbox: "بله / خیر",
  file: "فایل پیوست",
  currency_irr: "مبلغ (تومان)",
  jalali_date: "تاریخ شمسی",
  iban_sheba: "شبا",
  national_id: "کد ملی",
  mobile_ir: "موبایل",
  province_city: "استان و شهر",
};

/** Generates the next free `f<n>` field name for a schema being edited. */
export function nextFieldName(existing: FormField[]): string {
  const used = new Set(existing.map((f) => f.name));
  let index = existing.length + 1;
  while (used.has(`f${index}`)) index += 1;
  return `f${index}`;
}
