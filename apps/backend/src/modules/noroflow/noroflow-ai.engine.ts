/**
 * NoroFlow — deterministic AI engine (Vertical Slice 6C).
 *
 * Pure functions, no DB access and no external LLM call, exactly like
 * `noroform-ai.engine.ts` / `norodata-ai.engine.ts`. The credit deduction is
 * real and happens in the calling service inside the caller's ACID transaction;
 * this engine only produces the deterministic payload. Swapping in a real model
 * gateway later only touches this file.
 */
import { normalizeColumnKey, type NoroDataColumn } from "../core/column-schema";
import type { FlowStage, StageAssigneeType } from "./noroflow-schema";

/** Keyword → (title, statusValue, assignee, slaHours) stage archetypes. */
interface StageArchetype {
  keywords: string[];
  title: string;
  statusValue: string;
  assigneeType: StageAssigneeType;
  slaHours: number;
  instructions: string;
}

const STAGE_ARCHETYPES: StageArchetype[] = [
  {
    keywords: ["ریشه", "علت", "تحلیل", "capa", "عدم‌انطباق", "عدم انطباق"],
    title: "ریشه‌یابی و تحلیل علت",
    statusValue: "در حال ریشه‌یابی",
    assigneeType: "AI_AGENT",
    slaHours: 24,
    instructions: "علت ریشه‌ای با روش ۵ چرا یا استخوان ماهی پیشنهاد شود.",
  },
  {
    keywords: ["کنترل", "بررسی", "اعتبار", "بازرسی", "کارشناسی"],
    title: "کنترل و بررسی کارشناسی",
    statusValue: "در حال بررسی",
    assigneeType: "AI_AGENT",
    slaHours: 12,
    instructions: "مغایرت‌ها و ریسک‌های پرونده به‌صورت چک‌لیست پیشنهاد شود.",
  },
  {
    keywords: ["مالی", "حسابداری", "سند", "هزینه", "فاکتور", "پرداخت", "تنخواه", "مبلغ"],
    title: "کنترل مالی و ثبت سند",
    statusValue: "در انتظار کنترل مالی",
    assigneeType: "ROLE",
    slaHours: 48,
    instructions: "صحت مبالغ، کد اقتصادی و شبا کنترل و سند صادر شود.",
  },
  {
    keywords: ["منابع انسانی", "پرسنل", "مرخصی", "ماموریت", "حضور", "استخدام"],
    title: "تایید منابع انسانی",
    statusValue: "در انتظار منابع انسانی",
    assigneeType: "ROLE",
    slaHours: 24,
    instructions: "سهمیه قانونی و سابقه پرسنلی کنترل شود.",
  },
  {
    keywords: ["مدیر", "سرپرست", "تایید مدیر", "واحد"],
    title: "تایید مدیر واحد",
    statusValue: "در انتظار تایید مدیر",
    assigneeType: "ROLE",
    slaHours: 24,
    instructions: "ضرورت سازمانی درخواست و تداخل با برنامه تیم بررسی شود.",
  },
  {
    keywords: ["کیفیت", "ایزو", "iso", "ممیزی", "استاندارد"],
    title: "تایید مسئول کیفیت",
    statusValue: "در انتظار تایید کیفیت",
    assigneeType: "ROLE",
    slaHours: 48,
    instructions: "انطباق با الزامات استاندارد و مستندات کنترل شود.",
  },
  {
    keywords: ["فروش", "مشتری", "پیش‌فاکتور", "قیمت", "تخفیف", "سفارش"],
    title: "تایید فروش و قیمت‌گذاری",
    statusValue: "در انتظار تایید فروش",
    assigneeType: "ROLE",
    slaHours: 24,
    instructions: "سقف تخفیف مجاز و حاشیه سود کنترل شود.",
  },
  {
    keywords: ["اجرا", "عملیات", "تحویل", "تسویه", "ختام", "بایگانی"],
    title: "اجرا و تسویه نهایی",
    statusValue: "در حال اجرا",
    assigneeType: "ROLE",
    slaHours: 72,
    instructions: "اقدام نهایی ثبت و پرونده بسته شود.",
  },
];

const DEFAULT_ARCHETYPE: StageArchetype = {
  keywords: [],
  title: "بررسی و تصمیم‌گیری",
  statusValue: "در حال بررسی",
  assigneeType: "ROLE",
  slaHours: 24,
  instructions: "اطلاعات پرونده بازبینی و تصمیم ثبت شود.",
};

/** Matches the prompt against the archetype keyword table (order preserved). */
function pickArchetypes(prompt: string): StageArchetype[] {
  const lower = prompt.toLowerCase();
  const picked: StageArchetype[] = [];

  for (const archetype of STAGE_ARCHETYPES) {
    if (archetype.keywords.some((keyword) => lower.includes(keyword.toLowerCase()))) {
      picked.push(archetype);
    }
  }

  if (picked.length === 0) {
    picked.push(
      { ...DEFAULT_ARCHETYPE, title: "ثبت و بررسی اولیه", statusValue: "در حال بررسی" },
      {
        ...DEFAULT_ARCHETYPE,
        title: "تایید نهایی",
        statusValue: "تایید نهایی",
        slaHours: 48,
        instructions: "تصمیم نهایی ثبت و وضعیت پرونده به‌روزرسانی شود.",
      },
    );
  }

  // Cap at 5 stages so the studio stays readable.
  return picked.slice(0, 5);
}

export interface GeneratedFlow {
  title: string;
  description: string;
  entityStatusField: string;
  entryStatusValue: string;
  completedStatusValue: string;
  stages: FlowStage[];
}

/**
 * Deterministic Persian prompt → entity-aware `nodes_config` + binding.
 *
 * When `statusColumn` is supplied (the bound `NoroData` table's status column),
 * the generated stages reuse its real `select` options as `targetStatusValue`
 * wherever they exist, so the produced flow is immediately entity-coherent.
 */
export function generateFlowDefinition(
  prompt: string,
  options: { tableName?: string | null; statusColumn?: NoroDataColumn | null } = {},
): GeneratedFlow {
  const archetypes = pickArchetypes(prompt);
  const statusOptions = (options.statusColumn?.options ?? []).filter((o) => o && o !== "—");

  const stages: FlowStage[] = archetypes.map((archetype, index) => {
    // Prefer a real table status option; fall back to the archetype default.
    const matched = statusOptions.find(
      (option) => option.includes(archetype.statusValue) || archetype.statusValue.includes(option),
    );
    return {
      id: `stage_${index + 1}`,
      order: index,
      title: archetype.title,
      targetStatusValue: matched ?? archetype.statusValue,
      assigneeType: archetype.assigneeType,
      ...(archetype.assigneeType !== "AI_AGENT" ? { assigneeRole: "MEMBER" as const } : {}),
      slaHours: archetype.slaHours,
      instructions: archetype.instructions,
    };
  });

  const title = options.tableName?.trim()
    ? `گردش‌کار ${options.tableName.trim()}`
    : `گردش‌کار ${prompt.trim().slice(0, 40)}`;

  return {
    title,
    description: prompt.trim().slice(0, 300),
    entityStatusField: options.statusColumn?.key ?? "status",
    entryStatusValue: statusOptions[0] ?? "ثبت‌شده",
    completedStatusValue: stages[stages.length - 1]?.targetStatusValue ?? "تایید نهایی",
    stages,
  };
}

// ---------------------------------------------------------------------------
// Stage Agent (TRIGGER channel) — pre-populates the AI suggestion for review
// ---------------------------------------------------------------------------

export interface StageAgentInput {
  stageTitle: string;
  instructions?: string;
  entityLabel: string;
  payload: Record<string, unknown>;
  columns: NoroDataColumn[];
}

export interface StageAgentOutput {
  recommendation: "APPROVE" | "NEEDS_HUMAN_REVIEW";
  summary: string;
  checklist: string[];
  /** Which fields the deterministic checks looked at. */
  examinedFields: string[];
  confidence: number;
}

/** Field-level sanity checks the Stage Agent runs deterministically. */
function inspectPayload(payload: Record<string, unknown>, columns: NoroDataColumn[]) {
  const checked: string[] = [];
  const warnings: string[] = [];

  for (const column of columns) {
    const value = payload[column.key];
    if (value === undefined || value === null || value === "") {
      if (column.required) warnings.push(`مقدار «${column.label}» تکمیل نشده است.`);
      continue;
    }
    checked.push(column.label);

    if (column.type === "currency_irr" || column.type === "number") {
      const amount = Number(value);
      if (Number.isFinite(amount) && amount > 1_000_000_000) {
        warnings.push(`مقدار «${column.label}» غیرمعمول و بزرگ است؛ نیاز به تایید دستی دارد.`);
      }
    }
    if (column.type === "iban_sheba" && typeof value === "string" && !/^IR\d{24}$/.test(value)) {
      warnings.push(`شبا «${column.label}» با فرمت استاندارد مطابقت ندارد.`);
    }
  }

  return { checked, warnings };
}

/**
 * Deterministic Stage Agent: produces a PERSIAN summary + checklist for a stage
 * so a human (or a following stage) has an actionable starting point. Always
 * returns `NEEDS_HUMAN_REVIEW` unless every deterministic check passes cleanly.
 */
export function runStageAgent(input: StageAgentInput): StageAgentOutput {
  const { checked, warnings } = inspectPayload(input.payload, input.columns);
  const hasWarnings = warnings.length > 0;

  const summary = hasWarnings
    ? `مرحله «${input.stageTitle}» برای ${input.entityLabel} بررسی شد و ${warnings.length} مورد نیازمند تایید انسانی است.`
    : `مرحله «${input.stageTitle}» برای ${input.entityLabel} با کنترل‌های خودکار بدون مغایرت انجام شد.`;

  const checklist = [
    input.instructions ?? "دستورالعمل مرحله‌ای ثبت نشده است؛ بر اساس رویه عمومی سازمان بررسی شود.",
    ...warnings,
    ...(checked.length > 0
      ? [`فیلدهای بررسی‌شده: ${checked.join("، ")}`]
      : ["هیچ فیلد تکمیل‌شده‌ای برای بررسی یافت نشد."]),
  ];

  return {
    recommendation: hasWarnings ? "NEEDS_HUMAN_REVIEW" : "APPROVE",
    summary,
    checklist,
    examinedFields: checked,
    confidence: hasWarnings ? 0.55 : 0.82,
  };
}

// ---------------------------------------------------------------------------
// 1x: 3-line executive case summary + suggested administrative referral note
// ---------------------------------------------------------------------------

export interface CaseSummaryInput {
  instanceTitle: string;
  stageTitle: string;
  entityLabel: string;
  payload: Record<string, unknown>;
  columns: NoroDataColumn[];
  slaLabel: string;
}

export interface CaseSummaryOutput {
  /** Exactly three headline lines (Persian). */
  summary: string[];
  referralNote: string;
}

/** Renders a compact `label: value` line for the 3-line summary. */
function describePayload(payload: Record<string, unknown>, columns: NoroDataColumn[]): string {
  const parts: string[] = [];
  for (const column of columns) {
    const value = payload[column.key];
    if (value === undefined || value === null || value === "") continue;
    parts.push(`${column.label}: ${String(value)}`);
    if (parts.length === 3) break;
  }
  return parts.length > 0 ? parts.join(" | ") : "داده‌ای در پرونده ثبت نشده است.";
}

/**
 * Deterministic 3-line executive summary + a ready-to-send Persian
 * administrative referral note (`هامش ارجاع`). Charged at `1x` by the service.
 */
export function buildCaseSummary(input: CaseSummaryInput): CaseSummaryOutput {
  const { checked, warnings } = inspectPayload(input.payload, input.columns);

  const summary = [
    `پرونده «${input.instanceTitle}» برای ${input.entityLabel} در مرحله «${input.stageTitle}» قرار دارد.`,
    `خلاصه داده‌ها — ${describePayload(input.payload, input.columns)}`,
    warnings.length > 0
      ? `هشدارها (${warnings.length} مورد): ${warnings[0]}`
      : `کنترل خودکار روی ${checked.length} فیلد بدون مغایرت انجام شد؛ وضعیت مهلت: ${input.slaLabel}.`,
  ];

  const referralNote = [
    "با سلام و احترام،",
    `پرونده «${input.instanceTitle}» در مرحله «${input.stageTitle}» جهت بررسی و اتخاذ تصمیم ارسال می‌گردد.`,
    warnings.length > 0
      ? `لازم به ذکر است: ${warnings.join(" ")}`
      : "مستندات پرونده تکمیل و آماده بررسی است.",
    `وضعیت مهلت بررسی: ${input.slaLabel}.`,
    "پیشاپیش از همکاری شما سپاسگزارم.",
  ].join("\n");

  return { summary, referralNote };
}

// ---------------------------------------------------------------------------
// Helpers shared by the studio endpoints
// ---------------------------------------------------------------------------

/** Suggests a table's status column key from its parsed column list. */
export function suggestEntityStatusField(columns: NoroDataColumn[]): string | null {
  const candidate = columns.find((column) =>
    ["status", "state", "stage"].includes(column.key.toLowerCase()),
  );
  if (candidate) return candidate.key;
  const byLabel = columns.find((column) => /وضعیت|مرحله/.test(column.label));
  if (byLabel) return byLabel.key;
  return columns.find((column) => column.type === "select")?.key ?? null;
}

/** Keeps an incoming stage key ASCII-safe (`stage_1`, `financial_review`, …). */
export function safeStageKey(raw: unknown, fallbackIndex: number): string {
  return normalizeColumnKey(raw, fallbackIndex);
}

