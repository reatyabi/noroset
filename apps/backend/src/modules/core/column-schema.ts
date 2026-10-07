/**
 * Shared Column-Schema Contract — the `columns_schema` JSONB wrapper used by
 * `norodata_tables.columns_schema`.
 *
 * Lives in `modules/core` (Zone 2) so that every spoke (`NoroForm`, `NoroFlow`,
 * the AI Fabric bootstrap, …) may import it WITHOUT violating the "no direct
 * cross-spoke imports" rule. It is pure logic over JSONB — no DB access, no new
 * tables/columns, so the frozen 27-table schema stays intact.
 *
 * The 27-table PostgreSQL schema is frozen, so the table-level classification
 * does NOT get its own columns. Instead `norodata_tables.columns_schema` is
 * written as a backward-compatible WRAPPER:
 *
 *   { "__classification": { sensitivityLevel, domainCategory, aiIndexEnabled,
 *                           aiContextNote },
 *     "columns": [ ...column definitions... ] }
 *
 * `readColumnsSchema()` transparently accepts the LEGACY BARE ARRAY shape
 * (produced by earlier slices / the marketplace bootstrap / NoroForm's
 * `toColumnSchema`) so nothing needs a data migration.
 */
import {
  DEFAULT_DOMAIN_CATEGORY,
  DEFAULT_SENSITIVITY_LEVEL,
  isDomainCategory,
  isSensitivityLevel,
  type DataDomainCategory,
  type SensitivityLevel,
} from "./clearance";

/** Column types shared with NoroForm's `fields_schema` plus `formula`. */
export const NORODATA_COLUMN_TYPES = [
  "text",
  "textarea",
  "number",
  "select",
  "checkbox",
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
  "formula",
] as const;

export type NoroDataColumnType = (typeof NORODATA_COLUMN_TYPES)[number];

export interface NoroDataColumn {
  key: string;
  label: string;
  type: NoroDataColumnType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
  currencyUnit?: "TOMAN" | "RIAL";
  /** `colA * colB` / `colA + colB` — evaluated client-side for display only. */
  formula?: string;
  order?: number;
}

export interface TableClassification {
  sensitivityLevel: SensitivityLevel;
  domainCategory: DataDomainCategory;
  aiIndexEnabled: boolean;
  aiContextNote: string;
}

export interface ColumnsSchemaWrapper {
  __classification: TableClassification;
  columns: NoroDataColumn[];
}

export const DEFAULT_CLASSIFICATION: TableClassification = {
  sensitivityLevel: DEFAULT_SENSITIVITY_LEVEL,
  domainCategory: DEFAULT_DOMAIN_CATEGORY,
  aiIndexEnabled: true,
  aiContextNote: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNoroDataColumnType(value: unknown): value is NoroDataColumnType {
  return typeof value === "string" && (NORODATA_COLUMN_TYPES as readonly string[]).includes(value);
}

/** Persian-safe ASCII column key (`c1`, `total_amount`, …). */
export function normalizeColumnKey(raw: unknown, fallbackIndex: number): string {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const ascii = value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
  return /^[a-z]/.test(ascii) ? ascii : `c${fallbackIndex}`;
}

/** Parses (and defensively repairs) an untrusted `columns` array. */
export function parseColumns(raw: unknown): NoroDataColumn[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const columns: NoroDataColumn[] = [];

  raw.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    let key = normalizeColumnKey(entry.key ?? entry.name, index + 1);
    while (seen.has(key)) key = `${key}_${index + 1}`;
    seen.add(key);

    const type = isNoroDataColumnType(entry.type) ? entry.type : "text";
    const label =
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : typeof entry.name === "string" && entry.name.trim()
          ? entry.name.trim()
          : key;

    const options = Array.isArray(entry.options)
      ? entry.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0)
      : undefined;

    columns.push({
      key,
      label,
      type,
      required: entry.required === true,
      ...(type === "select" ? { options: options && options.length > 0 ? options : ["—"] } : {}),
      ...(typeof entry.placeholder === "string" ? { placeholder: entry.placeholder } : {}),
      ...(typeof entry.helpText === "string" ? { helpText: entry.helpText } : {}),
      ...(entry.currencyUnit === "RIAL" || entry.currencyUnit === "TOMAN"
        ? { currencyUnit: entry.currencyUnit }
        : {}),
      ...(typeof entry.formula === "string" && entry.formula.trim()
        ? { formula: entry.formula.trim() }
        : {}),
      order: typeof entry.order === "number" ? entry.order : index,
    });
  });

  return columns.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Parses an untrusted classification payload, filling every default. */
export function parseClassification(raw: unknown): TableClassification {
  const source = isRecord(raw) ? raw : {};
  return {
    sensitivityLevel: isSensitivityLevel(source.sensitivityLevel)
      ? source.sensitivityLevel
      : DEFAULT_SENSITIVITY_LEVEL,
    domainCategory: isDomainCategory(source.domainCategory)
      ? source.domainCategory
      : DEFAULT_DOMAIN_CATEGORY,
    aiIndexEnabled: source.aiIndexEnabled === false ? false : true,
    aiContextNote: typeof source.aiContextNote === "string" ? source.aiContextNote.slice(0, 2000) : "",
  };
}

/**
 * Reads `columns_schema` from the database — accepts BOTH the wrapper and the
 * legacy bare array, so pre-existing rows keep working with zero migration.
 */
export function readColumnsSchema(raw: unknown): ColumnsSchemaWrapper {
  if (Array.isArray(raw)) {
    return { __classification: { ...DEFAULT_CLASSIFICATION }, columns: parseColumns(raw) };
  }
  if (isRecord(raw)) {
    const classification = parseClassification(raw.__classification);
    const columns = Array.isArray(raw.columns)
      ? parseColumns(raw.columns)
      : parseColumns(raw.fields ?? []);
    return { __classification: classification, columns };
  }
  return { __classification: { ...DEFAULT_CLASSIFICATION }, columns: [] };
}

/** Serializes back to the wrapper shape (always array-compatible on `columns`). */
export function writeColumnsSchema(
  columns: NoroDataColumn[],
  classification: TableClassification,
): ColumnsSchemaWrapper {
  return {
    __classification: {
      sensitivityLevel: classification.sensitivityLevel,
      domainCategory: classification.domainCategory,
      aiIndexEnabled: classification.aiIndexEnabled,
      aiContextNote: classification.aiContextNote,
    },
    columns,
  };
}

export function classificationOf(raw: unknown): TableClassification {
  return readColumnsSchema(raw).__classification;
}

/**
 * Extracts ONLY the classification keys the caller actually supplied, so a
 * template's classification is never overwritten by parser defaults.
 */
export function explicitClassification(raw: unknown): Partial<TableClassification> {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const explicit: Partial<TableClassification> = {};
  if (source.sensitivityLevel !== undefined) {
    explicit.sensitivityLevel = parseClassification(source).sensitivityLevel;
  }
  if (source.domainCategory !== undefined) {
    explicit.domainCategory = parseClassification(source).domainCategory;
  }
  if (typeof source.aiIndexEnabled === "boolean") {
    explicit.aiIndexEnabled = source.aiIndexEnabled;
  }
  if (typeof source.aiContextNote === "string") {
    explicit.aiContextNote = source.aiContextNote.slice(0, 2000);
  }
  return explicit;
}

export function isAiIndexEnabled(raw: unknown): boolean {
  return readColumnsSchema(raw).__classification.aiIndexEnabled;
}

/**
 * Finds the entity's STATUS column in a table's `columns_schema`: an explicit
 * `key` match first, then a case-insensitive key/label match, then the first
 * `select`-typed column (the canonical state/status representation).
 *
 * Used by `NoroFlow`'s entity-driven engine to resolve which JSONB field drives
 * stage transitions — no new table or column required.
 */
export function findStatusColumn(
  columns: NoroDataColumn[],
  explicitKey?: string | null,
): NoroDataColumn | null {
  const wanted = typeof explicitKey === "string" ? explicitKey.trim().toLowerCase() : "";
  if (wanted) {
    const exact = columns.find((c) => c.key.toLowerCase() === wanted);
    if (exact) return exact;
    const loose = columns.find(
      (c) => c.label.toLowerCase() === wanted || c.label.trim() === explicitKey?.trim(),
    );
    if (loose) return loose;
  }

  const byName = columns.find((c) =>
    ["status", "state", "stage", "vaziat", "vaziyat"].some((n) => c.key.toLowerCase() === n),
  );
  if (byName) return byName;

  const byLabel = columns.find((c) => /وضعیت|مرحله|انتظام/.test(c.label));
  if (byLabel) return byLabel;

  return columns.find((c) => c.type === "select") ?? null;
}
