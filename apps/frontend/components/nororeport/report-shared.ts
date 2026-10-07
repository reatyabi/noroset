/**
 * Shared NoroReport presentation helpers (Vertical Slice 7).
 *
 * RTL, density and status colors live here so the three analytics tabs stay
 * consistent (DS §3.1 workspace surface, §5 dual density).
 */

export const STATUS_LABEL: Record<string, string> = {
  ON_TRACK: "در مسیر",
  AT_RISK: "در خطر",
  OFF_TRACK: "خارج از مسیر",
  ACHIEVED: "محقق شده",
};

export const STATUS_BADGE: Record<string, string> = {
  ON_TRACK: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  AT_RISK: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  OFF_TRACK: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  ACHIEVED: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
};

export const SEVERITY_LABEL: Record<string, string> = {
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "بالا",
  CRITICAL: "بحرانی",
};

export const SEVERITY_BADGE: Record<string, string> = {
  LOW: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  MEDIUM: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  HIGH: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  CRITICAL: "bg-rose-600/20 text-rose-800 dark:text-rose-200",
};

export const BOTTLENECK_LABEL: Record<string, string> = {
  NORODATA: "داده و رکوردها",
  NOROFLOW: "فرآیند و کارتابل",
  NOROFORM: "ثبت و دریافت داده",
  NOROREPORT: "شاخص‌های راهبردی",
};

/** Module deep-link base path for one-click corrective actions. */
export const MODULE_HREF: Record<string, string> = {
  NORODATA: "/data",
  NOROFLOW: "/flow",
  NOROFORM: "/form",
  NOROREPORT: "/report",
};

export const TASK_STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار",
  IN_PROGRESS: "در جریان",
  NEEDS_HUMAN_REVIEW: "نیازمند بازبینی انسانی",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
  RUNNING: "در جریان",
  COMPLETED: "تکمیل‌شده",
  SLA_BREACHED: "نقض SLA",
};

/** `+۱۲٪` / `-۸٪` growth chip styling for KPI trend badges. */
export function trendClass(driftPct: number): string {
  if (driftPct > 0) return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
  if (driftPct < 0) return "bg-rose-500/15 text-rose-700 dark:text-rose-300";
  return "bg-slate-500/15 text-slate-700 dark:text-slate-300";
}

/** Signed Persian-free percentage for `tabular-nums` rendering. */
export function formatSignedPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

/** Trims a UUID for compact `<bdi>` display inside tables and badges. */
export function shortId(value: string | null | undefined): string {
  if (!value) return "—";
  return value.slice(0, 8);
}
