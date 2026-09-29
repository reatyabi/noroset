import { deleteJson, getJson, patchJson, postJson } from "@/lib/auth-client";

// ---------------------------------------------------------------------------
// Organizational data classification (stored inside `columns_schema`)
// ---------------------------------------------------------------------------

export type SensitivityLevel = "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED";

export type DomainCategory =
  | "FINANCE"
  | "HR"
  | "SALES"
  | "OPERATIONS"
  | "QUALITY_ISO"
  | "STRATEGY"
  | "GENERAL";

export type NoroDataColumnType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "checkbox"
  | "currency_irr"
  | "jalali_date"
  | "iban_sheba"
  | "national_id"
  | "mobile_ir"
  | "province_city"
  | "formula";

export type NoroDataColumn = {
  key: string;
  label: string;
  type: NoroDataColumnType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
  currencyUnit?: "TOMAN" | "RIAL";
  formula?: string;
  order?: number;
};

export const SENSITIVITY_LABELS: Record<SensitivityLevel, string> = {
  PUBLIC: "عمومی",
  INTERNAL: "داخلی",
  CONFIDENTIAL: "محرمانه",
  RESTRICTED: "فوق محرمانه",
};

/** Tailwind badge classes per sensitivity level (workspace, light + dark). */
export const SENSITIVITY_BADGE_CLASS: Record<SensitivityLevel, string> = {
  PUBLIC: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  INTERNAL: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  CONFIDENTIAL: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  RESTRICTED: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

export const DOMAIN_LABELS: Record<DomainCategory, string> = {
  FINANCE: "مالی و حسابداری",
  HR: "منابع انسانی",
  SALES: "فروش و بازاریابی",
  OPERATIONS: "عملیات",
  QUALITY_ISO: "کیفیت و ایزو",
  STRATEGY: "استراتژی",
  GENERAL: "عمومی",
};

export const COLUMN_TYPE_LABELS: Record<NoroDataColumnType, string> = {
  text: "متن",
  textarea: "متن بلند",
  number: "عدد",
  select: "انتخابی",
  checkbox: "بله / خیر",
  currency_irr: "مبلغ (تومان)",
  jalali_date: "تاریخ شمسی",
  iban_sheba: "شبا",
  national_id: "کد ملی",
  mobile_ir: "موبایل",
  province_city: "استان و شهر",
  formula: "فرمول",
};

export const COLUMN_TYPES: NoroDataColumnType[] = [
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
];

export const SENSITIVITY_LEVELS: SensitivityLevel[] = [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
];

export const DOMAIN_CATEGORIES: DomainCategory[] = [
  "FINANCE",
  "HR",
  "SALES",
  "OPERATIONS",
  "QUALITY_ISO",
  "STRATEGY",
  "GENERAL",
];

export type NoroDataTable = {
  id: string;
  name: string;
  columnsSchema: NoroDataColumn[];
  columns: NoroDataColumn[];
  viewsConfig: unknown[];
  isShadow: boolean;
  visibilityScope: string;
  createdAt: string;
  /** Unwrapped classification (backend flattens the `__classification` header). */
  sensitivityLevel: SensitivityLevel;
  domainCategory: DomainCategory;
  aiIndexEnabled: boolean;
  aiContextNote: string;
  aiReady: boolean;
};

export type NoroDataRecord = {
  id: string;
  tableId: string;
  sourceSubmissionId: string | null;
  data: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type RecordLink = {
  linkId: string;
  linkType: "RELATES_TO" | "PARENT_OF" | "DEPENDS_ON";
  targetTableId: string;
  targetRecordId: string;
  label: string;
  createdAt: string;
  targetTableName: string;
  targetSensitivityLevel: SensitivityLevel;
};

export const LINK_TYPE_LABELS: Record<RecordLink["linkType"], string> = {
  RELATES_TO: "مرتبط با",
  PARENT_OF: "والدِ",
  DEPENDS_ON: "وابسته به",
};

export type ActivateResult = {
  activeModules: string[];
  shadowModules: string[];
  activated: boolean;
};

export type TableTemplatesResult = {
  clearance: SensitivityLevel;
  templates: Array<{
    key: string;
    title: string;
    description: string;
    classification: {
      sensitivityLevel: SensitivityLevel;
      domainCategory: DomainCategory;
      aiIndexEnabled: boolean;
      aiContextNote: string;
    };
    columnCount: number;
  }>;
};

export type TableRecordsResult = {
  table: {
    id: string;
    name: string;
    columns: NoroDataColumn[];
    isShadow: boolean;
    sensitivityLevel: SensitivityLevel;
    domainCategory: DomainCategory;
    aiIndexEnabled: boolean;
    aiContextNote: string;
    aiReady: boolean;
  };
  clearance: SensitivityLevel;
  records: NoroDataRecord[];
};

export type GeneratedTableResult = {
  prompt: string;
  name: string;
  classification: {
    sensitivityLevel: SensitivityLevel;
    domainCategory: DomainCategory;
    aiIndexEnabled: boolean;
    aiContextNote: string;
  };
  columns: NoroDataColumn[];
  charged: number;
};

export type AiQueryResult = {
  question: string;
  parsed: { filters: unknown[]; aggregate: string; keywords: string[] };
  clearance: SensitivityLevel;
  visibleTables: Array<{ id: string; name: string; sensitivityLevel: SensitivityLevel }>;
  matches: Array<{
    tableId: string;
    tableName: string;
    sensitivityLevel: SensitivityLevel;
    recordId: string;
    data: Record<string, unknown>;
    linkCount: number;
  }>;
  aggregates: { count: number; numeric: Record<string, { sum: number; avg: number; count: number }> };
  answer: string;
  charged: number;
};

export type AiCleanseResult = {
  tableId: string;
  tableName: string;
  scanned: number;
  changedRecords: number;
  changedFields: number;
  changes: Array<{ columnKey: string; columnLabel: string; columnType: string; changed: number }>;
  charged: number;
};

export function listTables() {
  return getJson<NoroDataTable[]>("/norodata/tables");
}

export function listTableTemplates() {
  return getJson<TableTemplatesResult>("/norodata/tables/templates");
}

export function createTable(input: {
  name: string;
  columns?: NoroDataColumn[];
  templateKey?: string;
  classification?: {
    sensitivityLevel: SensitivityLevel;
    domainCategory: DomainCategory;
    aiIndexEnabled: boolean;
    aiContextNote: string;
  };
  onMutateAgentMembershipId?: string | null;
}) {
  return postJson<{ tableId: string; name: string; columns: NoroDataColumn[] }>("/norodata/tables", input);
}

export function updateTable(
  tableId: string,
  input: {
    name?: string;
    columns?: NoroDataColumn[];
    sensitivityLevel?: SensitivityLevel;
    domainCategory?: DomainCategory;
    aiIndexEnabled?: boolean;
    aiContextNote?: string;
    onMutateAgentMembershipId?: string | null;
  },
) {
  return patchJson<{ tableId: string; columns: NoroDataColumn[] }>(`/norodata/tables/${tableId}`, input);
}

export function syncTableAi(tableId: string) {
  return postJson<{ tableId: string; indexed: number; removed: boolean }>(
    `/norodata/tables/${tableId}/sync-ai`,
    {},
  );
}

export function createFormFromTable(tableId: string, title?: string) {
  return postJson<{ formId: string; title: string; fieldCount: number }>(
    `/norodata/tables/${tableId}/create-form`,
    title ? { title } : {},
  );
}

export function listRecords(tableId: string) {
  return getJson<TableRecordsResult>(`/norodata/tables/${tableId}/records`);
}

export function createRecord(tableId: string, data: Record<string, unknown>) {
  return postJson<{ recordId: string; aiGrounded: boolean }>(
    `/norodata/tables/${tableId}/records`,
    data,
  );
}

export function updateRecord(recordId: string, data: Record<string, unknown>) {
  return patchJson<{ recordId: string; version: number }>(`/norodata/records/${recordId}`, data);
}

export function deleteRecord(recordId: string) {
  return deleteJson<{ deleted: boolean }>(`/norodata/records/${recordId}`);
}

export function listRecordLinks(tableId: string, recordId: string) {
  return getJson<{ recordId: string; links: RecordLink[] }>(
    `/norodata/tables/${tableId}/records/${recordId}/links`,
  );
}

export function addRecordLink(
  tableId: string,
  recordId: string,
  input: {
    linkType: RecordLink["linkType"];
    targetTableId: string;
    targetRecordId: string;
    label?: string;
  },
) {
  return postJson<{ link: RecordLink; links: RecordLink[] }>(
    `/norodata/tables/${tableId}/records/${recordId}/links`,
    input,
  );
}

export function exportTableCsv(tableId: string) {
  return getJson<{ fileName: string; rowCount: number; csv: string }>(
    `/norodata/tables/${tableId}/export-csv`,
  );
}

export function importTableCsv(tableId: string, csv: string) {
  return postJson<{ imported: number; headerDetected: boolean; aiGrounded: boolean }>(
    `/norodata/tables/${tableId}/import-csv`,
    { csv },
  );
}

export function aiGenerateTable(prompt: string) {
  return postJson<GeneratedTableResult>("/norodata/ai/generate-table", { prompt });
}

export function aiQueryTable(question: string, tableId?: string) {
  return postJson<AiQueryResult>("/norodata/ai/query", tableId ? { question, tableId } : { question });
}

export function aiCleanseTable(tableId: string) {
  return postJson<AiCleanseResult>(`/norodata/ai/cleanse/${tableId}`, {});
}

export function activateNoroData() {
  return postJson<ActivateResult>("/norodata/activate", {});
}
