/**
 * NoroForm — General AI Skills at `1x` (deterministic, no external LLM yet).
 *
 * Both skills follow the exact `CreditService.advisorChat` precedent: the `1x`
 * charge is REAL (via `CreditMeterService` on the `INTERACTIVE` channel, inside
 * the caller's `withTenantTransaction`), while generation/extraction itself is a
 * deterministic Persian keyword + Iranian-regex engine so local verification is
 * fast and 100% reproducible. Wiring the global LLM gateway is a separate
 * slice; only `generateFieldSuggestions` / `extractFieldValues` would change.
 */
import { toAsciiDigits, type FormField, type FormFieldType } from "./form-fields";

export interface FieldTemplate {
  /** Persian keywords that trigger this field. */
  keywords: string[];
  type: FormFieldType;
  label: string;
  required: boolean;
  options?: string[];
  currencyUnit?: "TOMAN" | "RIAL";
}

/** Each template is emitted at most once, in declaration order. */
export const FIELD_TEMPLATES: FieldTemplate[] = [
  { keywords: ["پلاک"], type: "text", label: "شماره پلاک", required: true },
  { keywords: ["کد ملی", "کدملی"], type: "national_id", label: "کد ملی", required: true },
  {
    keywords: ["موبایل", "همراه", "شماره تماس"],
    type: "mobile_ir",
    label: "شماره موبایل",
    required: true,
  },
  { keywords: ["شبا", "iban"], type: "iban_sheba", label: "شماره شبا", required: true },
  { keywords: ["شماره کارت", "کارت"], type: "text", label: "شماره کارت", required: false },
  {
    keywords: ["هزینه", "مبلغ", "قیمت", "تومان", "ریال", "تنخواه", "بودجه"],
    type: "currency_irr",
    label: "مبلغ (تومان)",
    required: false,
    currencyUnit: "TOMAN",
  },
  { keywords: ["تاریخ"], type: "jalali_date", label: "تاریخ", required: true },
  {
    keywords: ["استان", "شهر", "آدرس"],
    type: "province_city",
    label: "استان و شهر",
    required: false,
  },
  {
    keywords: ["شرح", "توضیح", "دلیل", "علت"],
    type: "textarea",
    label: "شرح و توضیحات",
    required: false,
  },
  {
    keywords: ["نام و نام خانوادگی", "نام مشتری", "نام متقاضی", "نام پرسنل", "نام"],
    type: "text",
    label: "نام و نام خانوادگی",
    required: true,
  },
  { keywords: ["خودرو"], type: "text", label: "مشخصات خودرو", required: false },
  {
    keywords: ["نوع مرخصی", "نوع درخواست", "نوع فاکتور", "نوع"],
    type: "select",
    label: "نوع",
    required: true,
    options: ["روزانه", "ساعتی", "سایر"],
  },
  { keywords: ["تعداد", "مقدار"], type: "number", label: "تعداد", required: false },
  { keywords: ["پیوست", "تصویر", "سند", "مدرک"], type: "file", label: "پیوست", required: false },
  { keywords: ["تأیید", "تایید"], type: "checkbox", label: "تأیید صحت اطلاعات", required: false },
];

const FALLBACK_TEMPLATES: FieldTemplate[] = [
  { keywords: [], type: "text", label: "نام و نام خانوادگی", required: true },
  { keywords: [], type: "mobile_ir", label: "شماره موبایل", required: true },
  { keywords: [], type: "textarea", label: "شرح درخواست", required: false },
];

/** Deterministic prompt → field suggestions (the `1x` generate-fields skill). */
export function generateFieldSuggestions(prompt: string): FormField[] {
  const haystack = prompt.trim().toLowerCase();
  const picked: FieldTemplate[] = [];

  for (const template of FIELD_TEMPLATES) {
    const hit = template.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
    if (hit && !picked.some((p) => p.label === template.label)) picked.push(template);
  }

  if (picked.length === 0) picked.push(...FALLBACK_TEMPLATES);

  return picked.map((template, index) => ({
    name: keyForLabel(template.label, index),
    label: template.label,
    type: template.type,
    required: template.required,
    options: template.options,
    currencyUnit: template.currencyUnit,
    order: index,
  }));
}

const LABEL_KEY_MAP: Array<[string, string]> = [
  ["ملی", "national_id"],
  ["موبایل", "mobile"],
  ["شبا", "sheba"],
  ["کارت", "card_number"],
  ["پلاک", "plate_number"],
  ["مبلغ", "amount"],
  ["تاریخ", "date"],
  ["شهر", "province_city"],
  ["توضیح", "description"],
  ["شرح", "description"],
  ["نام", "full_name"],
  ["خودرو", "vehicle"],
  ["نوع", "category"],
  ["تعداد", "quantity"],
  ["پیوست", "attachment"],
  ["تأیید", "confirmed"],
];

/** ASCII, schema-safe field key derived from a Persian label. */
export function keyForLabel(label: string, index: number): string {
  for (const [needle, key] of LABEL_KEY_MAP) {
    if (label.includes(needle)) return key;
  }
  return `field_${index + 1}`;
}

// ---------------------------------------------------------------------------
// Autofill (VOICE_AI / VISION_OCR) — deterministic extraction
// ---------------------------------------------------------------------------

const SHEBA_RE = /IR\s*(\d[\d\s-]{20,30})/i;
const MOBILE_RE = /(?:^|[^\d])(09\d{9})(?![\d])/;
const NATIONAL_ID_RE = /(?:^|[^\d])(\d{10})(?![\d])/;

function normalizeText(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, " ");
}

export interface ExtractionResult {
  values: Record<string, string>;
  matched: string[];
}

/**
 * Extracts key→value pairs for the given schema fields from free text (voice
 * transcript or scanned invoice/ID text). Only fields declared on the form can
 * be filled — nothing is inferred beyond `fieldsSchema`.
 */
export function extractFieldValues(fields: FormField[], inputText: string): ExtractionResult {
  const text = normalizeText(inputText);
  const compact = text.replace(/\s/g, "");

  const shebaMatch = SHEBA_RE.exec(compact);
  const found = {
    sheba: shebaMatch ? `IR${toAsciiDigits(shebaMatch[1])}` : null,
    mobile: MOBILE_RE.exec(text)?.[1] ?? null,
    nationalId: NATIONAL_ID_RE.exec(text)?.[1] ?? null,
  };

  const values: Record<string, string> = {};
  const matched: string[] = [];

  for (const field of fields) {
    const value = extractForField(field, text, found);
    if (value !== null && value !== "") {
      values[field.name] = value;
      matched.push(field.name);
    }
  }

  return { values, matched };
}

function extractForField(
  field: FormField,
  text: string,
  found: { sheba: string | null; mobile: string | null; nationalId: string | null },
): string | null {
  switch (field.type) {
    case "iban_sheba":
      return found.sheba;
    case "mobile_ir":
      return found.mobile;
    case "national_id":
      return found.nationalId;
    case "currency_irr":
    case "number":
      return amountNear(text, field.label);
    case "jalali_date": {
      const match = /(\d{4}[/-]\d{1,2}[/-]\d{1,2})/.exec(text);
      return match ? match[1] : null;
    }
    case "province_city": {
      const match = /(?:استان|شهر)\s*[::]?\s*([^\s،,.]{2,25})/.exec(text);
      return match ? match[1] : null;
    }
    case "select": {
      if (!field.options) return null;
      return field.options.find((option) => text.includes(option)) ?? null;
    }
    case "checkbox":
      return /(تأیید|تایید|بله)/.test(text) ? "true" : null;
    case "textarea":
      return afterLabel(text, field.label);
    default:
      return afterLabel(text, field.label) ?? afterLabel(text, field.name);
  }
}

/**
 * Finds the numeric amount following a label, tolerating Persian thousands
 * separators and the «تومان» / «ریال» suffix.
 */
function amountNear(text: string, label: string): string | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:${escaped})[^\\d]{0,12}(\\d[\\d.,]{1,20})`, "i");
  const match = pattern.exec(text);
  if (match) return toAsciiDigits(match[1]) || null;

  const generic = /(\d[\d.,]{2,20})\s*(?:تومان|ریال)/.exec(text);
  return generic ? toAsciiDigits(generic[1]) || null : null;
}

/** Captures the free-text value that follows a `label:` marker. */
function afterLabel(text: string, label: string): string | null {
  if (!label) return null;
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:${escaped})\\s*[::]\\s*([^،,;\\n]{2,120})`, "i");
  const match = pattern.exec(text);
  return match ? match[1].trim() : null;
}
