/**
 * NoroReport — natural-language Persian prompt → `ReportDefinition` drafter.
 *
 * Deterministic keyword heuristics (MVP stand-in for the LLM gateway), mirroring
 * `norodata-ai.engine.ts`. Pure logic: it only inspects the available tables and
 * never touches the database itself.
 *
 * Spoke isolation: the Persian normalization helper is inlined here rather than
 * imported from `norodata`, so no spoke ever imports another spoke (ARCH §2).
 */
import type {
  ReportAggregation,
  ReportChartType,
  ReportDefinition,
  ReportSourceModule,
} from "./report-schema";

const ARABIC_TO_PERSIAN: Array<[RegExp, string]> = [
  [/\u064A/g, "\u06CC"], // ي -> ی
  [/\u0649/g, "\u06CC"], // ى -> ی
  [/\u0643/g, "\u06A9"], // ك -> ک
  [/[\u200C\u200F\u200E]/g, " "], // ZWNJ / bidi marks -> space
  [/\u0640/g, ""], // tatweel
];

/** Arabic→Persian glyph + whitespace normalization for prompt matching. */
function normalizePrompt(input: unknown): string {
  if (typeof input !== "string") return "";
  let value = input;
  for (const [pattern, replacement] of ARABIC_TO_PERSIAN) {
    value = value.replace(pattern, replacement);
  }
  return value.replace(/\s+/g, " ").trim();
}

export interface DraftTableOption {
  id: string;
  name: string;
  numericFields: Array<{ key: string; label: string }>;
  groupFields: Array<{ key: string; label: string }>;
}

const NUMERIC_HINTS = ["مبلغ", "هزینه", "مقدار", "تعداد", "سود", "درآمد", "ریال", "تومان", "امتیاز"];
const AVG_HINTS = ["میانگین", "متوسط", "نرخ"];
const SUM_HINTS = ["جمع", "مجموع", "کل مبلغ", "تراز", "گردش"];
const COUNT_HINTS = ["تعداد", "شمارش", "تکرر", "حجم"];
const PIE_HINTS = ["سهم", "توزیع", "درصد", "سهمیه", "نسبت"];
const LINE_HINTS = ["روند", "روندی", "زمانی", "ماهانه", "هفتگی", "روزانه", "سیر"];
const FLOW_HINTS = ["فرآیند", "گردش کار", "گردش‌کار", "وظیفه", "کارتابل", "sla", "اس‌ال‌ای", "پرونده"];
const FORM_HINTS = ["فرم", "ثبت", "پاسخ", "ارسال", "کانال"];

function pickAggregation(prompt: string): ReportAggregation {
  if (AVG_HINTS.some((h) => prompt.includes(h))) return "AVG";
  if (SUM_HINTS.some((h) => prompt.includes(h))) return "SUM";
  if (COUNT_HINTS.some((h) => prompt.includes(h))) return "COUNT";
  return "COUNT";
}

function pickChartType(prompt: string): ReportChartType {
  if (["شاخص", "kpi", "نسبت کل", "تک عددی"].some((h) => prompt.includes(h))) return "KPI";
  if (PIE_HINTS.some((h) => prompt.includes(h))) return "PIE";
  if (LINE_HINTS.some((h) => prompt.includes(h))) return "LINE";
  return "BAR";
}

function pickSource(prompt: string): ReportSourceModule {
  if (FLOW_HINTS.some((h) => prompt.includes(h))) return "NOROFLOW";
  if (FORM_HINTS.some((h) => prompt.includes(h))) return "NOROFORM";
  return "NORODATA";
}

/** Best-effort table match by name overlap; falls back to the first table. */
function pickTable(prompt: string, tables: DraftTableOption[]): DraftTableOption | null {
  if (tables.length === 0) return null;
  let best: { table: DraftTableOption; score: number } | null = null;
  for (const table of tables) {
    const name = normalizePrompt(table.name);
    const tokens = name.split(" ").filter((t) => t.length >= 3);
    const score =
      (prompt.includes(name) ? 5 : 0) +
      tokens.reduce((sum, token) => (prompt.includes(token) ? sum + 2 : sum), 0) +
      table.numericFields.reduce(
        (sum, f) => (prompt.includes(normalizePrompt(f.label)) ? sum + 1 : sum),
        0,
      );
    if (score > 0 && (!best || score > best.score)) best = { table, score };
  }
  return best?.table ?? null;
}

/**
 * Turns a Persian prompt into a persistable report draft. The result is always a
 * valid `ReportDefinition`, so the caller can save it or hand it to the builder.
 */
export function draftReportFromPrompt(input: {
  prompt: string;
  tables: DraftTableOption[];
  idFactory: () => string;
}): { definition: ReportDefinition; rationale: string } {
  const prompt = normalizePrompt(input.prompt);
  const sourceModule = pickSource(prompt);
  const aggregation = pickAggregation(prompt);
  const chartType = pickChartType(prompt);
  const table = sourceModule === "NORODATA" ? pickTable(prompt, input.tables) : null;

  const metricField =
    aggregation === "COUNT"
      ? undefined
      : table?.numericFields.find((f) => prompt.includes(normalizePrompt(f.label)))?.key ??
        table?.numericFields[0]?.key;
  const groupByField =
    sourceModule === "NOROFLOW"
      ? prompt.includes("مرحله") || prompt.includes("استیج")
        ? "stage"
        : prompt.includes("فرآیند")
          ? "definition"
          : "status"
      : sourceModule === "NOROFORM"
        ? prompt.includes("کانال")
          ? "channel"
          : prompt.includes("روز") || prompt.includes("تاریخ")
            ? "day"
            : "schema"
        : table?.groupFields[0]?.key;

  const title =
    prompt.length === 0
      ? "گزارش هوشمند"
      : prompt.length <= 60
        ? prompt
        : `${prompt.slice(0, 57)}…`;

  const definition: ReportDefinition = {
    id: input.idFactory(),
    title,
    sourceModule,
    sourceTableId: table?.id,
    groupByField,
    aggregation,
    metricField: aggregation === "COUNT" ? undefined : metricField,
    chartType,
  };

  const rationale =
    `منبع «${sourceModule}»، تجمیع «${aggregation}»، گروه‌بندی «${groupByField ?? "کل"}» ` +
    `و نمودار «${chartType}» بر پایه کلیدواژه‌های درخواست شما انتخاب شد.`;

  return { definition, rationale };
}
