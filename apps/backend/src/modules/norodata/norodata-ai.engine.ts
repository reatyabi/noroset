/**
 * NoroData — General AI Skills deterministic engine (`1x` base NoroAI).
 *
 * Mirrors `noroform-ai.engine.ts`: the LLM gateway is not wired in the MVP, so
 * every skill is resolved deterministically. The credit deduction performed by
 * `NoroDataAiService` is real and happens inside the caller's ACID transaction.
 */
import {
  DEFAULT_DOMAIN_CATEGORY,
  isDomainCategory,
  type DataDomainCategory,
  type SensitivityLevel,
} from "../core/clearance";
import { normalizeColumnKey, type NoroDataColumn, type NoroDataColumnType } from "./schema";

// ---------------------------------------------------------------------------
// Persian text / digit normalization (ک/ی, «،», Persian digits)
// ---------------------------------------------------------------------------

const ARABIC_TO_PERSIAN: Array<[RegExp, string]> = [
  [/\u064A/g, "\u06CC"], // ي -> ی
  [/\u0649/g, "\u06CC"], // ى -> ی
  [/\u0643/g, "\u06A9"], // ك -> ک
  [/[\u200C\u200F\u200E]/g, " "], // ZWNJ / bidi marks -> space
  [/\u0640/g, ""], // tatweel
];

export function normalizePersianText(input: unknown): string {
  if (typeof input !== "string") return "";
  let value = input;
  for (const [pattern, replacement] of ARABIC_TO_PERSIAN) {
    value = value.replace(pattern, replacement);
  }
  return value.replace(/\s+/g, " ").trim();
}

export function toAsciiDigits(input: unknown): string {
  if (typeof input === "number" && Number.isFinite(input)) return String(Math.trunc(input));
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function toAsciiNumber(input: unknown): number | null {
  const digits = toAsciiDigits(input).replace(/[,\s\u066C]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(digits)) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

/** `۰۹۱۲۳۴۵۶۷۸۹` / `+98912…` / `0912 …` → `09123456789`. */
export function normalizeIranianMobile(input: unknown): string | null {
  const digits = toAsciiDigits(input).replace(/\D/g, "");
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  if (/^00989\d{9}$/.test(digits)) return `0${digits.slice(4)}`;
  if (/^989\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  return null;
}

/** `IR…` / bare 24 digits / 22-digit body → canonical `IR` + 24 digits. */
export function normalizeSheba(input: unknown): string | null {
  const raw = toAsciiDigits(input).toUpperCase().replace(/[^0-9A-Z]/g, "");
  const digits = raw.replace(/^IR/, "").replace(/\D/g, "");
  if (digits.length === 24) return `IR${digits}`;
  if (digits.length === 22) return `IR${digits}`;
  return null;
}

export function normalizeNationalId(input: unknown): string | null {
  const digits = toAsciiDigits(input).replace(/\D/g, "");
  return digits.length === 10 ? digits : null;
}

// ---------------------------------------------------------------------------
// Skill 1: natural-language prompt -> classified table definition
// ---------------------------------------------------------------------------

const DOMAIN_KEYWORDS: Array<[DataDomainCategory, string[]]> = [
  ["FINANCE", ["مالی", "حساب", "هزینه", "درآمد", "فاکتور", "پرداخت", "شبا", "بودجه", "خزانه"]],
  ["HR", ["پرسنل", "کارکن", "حقوق", "استخدام", "مرخصی", "منابع انسانی", "کارمند"]],
  ["SALES", ["فروش", "مشتری", "سرنخ", "بازاریابی", "پیش‌فاکتور", "قرارداد", "نماینده"]],
  ["OPERATIONS", ["انبار", "کالا", "محصول", "عملیات", "تولید", "حمل", "تعمیر", "نگهداری"]],
  ["QUALITY_ISO", ["کیفیت", "ایزو", "iso", "ریسک", "عدم انطباق", "بازرسی", "ممیزی"]],
  ["STRATEGY", ["استراتژی", "okr", "هدف", "شاخص", "kpi", "چشم‌انداز", "برنامه"]],
];

const SENSITIVE_KEYWORDS: Array<[SensitivityLevel, string[]]> = [
  ["RESTRICTED", ["حقوق", "دستمزد", "کد ملی", "شبا", "پرسنلی", "محرمانه", "قرارداد کار"]],
  ["CONFIDENTIAL", ["مشتری", "قیمت تمام‌شده", "سود", "مالی", "قرارداد", "کارمند"]],
  ["PUBLIC", ["کاتالوگ", "عمومی", "اطلاع‌رسانی", "راهنما", "گزارش عمومی"]],
];

interface FieldHint {
  keywords: string[];
  key: string;
  label: string;
  type: NoroDataColumnType;
  options?: string[];
}

const FIELD_HINTS: FieldHint[] = [
  { keywords: ["موبایل", "تلفن همراه", "همراه"], key: "mobile", label: "موبایل", type: "mobile_ir" },
  { keywords: ["کد ملی", "ملی"], key: "national_id", label: "کد ملی", type: "national_id" },
  { keywords: ["شبا", "iban", "حساب بانکی"], key: "shaba", label: "شماره شبا", type: "iban_sheba" },
  { keywords: ["تاریخ", "زمان"], key: "date", label: "تاریخ", type: "jalali_date" },
  { keywords: ["شهر", "استان", "موقعیت"], key: "province_city", label: "استان و شهر", type: "province_city" },
  { keywords: ["مبلغ", "قیمت", "هزینه", "حقوق", "درآمد"], key: "amount", label: "مبلغ (تومان)", type: "currency_irr" },
  { keywords: ["تعداد", "موجودی", "عدد", "درصد", "امتیاز"], key: "quantity", label: "تعداد", type: "number" },
  { keywords: ["توضیح", "شرح", "یادداشت", "ملاحظات"], key: "notes", label: "توضیحات", type: "textarea" },
  {
    keywords: ["وضعیت", "مرحله", "status"],
    key: "status",
    label: "وضعیت",
    type: "select",
    options: ["جدید", "در جریان", "تکمیل‌شده", "لغو شده"],
  },
  { keywords: ["نام", "عنوان", "موضوع"], key: "title", label: "عنوان", type: "text" },
];

export interface GeneratedTableDefinition {
  name: string;
  classification: {
    sensitivityLevel: SensitivityLevel;
    domainCategory: DataDomainCategory;
    aiIndexEnabled: boolean;
    aiContextNote: string;
  };
  columns: NoroDataColumn[];
}

/** Persian prompt → a ready-to-edit classified table definition. */
export function generateTableDefinition(prompt: string): GeneratedTableDefinition {
  const text = normalizePersianText(prompt).toLowerCase();

  let domainCategory: DataDomainCategory = DEFAULT_DOMAIN_CATEGORY;
  for (const [category, keywords] of DOMAIN_KEYWORDS) {
    if (keywords.some((k) => text.includes(k))) {
      domainCategory = category;
      break;
    }
  }

  let sensitivityLevel: SensitivityLevel = "INTERNAL";
  for (const [level, keywords] of SENSITIVE_KEYWORDS) {
    if (keywords.some((k) => text.includes(k))) {
      sensitivityLevel = level;
      break;
    }
  }

  const columns: NoroDataColumn[] = [];
  const seen = new Set<string>();
  for (const hint of FIELD_HINTS) {
    if (!hint.keywords.some((k) => text.includes(k))) continue;
    if (seen.has(hint.label)) continue;
    seen.add(hint.label);
    columns.push({
      key: normalizeColumnKey(hint.key, columns.length + 1),
      label: hint.label,
      type: hint.type,
      required: columns.length === 0,
      ...(hint.options ? { options: hint.options } : {}),
      order: columns.length,
    });
  }

  if (columns.length < 3) {
    const fallbacks: NoroDataColumn[] = [
      { key: "title", label: "عنوان", type: "text", required: true, order: 0 },
      { key: "amount", label: "مبلغ (تومان)", type: "currency_irr", required: false, order: 1 },
      { key: "date", label: "تاریخ", type: "jalali_date", required: false, order: 2 },
      {
        key: "status",
        label: "وضعیت",
        type: "select",
        required: false,
        options: ["جدید", "در جریان", "تکمیل‌شده"],
        order: 3,
      },
      { key: "notes", label: "توضیحات", type: "textarea", required: false, order: 4 },
    ];
    for (const fallback of fallbacks) {
      if (columns.length >= 5) break;
      if (columns.some((c) => c.key === fallback.key)) continue;
      columns.push({ ...fallback, order: columns.length });
    }
  }

  const rawName = normalizePersianText(prompt);
  const name = (rawName.length >= 3 ? rawName : "جدول جدید").slice(0, 60);
  const domain = isDomainCategory(domainCategory) ? domainCategory : DEFAULT_DOMAIN_CATEGORY;

  return {
    name,
    classification: {
      sensitivityLevel,
      domainCategory: domain,
      aiIndexEnabled: sensitivityLevel !== "RESTRICTED",
      aiContextNote: `این جدول بر پایه درخواست «${name}» ساخته شده و در حوزه ${domain} طبقه‌بندی می‌شود.`,
    },
    columns,
  };
}

// ---------------------------------------------------------------------------
// Skill 2: natural-language filter / Q&A over classified tables
// ---------------------------------------------------------------------------

export type FilterOperator = "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "contains";

export interface ParsedFilter {
  operator: FilterOperator;
  value: number | string;
}

export interface ParsedQuery {
  filters: ParsedFilter[];
  /** `all` (records), `sum`, `avg`, `count` — drives the analytical answer. */
  aggregate: "all" | "sum" | "avg" | "count";
  keywords: string[];
}

const OPERATOR_KEYWORDS: Array<[FilterOperator, string[]]> = [
  ["gte", ["بیشتر یا مساوی", "حداقل", "بالاتر از", "بیش از", "بیشتر از", ">"].map(normalizePersianText)],
  ["lte", ["کمتر یا مساوی", "حداکثر", "پایین‌تر از", "کمتر از", "زیر", "<"].map(normalizePersianText)],
  ["neq", ["بجز", "غیر از", "نامساوی"].map(normalizePersianText)],
  ["contains", ["شامل", "دارای", "حاوی"].map(normalizePersianText)],
  ["eq", ["برابر", "بساوی", "مساوی", "="].map(normalizePersianText)],
];

const AGGREGATE_KEYWORDS: Array<[ParsedQuery["aggregate"], string[]]> = [
  ["avg", ["میانگین", "متوسط"]],
  ["sum", ["جمع", "مجموع", "کل", "حاصل‌جمع"]],
  ["count", ["تعداد", "چند تا", "چندتا"]],
];

/** Extracts `>= 5` style constraints plus an aggregate intent from Persian NL. */
export function parseNaturalLanguageQuery(input: string): ParsedQuery {
  const text = normalizePersianText(input);
  const filters: ParsedFilter[] = [];

  // Comparator filters: «بیشتر از ۵۰۰», «کمتر از 100»
  const comparatorRe = /(بیشتر یا مساوی|حداقل|بالاتر از|بیش از|بیشتر از|کمتر یا مساوی|حداکثر|پایین‌تر از|کمتر از|زیر|شامل|دارای|حاوی|برابر|بساوی|مساوی)\s*([^\s,،]+)/g;
  let match: RegExpExecArray | null;
  while ((match = comparatorRe.exec(text)) !== null) {
    const keyword = normalizePersianText(match[1]);
    const rawValue = match[2];
    const numeric = toAsciiNumber(rawValue);
    const operator =
      OPERATOR_KEYWORDS.find(([, keywords]) => keywords.includes(keyword))?.[0] ?? "contains";
    filters.push({ operator, value: numeric ?? normalizePersianText(rawValue) });
  }

  let aggregate: ParsedQuery["aggregate"] = "all";
  for (const [kind, keywords] of AGGREGATE_KEYWORDS) {
    if (keywords.some((k) => text.includes(k))) {
      aggregate = kind;
      break;
    }
  }

  const keywords = text
    .split(/[\s,،؟?]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !/^\d+$/.test(token))
    .slice(0, 8);

  return { filters, aggregate, keywords };
}

export function matchesFilter(recordValue: unknown, filter: ParsedFilter): boolean {
  if (typeof filter.value === "number") {
    const numeric = toAsciiNumber(recordValue);
    if (numeric === null) return false;
    switch (filter.operator) {
      case "gt":
        return numeric > filter.value;
      case "gte":
        return numeric >= filter.value;
      case "lt":
        return numeric < filter.value;
      case "lte":
        return numeric <= filter.value;
      case "neq":
        return numeric !== filter.value;
      case "eq":
        return numeric === filter.value;
      default:
        return false;
    }
  }

  const haystack = normalizePersianText(recordValue).toLowerCase();
  const needle = filter.value.toLowerCase();
  if (filter.operator === "eq") return haystack === needle;
  if (filter.operator === "neq") return haystack !== needle;
  return haystack.includes(needle);
}

export interface RecordAggregates {
  count: number;
  /** Sum/avg per numeric column key (both Persian digits and floats). */
  numeric: Record<string, { sum: number; avg: number; count: number }>;
}

export function computeAggregates(rows: Array<Record<string, unknown>>): RecordAggregates {
  const numeric: Record<string, { sum: number; avg: number; count: number }> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if (key.startsWith("__")) continue;
      const parsed = toAsciiNumber(value);
      if (parsed === null) continue;
      const bucket = numeric[key] ?? { sum: 0, avg: 0, count: 0 };
      bucket.sum += parsed;
      bucket.count += 1;
      bucket.avg = bucket.sum / bucket.count;
      numeric[key] = bucket;
    }
  }
  return { count: rows.length, numeric };
}

/** Persian analytical answer summarising the matched scope. */
export function buildAnalyticalAnswer(
  aggregate: ParsedQuery["aggregate"],
  aggregates: RecordAggregates,
  tableName: string,
): string {
  if (aggregate === "count") {
    return `تعداد رکوردهای مطابق در جدول «${tableName}» برابر ${aggregates.count} است.`;
  }
  if (aggregate === "sum" || aggregate === "avg") {
    const entries = Object.entries(aggregates.numeric);
    if (entries.length === 0) {
      return `در جدول «${tableName}» ستون عددی برای محاسبه یافت نشد؛ تعداد رکوردهای مطابق ${aggregates.count} است.`;
    }
    const parts = entries
      .slice(0, 4)
      .map(([key, bucket]) =>
        aggregate === "sum"
          ? `${key}: ${Math.round(bucket.sum).toLocaleString("en-US")}`
          : `${key}: ${Math.round(bucket.avg).toLocaleString("en-US")}`,
      );
    const title = aggregate === "sum" ? "جمع کل" : "میانگین";
    return `${title} در جدول «${tableName}» — ${parts.join(" | ")} (بر پایه ${aggregates.count} رکورد).`;
  }
  return `${aggregates.count} رکورد مطابق پرسش شما در جدول «${tableName}» یافت شد.`;
}

// ---------------------------------------------------------------------------
// Skill 3: Persian data cleanse (digits, ک/ی, mobile, Sheba)
// ---------------------------------------------------------------------------

export interface CleanseFieldChange {
  columnKey: string;
  columnLabel: string;
  columnType: string;
  changed: number;
  samples: Array<{ from: string; to: string }>;
}

/**
 * Normalizes one record's values according to its column types. Returns the
 * cleaned payload plus a per-column change report so the UI can show the diff.
 */
export function cleanseRecord(
  data: Record<string, unknown>,
  columns: NoroDataColumn[],
): { cleaned: Record<string, unknown>; changes: CleanseFieldChange[]; changedCount: number } {
  const cleaned: Record<string, unknown> = {};
  const changes: CleanseFieldChange[] = [];
  let changedCount = 0;

  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith("__")) {
      cleaned[key] = value;
      continue;
    }

    const column = columns.find((c) => c.key === key);
    if (!column || value === null || value === undefined || value === "") {
      cleaned[key] = value;
      continue;
    }

    const original = typeof value === "string" ? value : String(value);
    let next: unknown;

    switch (column.type) {
      case "mobile_ir":
        next = normalizeIranianMobile(value) ?? normalizePersianText(value);
        break;
      case "iban_sheba":
        next = normalizeSheba(value) ?? normalizePersianText(value);
        break;
      case "national_id":
        next = normalizeNationalId(value) ?? normalizePersianText(value);
        break;
      case "number":
      case "currency_irr":
        next = toAsciiNumber(value) ?? normalizePersianText(value);
        break;
      default:
        next = normalizePersianText(value);
        break;
    }

    const nextText = typeof next === "string" ? next : String(next);
    if (nextText !== original) {
      changedCount += 1;
      const existing = changes.find((c) => c.columnKey === key);
      const sample = { from: original, to: nextText };
      if (existing) {
        existing.changed += 1;
        if (existing.samples.length < 3) existing.samples.push(sample);
      } else {
        changes.push({
          columnKey: key,
          columnLabel: column.label,
          columnType: column.type,
          changed: 1,
          samples: [sample],
        });
      }
    }

    cleaned[key] = next;
  }

  return { cleaned, changes, changedCount };
}

// ---------------------------------------------------------------------------
// CSV helpers (UTF-8 BOM export / tolerant import)
// ---------------------------------------------------------------------------

export const CSV_BOM = "\uFEFF";

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "string" ? value : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC-4180 export with a UTF-8 BOM so Excel renders Persian correctly. */
export function recordsToCsv(rows: Array<Record<string, unknown>>, columns: NoroDataColumn[]): string {
  const lines = [columns.map((c) => csvCell(c.label)).join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => csvCell(row[c.key])).join(","));
  }
  return CSV_BOM + lines.join("\r\n");
}

/** Tolerant CSV parser (quoted cells, CRLF, optional BOM). */
export function parseCsv(input: string): string[][] {
  const text = input.startsWith(CSV_BOM) ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

/** Type-aware coercion of an incoming CSV cell into its column value. */
export function coerceColumnValue(raw: string, column: NoroDataColumn): unknown {
  const text = normalizePersianText(raw);
  switch (column.type) {
    case "number":
    case "currency_irr":
      return toAsciiNumber(text) ?? text;
    case "checkbox":
      return /^(1|true|بله|دارد|آری)$/i.test(text);
    case "mobile_ir":
      return normalizeIranianMobile(text) ?? text;
    case "iban_sheba":
      return normalizeSheba(text) ?? text;
    case "national_id":
      return normalizeNationalId(text) ?? text;
    default:
      return text;
  }
}

/**
 * Maps parsed CSV rows onto the table's column keys. The first row is treated
 * as a header when it matches column labels/keys; otherwise rows are positional.
 */
export function csvRowsToRecords(
  parsed: string[][],
  columns: NoroDataColumn[],
): { records: Array<Record<string, unknown>>; headerDetected: boolean } {
  if (parsed.length === 0) return { records: [], headerDetected: false };

  const header = parsed[0].map((h) => normalizePersianText(h).toLowerCase());
  const headerDetected = header.some(
    (h) =>
      h.length > 0 &&
      columns.some((c) => normalizePersianText(c.label).toLowerCase() === h || c.key === h),
  );

  const indexByColumn = columns.map((column, columnIndex) => {
    if (!headerDetected) return columnIndex;
    const byKey = header.indexOf(column.key);
    if (byKey !== -1) return byKey;
    return header.indexOf(normalizePersianText(column.label).toLowerCase());
  });

  const body = headerDetected ? parsed.slice(1) : parsed;
  const records = body.map((cells) => {
    const record: Record<string, unknown> = {};
    columns.forEach((column, columnIndex) => {
      const at = indexByColumn[columnIndex];
      if (at === -1 || at >= cells.length) return;
      const raw = cells[at];
      if (raw === undefined || raw.trim() === "") return;
      record[column.key] = coerceColumnValue(raw, column);
    });
    return record;
  });

  return { records, headerDetected };
}
