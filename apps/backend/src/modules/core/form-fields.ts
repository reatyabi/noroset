/**
 * Shared Form Field & Iranian-Native Validation Contract.
 *
 * Lives in `modules/core` (Zone 2) so that every spoke (`NoroForm` builders and
 * `NoroLink`'s public form submission) may import it WITHOUT violating the
 * "no direct cross-spoke imports" rule. Pure logic — no DB access, no new
 * tables/columns (the 27-table schema stays intact).
 *
 * Everything here is stored INSIDE the existing `noroform_schemas` JSONB
 * columns (`fields_schema`, `validation_rules`, `multimodal_config`).
 */

import {
  FORM_FIELD_TYPES,
  type FormField,
  type FormFieldType,
  type FormStatus,
  type FormType,
  type CaptureChannel,
  type FormMultimodalConfig,
  type FieldDataSource,
  type ConditionalRule,
  type FormSettings,
} from "./noroform-types";

export * from "./noroform-types";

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

/** Exported for callers that need the field-name contract (NoroForm builder). */
export function isValidFieldName(value: unknown): boolean {
  return typeof value === "string" && FIELD_NAME_RE.test(value);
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
      dataSource: parseFieldDataSource(entry.dataSource),
      validation: parseFieldValidation(entry.validation),
      order: typeof entry.order === "number" ? entry.order : index,
    });
  });

  return fields.sort((a, b) => a.order - b.order);
}

// ---------------------------------------------------------------------------
// Multimodal / publication config
// ---------------------------------------------------------------------------

/** Maps a `FormType` value, tolerating the legacy `PUBLIC_N8L` marker. */
export function parseFormType(value: unknown): FormType {
  if (value === "EXTERNAL_PUBLIC" || value === "PUBLIC_N8L") return "EXTERNAL_PUBLIC";
  return "INTERNAL";
}

const DATA_SOURCE_TYPES = ["STATIC", "INTERNAL_NORODATA_REF", "EXTERNAL_NOROLINK_REF"] as const;

/** Tolerant parser for a field's optional `dataSource` descriptor. */
export function parseFieldDataSource(raw: unknown): FieldDataSource | undefined {
  if (!isRecord(raw)) return undefined;
  const type = DATA_SOURCE_TYPES.includes(raw.type as (typeof DATA_SOURCE_TYPES)[number])
    ? (raw.type as (typeof DATA_SOURCE_TYPES)[number])
    : null;
  if (!type) return undefined;
  return {
    type,
    ...(typeof raw.refId === "string" && raw.refId ? { refId: raw.refId } : {}),
  };
}

/** Tolerant parser for a field's optional `validation` block (regex / min / max). */
export function parseFieldValidation(raw: unknown): { regex?: string; min?: number; max?: number } | undefined {
  if (!isRecord(raw)) return undefined;
  const result: { regex?: string; min?: number; max?: number } = {};
  if (typeof raw.regex === "string" && raw.regex.trim()) result.regex = raw.regex.trim();
  if (typeof raw.min === "number" && Number.isFinite(raw.min)) result.min = raw.min;
  if (typeof raw.max === "number" && Number.isFinite(raw.max)) result.max = raw.max;
  return Object.keys(result).length > 0 ? result : undefined;
}

const CONDITIONAL_OPERATORS = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "is_empty",
  "is_not_empty",
] as const;

function parseStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
  return items.length > 0 ? items : undefined;
}

/** Tolerant parser for `conditionalLogic` (array of rules). */
export function parseConditionalLogic(raw: unknown): ConditionalRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const rules: ConditionalRule[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const when = isRecord(entry.when) ? entry.when : null;
    const then = isRecord(entry.then) ? entry.then : null;
    if (!when || !then) continue;
    const field = typeof when.field === "string" ? when.field : "";
    const operator = CONDITIONAL_OPERATORS.includes(
      when.operator as (typeof CONDITIONAL_OPERATORS)[number],
    )
      ? (when.operator as (typeof CONDITIONAL_OPERATORS)[number])
      : null;
    if (!field || !operator) continue;
    const show = parseStringArray(then.show);
    const hide = parseStringArray(then.hide);
    if (!show && !hide) continue;
    rules.push({
      when: {
        field,
        operator,
        ...(when.value !== undefined && when.value !== null
          ? { value: when.value as string | number | boolean }
          : {}),
      },
      then: { ...(show ? { show } : {}), ...(hide ? { hide } : {}) },
    });
  }
  return rules.length > 0 ? rules : undefined;
}

/** Tolerant parser for `formSettings` (submit label / success message / offline). */
export function parseFormSettings(raw: unknown): FormSettings | undefined {
  if (!isRecord(raw)) return undefined;
  const result: FormSettings = {};
  if (typeof raw.submitLabel === "string" && raw.submitLabel.trim()) {
    result.submitLabel = raw.submitLabel.trim();
  }
  if (typeof raw.successMessage === "string" && raw.successMessage.trim()) {
    result.successMessage = raw.successMessage.trim();
  }
  if (raw.offlineAutoSave === true) result.offlineAutoSave = true;
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Reads the config, tolerating the legacy `voice_enabled` / `ocr_enabled` keys
 * and the legacy `visibility: "PUBLIC_N8L"` marker (mapped to `EXTERNAL_PUBLIC`).
 */
export function parseMultimodalConfig(raw: unknown): FormMultimodalConfig {
  const config = isRecord(raw) ? raw : {};
  const voiceAiEnabled = config.voiceAiEnabled === true || config.voice_enabled === true;
  const visionOcrEnabled = config.visionOcrEnabled === true || config.ocr_enabled === true;
  const formType = parseFormType(config.formType ?? config.visibility);

  return {
    voiceAiEnabled,
    visionOcrEnabled,
    formType,
    visibility: formType,
    description: typeof config.description === "string" ? config.description : undefined,
    onCaptureAgentMembershipId:
      typeof config.onCaptureAgentMembershipId === "string" ? config.onCaptureAgentMembershipId : null,
    conditionalLogic: parseConditionalLogic(config.conditionalLogic),
    formSettings: parseFormSettings(config.formSettings),
    voice_enabled: voiceAiEnabled,
    ocr_enabled: visionOcrEnabled,
  };
}

export function parseFormStatus(value: unknown): FormStatus {
  if (value === "PUBLISHED") return "PUBLISHED";
  if (value === "ARCHIVED") return "ARCHIVED";
  return "DRAFT";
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
 * Slice 14 — lightweight file metadata persisted in a `file` field's JSONB
 * value. The object bytes live in private S3; only this envelope is stored.
 */
export interface FileMetadata {
  key: string;
  url: string;
  name: string;
  size: number;
  mimeType: string;
}

/** Coerces a `file` submission value into `FileMetadata` (legacy string ok). */
export function normalizeFileMetadata(raw: unknown): FileMetadata | string {
  if (typeof raw === "string") return raw.trim();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";

  const source = raw as Record<string, unknown>;
  const key = typeof source.key === "string" ? source.key : "";
  const url = typeof source.url === "string" ? source.url : "";
  const name = typeof source.name === "string" ? source.name : "";
  const mimeType = typeof source.mimeType === "string" ? source.mimeType : "";
  const size = typeof source.size === "number" && Number.isFinite(source.size) ? source.size : 0;

  return { key, url, name, size, mimeType };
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
          errors.push({ field: field.name, message: `شبا «${field.label}» باید ۲۴ رقم و معتبر باشد.` });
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
      case "file": {
        // Slice 14: a `file` field stores lightweight metadata (the object lives
        // in private S3 behind a pre-signed gateway, never in this JSONB).
        normalized[field.name] = normalizeFileMetadata(raw);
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
