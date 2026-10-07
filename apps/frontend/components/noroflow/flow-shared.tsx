"use client";

import { ArrowLeft, Check, Clock, GitBranch, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { persianNumber } from "@/lib/noroform-format";
import {
  ASSIGNEE_TYPE_LABELS,
  SLA_BADGE_CLASS,
  SLA_STATUS_LABELS,
  type SlaStatus,
  type StageProgressItem,
} from "@/lib/noroflow-api";

/**
 * Visual stage stepper for a `NoroFlow` instance (DS §6 Workflow & Inbox).
 * Renders ordered stages with RTL-safe logical properties; directional arrows
 * carry `rtl:-scale-x-100`.
 */
export function InstanceStageStepper({
  stages,
  compact = false,
}: {
  stages: StageProgressItem[];
  compact?: boolean;
}) {
  if (stages.length === 0) {
    return <p className="text-xs text-muted-foreground">مرحله‌ای برای این فرآیند ثبت نشده است.</p>;
  }

  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="مراحل فرآیند">
      {stages.map((stage, index) => (
        <li key={stage.key} className="flex items-center gap-1.5">
          {index > 0 && (
            <ArrowLeft
              className="size-3 shrink-0 text-muted-foreground rtl:-scale-x-100"
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              "flex items-center gap-1 rounded-full border px-2 py-0.5 tabular-nums",
              compact ? "text-[10px]" : "text-[11px]",
              stage.isCurrent
                ? "border-[#0b57d0]/50 bg-[#0b57d0]/10 font-bold text-[#0b57d0] dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-300"
                : stage.isComplete
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-zinc-200/70 bg-slate-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/90 dark:text-zinc-400",
            )}
            aria-current={stage.isCurrent ? "step" : undefined}
          >
            {stage.isComplete ? (
              <Check className="size-3" aria-hidden="true" />
            ) : (
              <span className="tabular-nums">{persianNumber(stage.order + 1)}</span>
            )}
            <span>{stage.title}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Live SLA countdown badge (`tabular-nums`, DS §3.1 alert palette). */
export function SlaBadge({
  status,
  remainingHours,
  compact = false,
}: {
  status: SlaStatus;
  remainingHours: number | null;
  compact?: boolean;
}) {
  const hourLabel =
    remainingHours === null
      ? "—"
      : remainingHours >= 0
        ? `${persianNumber(Math.ceil(remainingHours))} ساعت`
        : `${persianNumber(Math.ceil(Math.abs(remainingHours)))} ساعت تأخیر`;

  return (
    <Badge
      className={cn(SLA_BADGE_CLASS[status], compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs")}
      title={SLA_STATUS_LABELS[status]}
    >
      <Clock className="size-3" aria-hidden="true" />
      <span className="tabular-nums">{hourLabel}</span>
    </Badge>
  );
}

/** `ai-pill-badge` marker for AI-owned stages (DS §3.1 AI identity). */
export function AiStageBadge({ compact = false }: { compact?: boolean }) {
  return (
    <Badge className={cn("ai-pill-badge gap-1 border", compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs")}>
      <Sparkles className="size-3" aria-hidden="true" />
      ایجنت هوش مصنوعی
    </Badge>
  );
}

/** Small `ایجادشده توسط` origin badge for a definition row. */
export function DefinitionSourceBadge({ source }: { source: string }) {
  const label =
    source === "TEMPLATE"
      ? "از الگو"
      : source === "AI"
        ? "طراحی هوشمند"
        : source === "MARKETPLACE"
          ? "مارکت‌پلیس"
          : "طراحی دستی";

  return (
    <Badge variant="secondary" className="gap-1 px-1.5 py-0.5 text-[11px]">
      <GitBranch className="size-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}

/** Assignee label used in the studio stage rows. */
export function assigneeLabel(
  assigneeType: string,
  assigneeRole?: string | null,
): string {
  const base = ASSIGNEE_TYPE_LABELS[assigneeType as keyof typeof ASSIGNEE_TYPE_LABELS] ?? assigneeType;
  return assigneeRole ? `${base} — ${assigneeRole}` : base;
}
