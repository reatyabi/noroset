/**
 * NoroForm — shared field-schema, Iranian-native validation and receipt
 * primitives (Spoke 1, module-private helpers).
 *
 * Everything here is stored INSIDE the existing `noroform_schemas` JSONB
 * columns (`fields_schema`, `validation_rules`, `multimodal_config`). No new
 * tables and no new columns are introduced (27-table schema stays intact).
 */

export const FORM_FIELD_TYPES = [
  // Base fields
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

export const IRANIAN_NATIVE_FIELD_TYPES: FormFieldType[] = [
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
];

export interface FormField {
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
  /** Rial vs Toman display hint for `currency_irr`. */
  currencyUnit?: "TOMAN" | "RIAL";
  order: number;
}

export type FormStatus = "DRAFT" | "PUBLISHED";
export type FormVisibility = "INTERNAL" | "PUBLIC_N8L";
export type CaptureChannel = "WEB" | "VOICE_AI" | "VISION_OCR" | "API";

export interface FormMultimodalConfig {
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  visibility: FormVisibility;
  description?: string;
  onCaptureAgentMembershipId?: string | null;
  /** Legacy keys kept in sync for backward compatibility with earlier slices. */
  voice_enabled: boolean;
  ocr_enabled: boolean;
  /** Extra UI metadata (e.g. saved preview width) rides in this same JSONB. */
  [key: string]: unknown;
}

const FIELD_NAME_RE = /^[a-z][a-z0-9_]{0,49}$/;

/** Persian digits → ASCII, then strip everything that is not a digit. */
export function toAsciiDigits(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return "";
  const normalized = value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return normalized.replace(/[^\d]/g, "");
}

/**
 * Iranian national ID (کد ملی) checksum — 10 weighted digits, mod 11.
 * Mirrors `apps/frontend/lib/national-id.ts` so client and server agree.
 */
export function isValidNationalId(value: unknown): boolean {
  const digits = toAsciiDigits(value);
  if (digits.length !== 10) return false;
  if (/^(\d)\1{9}$/.test(digits)) return false;
  if (digits === "0000000000") return false;
  if (Number(digits.slice(3, 9)) === 0) return false;

  const check = Number(digits[9]);
  const sum = digits
    .slice(0, 9)
    .split("")
    .reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const remainder = sum % 11;
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}

/** Iranian mobile number (09xxxxxxxxx). */
export function isValidIranianMobile(value: unknown): boolean {
  return /^09\d{9}$/.test(toAsciiDigits(value));
}

/**
 * Iranian IBAN / Sheba: `IR` + exactly 24 digits (26 characters), matching
 * `apps/frontend/lib/iranian-bank.ts#validateIranianShaba`. A bare 22-digit body
 * (as sent by `ShabaInput`, which strips the two check digits' country prefix)
 * and a bare 24-digit body are normalized to the `IR…` form first.
 */
export function isValidIranianSheba(value: unknown): boolean {
  const digits = toAsciiDigits(value);
  if (digits.length === 24) return isValidIbanMod97(`IR${digits}`);
  if (digits.length === 22) return isValidIbanMod97(`IR${digits}`);
  return false;
}

/** Standard IBAN mod-97 check (ISO 13616). */
export function isValidIbanMod97(iban: string): boolean {
  const normalized = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^IR\d{24}$/.test(normalized)) return false;

  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const code = char.charCodeAt(0);
    const expanded = code >= 65 && code <= 90 ? String(code - 55) : char;
    for (const digit of expanded) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/** Normalizes a Sheba input into the canonical `IR` + 24-digit form. */
export function normalizeSheba(value: unknown): string {
  const digits = toAsciiDigits(value);
  if (digits.length === 22) return `IR${digits}`;
  if (digits.length === 26 && digits.startsWith("98")) return `IR${digits.slice(2)}`;
  return digits.length === 24 ? `IR${digits}` : digits;
}

// ---------------------------------------------------------------------------
// Field schema parsing / normalization
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeFieldType(value: unknown): FormFieldType {
  return FORM_FIELD_TYPES.includes(value as FormFieldType) ? (value as FormFieldType) : "text";
}

/**
 * Tolerant parser for `noroform_schemas.fields_schema`. Accepts the raw JSONB
 * array, discards unusable entries and returns a normalized, ordered list.
 */
export function parseFieldsSchema(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];

  const fields: FormField[] = [];
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    if (!name) return;

    const type = normalizeFieldType(entry.type);
    const options = Array.isArray(entry.options)
      ? entry.options.filter((o): o is string => typeof o === "string" && o.trim() !== "")
      : undefined;

    fields.push({
      name,
      label: typeof entry.label === "string" && entry.label.trim() !== "" ? entry.label.trim() : name,
      type,
      required: entry.required === true,
      options,
      placeholder: typeof entry.placeholder === "string" ? entry.placeholder : undefined,
      helpText: typeof entry.helpText === "string" ? entry.helpText : undefined,
      currencyUnit:
        entry.currencyUnit === "RIAL" ? "RIAL" : entry.currencyUnit === "TOMAN" ? "TOMAN" : undefined,
      order: typeof entry.order === "number" ? entry.order : index,
    });
  });

  return fields
    .sort((a, b) => a.order - b.order)
    .map((field, index) => ({ ...field, order: index }));
}

export interface FieldParseResult {
  fields: FormField[];
  error: string | null;
}

/** Validating parser used by the create / PATCH endpoints. */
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

// ---------------------------------------------------------------------------
// Multimodal / publication config
// ---------------------------------------------------------------------------

export const DEFAULT_MULTIMODAL_CONFIG: FormMultimodalConfig = {
  voiceAiEnabled: false,
  visionOcrEnabled: false,
  visibility: "INTERNAL",
  voice_enabled: false,
  ocr_enabled: false,
};

/** Reads the config, tolerating the legacy `voice_enabled` / `ocr_enabled` keys. */
export function parseMultimodalConfig(raw: unknown): FormMultimodalConfig {
  const config = isRecord(raw) ? raw : {};
  const voiceAiEnabled = config.voiceAiEnabled === true || config.voice_enabled === true;
  const visionOcrEnabled = config.visionOcrEnabled === true || config.ocr_enabled === true;
  const visibility: FormVisibility =
    config.visibility === "INTERNAL" || config.visibility === "PUBLIC_N8L"
      ? config.visibility
      : "INTERNAL";

  return {
    voiceAiEnabled,
    visionOcrEnabled,
    visibility,
    description: typeof config.description === "string" ? config.description : undefined,
    onCaptureAgentMembershipId:
      typeof config.onCaptureAgentMembershipId === "string" ? config.onCaptureAgentMembershipId : null,
    voice_enabled: voiceAiEnabled,
    ocr_enabled: visionOcrEnabled,
  };
}

export function parseFormStatus(value: unknown): FormStatus {
  return value === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
}

// ---------------------------------------------------------------------------
// Submission validation (Persian errors, Iranian native formats)
// ---------------------------------------------------------------------------

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface ValidationOutcome {
  errors: FieldValidationError[];
  /** Payload normalized to stored/typed values (digits, numbers, booleans). */
  normalized: Record<string, unknown>;
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

/**
 * Validates and normalizes a submission payload against `fields_schema`.
 * Enforces `required` plus the Iranian native formats (national ID checksum,
 * mobile pattern and Sheba mod-97).
 */
export function validateSubmission(
  fields: FormField[],
  payload: Record<string, unknown>,
): ValidationOutcome {
  const errors: FieldValidationError[] = [];
  const normalized: Record<string, unknown> = {};

  for (const field of fields) {
    const raw = payload[field.name];

    if (isBlank(raw)) {
      if (field.required) {
        errors.push({ field: field.name, message: `«${field.label}» الزامی است.` });
      }
      continue;
    }

    switch (field.type) {
      case "national_id": {
        if (!isValidNationalId(raw)) {
          errors.push({ field: field.name, message: `کد ملی «${field.label}» معتبر نیست.` });
          break;
        }
        normalized[field.name] = toAsciiDigits(raw);
        break;
      }
      case "mobile_ir": {
        if (!isValidIranianMobile(raw)) {
          errors.push({
            field: field.name,
            message: `شماره موبایل «${field.label}» باید با ۰۹ شروع و ۱۱ رقم باشد.`,
          });
          break;
        }
        normalized[field.name] = toAsciiDigits(raw);
        break;
      }
      case "iban_sheba": {
        if (!isValidIranianSheba(raw)) {
          errors.push({ field: field.name, message: `شماره شبا «${field.label}» باید ۲۴ رقم و معتبر باشد.` });
          break;
        }
        normalized[field.name] = normalizeSheba(raw);
        break;
      }
      case "number":
      case "currency_irr": {
        const digits = toAsciiDigits(raw);
        if (digits === "") {
          errors.push({ field: field.name, message: `«${field.label}» باید عددی باشد.` });
          break;
        }
        const amount = Number(digits);
        if (!Number.isFinite(amount) || amount < 0) {
          errors.push({ field: field.name, message: `«${field.label}» باید عددی نامنفی باشد.` });
          break;
        }
        normalized[field.name] = amount;
        break;
      }
      case "checkbox": {
        normalized[field.name] = raw === true || raw === "true" || raw === "on" || raw === 1;
        break;
      }
      case "select": {
        const value = String(raw);
        if (field.options && field.options.length > 0 && !field.options.includes(value)) {
          errors.push({ field: field.name, message: `مقدار «${field.label}» در فهرست گزینه‌ها نیست.` });
          break;
        }
        normalized[field.name] = value;
        break;
      }
      default: {
        normalized[field.name] = typeof raw === "string" ? raw.trim() : raw;
      }
    }
  }

  return { errors, normalized };
}

// ---------------------------------------------------------------------------
// Digital receipt / tracking code (derived — never stored)
// ---------------------------------------------------------------------------

const JALALI_MONTH_OFFSETS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;
const JALALI_MONTH_DAYS = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29] as const;

/** Gregorian → Jalali year (no external dependency; same algorithm as the UI). */
export function toJalaliYear(date: Date): number {
  const gy = date.getFullYear();
  const gm = date.getMonth() + 1;
  const gd = date.getDate();

  let jy = gy <= 1600 ? 0 : 979;
  const gYear = gy <= 1600 ? gy - 621 : gy - 1600;
  const gDayNo =
    365 * gYear +
    Math.floor((gYear + 3) / 4) -
    Math.floor((gYear + 99) / 100) +
    Math.floor((gYear + 399) / 400) -
    80 +
    gd +
    JALALI_MONTH_OFFSETS[gm - 1];

  jy += 33 * Math.floor(gDayNo / 12053);
  let jDayNo = gDayNo % 12053;
  jy += 4 * Math.floor(jDayNo / 1461);
  jDayNo %= 1461;
  if (jDayNo > 365) {
    jy += Math.floor((jDayNo - 1) / 365);
    jDayNo = (jDayNo - 1) % 365;
  }

  let jm = 0;
  let remaining = jDayNo;
  while (jm < 12 && remaining >= JALALI_MONTH_DAYS[jm]) {
    remaining -= JALALI_MONTH_DAYS[jm];
    jm += 1;
  }

  return jy;
}

/**
 * Deterministic human-readable tracking code: `NF-<jalali-year>-<5 hex>`.
 * Derived from the immutable submission id + created_at, so submit and the
 * submissions list always return the exact same code without a persisted
 * column (zero schema drift).
 */
export function deriveTrackingCode(submissionId: string, createdAt: Date): string {
  const year = toJalaliYear(createdAt);
  const hex = submissionId.replace(/-/g, "").slice(0, 8).toUpperCase();
  return `NF-${year}-${hex.slice(0, 5)}`;
}

export interface DigitalReceipt {
  submissionId: string;
  trackingCode: string;
  submittedAt: string;
  createdRecordId: string | null;
  formTitle: string;
  spawnedFlowInstanceId: string | null;
  captureChannel: CaptureChannel;
}
