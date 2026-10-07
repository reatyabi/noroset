/**
 * NoroReport — AI diagnostic heuristics (deterministic MVP stand-in for the LLM
 * gateway). Given live operational snapshots it detects the dominant bottleneck,
 * quantifies drift and produces a ready-to-persist `nororeport_rca_insights`
 * finding. Pure logic — no DB access, no new tables/columns.
 */
import {
  computeDrift,
  round2,
  type GoalDrift,
  type SlaSnapshot,
} from "./nororeport-analytics.engine";

export type BottleneckSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface TableVelocity {
  tableId: string;
  tableName: string;
  total: number;
  last7: number;
  prev7: number;
  staleDays: number;
}

export interface Diagnosis {
  metric: string;
  severity: BottleneckSeverity;
  bottleneckModule: "NORODATA" | "NOROFLOW" | "NOROFORM" | "NOROREPORT";
  bottleneckEntityId: string;
  bottleneckEntityLabel: string;
  findingSummary: string;
  driftPct: number;
  sla: SlaSnapshot;
  goalDrift: GoalDrift | null;
  recommendations: Array<{ key: string; title: string; detail: string }>;
  suggestedAction: Record<string, unknown>;
}

/** Pending + review backlog relative to completed work (percentage). */
export function backlogRatio(sla: SlaSnapshot): number {
  const done = sla.approved + sla.rejected;
  if (done === 0) return sla.pending + sla.review > 0 ? 100 : 0;
  return round2(((sla.pending + sla.review) / done) * 100);
}

/**
 * Diagnoses the dominant operational bottleneck from live snapshots.
 *
 * Priority: workflow SLA breach → execution backlog → data freshness →
 * data-ingestion velocity drop → strategic goal pace drift → all healthy.
 */
export function diagnose(input: {
  tables: TableVelocity[];
  sla: SlaSnapshot;
  goalDrift: GoalDrift | null;
  submissions: { last7: number; prev7: number } | null;
  focusTableId?: string | null;
  focusGoalId?: string | null;
}): Diagnosis {
  const { tables, sla, goalDrift } = input;
  const focusTable = input.focusTableId
    ? tables.find((t) => t.tableId === input.focusTableId) ?? null
    : null;

  const recommendations: Array<{ key: string; title: string; detail: string }> = [];
  let severity: BottleneckSeverity = "LOW";
  let module: Diagnosis["bottleneckModule"] = "NOROREPORT";
  let entityId = goalDrift?.goalId ?? focusTable?.tableId ?? "00000000-0000-0000-0000-000000000000";
  let entityLabel = goalDrift?.title ?? focusTable?.tableName ?? "کل سامانه";
  let metric = "strategic_pace";
  let findingSummary = "";
  let driftPct = goalDrift ? goalDrift.paceDriftPct : 0;

  const velocityDrop =
    input.submissions && input.submissions.prev7 > 0
      ? computeDrift(input.submissions.last7, input.submissions.prev7)
      : null;

  if (sla.total > 0 && sla.breachRate >= 25) {
    severity = sla.breachRate >= 50 ? "CRITICAL" : "HIGH";
    module = "NOROFLOW";
    metric = "sla_compliance";
    entityLabel = "پرونده‌های فرآیندی";
    driftPct = round2(100 - sla.complianceRate);
    findingSummary =
      `نرخ نقض SLA در پرونده‌های جاری ${sla.breachRate}٪ است و میانگین توقف هر وظیفه ` +
      `${sla.avgDwellHours} ساعت برآورد می‌شود؛ این گلوگاه مستقیماً بر تحقق اهداف استراتژیک اثر می‌گذارد.`;
    recommendations.push({
      key: "reassign_stage",
      title: "بازتوزیع کارتابل مرحله پرترافیک",
      detail: "وظایف در انتظار را به اعضای دارای ظرفیت آزاد یا ایجنت هوشمند واگذار کنید.",
    });
    recommendations.push({
      key: "tighten_sla",
      title: "بازبینی آستانه SLA",
      detail: "مدت مجاز مراحل دارای نقض مکرر را بازتعریف و هشدار خودکار را فعال کنید.",
    });
  } else if (sla.pending + sla.review > 0 && backlogRatio(sla) >= 100) {
    severity = sla.review > 0 ? "HIGH" : "MEDIUM";
    module = "NOROFLOW";
    metric = "task_backlog";
    entityLabel = "کارتابل یکپارچه";
    driftPct = backlogRatio(sla);
    findingSummary =
      `عقب‌ماندگی اجرایی شناسایی شد: ${sla.pending} وظیفه در جریان و ${sla.review} وظیفه در انتظار بازبینی انسانی، ` +
      `در مقابل ${sla.approved} وظیفه تکمیل‌شده (نسبت عقب‌ماندگی ${driftPct}٪).`;
    recommendations.push({
      key: "clear_review_queue",
      title: "پاک‌سازی صف بازبینی انسانی",
      detail: "موارد دارای اطمینان پایین را با اولویت بالا بررسی و تأیید کنید.",
    });
  } else if (focusTable && focusTable.staleDays >= 14) {
    severity = focusTable.staleDays >= 30 ? "HIGH" : "MEDIUM";
    module = "NORODATA";
    metric = "record_freshness";
    entityId = focusTable.tableId;
    entityLabel = focusTable.tableName;
    driftPct = focusTable.staleDays;
    findingSummary =
      `جدول «${focusTable.tableName}» حدود ${focusTable.staleDays} روز به‌روزرسانی نشده است و در این بازه ` +
      `${focusTable.last7} رکورد جدید ثبت شده؛ ریسک کهنگی داده در گزارش‌های تصمیم‌گیری وجود دارد.`;
    recommendations.push({
      key: "resync_ingestion",
      title: "بازگردانی جریان ورود داده",
      detail: "فرم ورودی متصل به این جدول را بررسی و فرآیند ثبت را مجدداً فعال کنید.",
    });
  } else if (velocityDrop && velocityDrop.driftPct <= -25) {
    severity = velocityDrop.driftPct <= -50 ? "HIGH" : "MEDIUM";
    module = "NOROFORM";
    metric = "submission_velocity";
    entityLabel = "فرم‌های سازمانی";
    driftPct = velocityDrop.driftPct;
    findingSummary =
      `سرعت ثبت داده در هفته اخیر ${Math.abs(velocityDrop.driftPct)}٪ کاهش یافته است ` +
      `(${input.submissions?.last7 ?? 0} ثبت در مقابل ${input.submissions?.prev7 ?? 0} ثبت هفته قبل).`;
    recommendations.push({
      key: "revive_form_capture",
      title: "بازفعال‌سازی کانال ثبت داده",
      detail: "دسترسی فرم‌های عمومی و کانال‌های صوتی/تصویری را بازبینی و اطلاع‌رسانی کنید.",
    });
  }

  if (recommendations.length === 0) {
    severity = goalDrift && goalDrift.paceDriftPct <= -15 ? "MEDIUM" : "LOW";
    if (goalDrift) {
      entityId = goalDrift.goalId;
      entityLabel = goalDrift.title;
      driftPct = goalDrift.paceDriftPct;
      findingSummary =
        `هدف «${goalDrift.title}» با پیشرفت ${goalDrift.progressPct}٪ در مقابل انتظار مسیر زمانی ` +
        `${goalDrift.expectedPct}٪ قرار دارد (انحراف ${goalDrift.paceDriftPct}٪ با ${goalDrift.daysRemaining} روز باقی‌مانده).`;
    } else {
      driftPct = 0;
      findingSummary =
        "شاخص‌های عملیاتی در محدوده مطلوب قرار دارند؛ گلوگاه بحرانی شناسایی نشد و روند جاری قابل تداوم است.";
    }
    recommendations.push({
      key: "monitor_trend",
      title: "پایش مستمر روند",
      detail: "داشبورد شاخص‌های کلان را با بازه هفتگی مرور کنید تا انحراف زودهنگام شناسایی شود.",
    });
  }

  if (input.focusGoalId && goalDrift) entityId = input.focusGoalId;

  return {
    metric,
    severity,
    bottleneckModule: module,
    bottleneckEntityId: entityId,
    bottleneckEntityLabel: entityLabel,
    findingSummary,
    driftPct,
    sla,
    goalDrift,
    recommendations,
    suggestedAction: {
      action: recommendations[0]?.key ?? "monitor_trend",
      module,
      entityId,
      goalId: goalDrift?.goalId ?? null,
      metric,
      severity,
      driftPct,
    },
  };
}
