"use client";

import { Check, FileSearch, Sparkles, Undo2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AiStageBadge, InstanceStageStepper, SlaBadge } from "@/components/noroflow/flow-shared";
import type { NoroFlowTask, ReviewDecision } from "@/lib/noroflow-api";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار",
  IN_PROGRESS: "در حال انجام",
  NEEDS_HUMAN_REVIEW: "نیاز به بررسی انسانی",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
};

/**
 * One cartable row: SLA countdown badge, stage stepper, the Stage Agent's
 * `aiSuggestedOutput` review panel and the linked-record preview action.
 */
export function TaskRow({
  task,
  busy,
  summarizing,
  corrected,
  rule,
  note,
  onCorrected,
  onRule,
  onNote,
  onOpenRecord,
  onSummarize,
  onReview,
}: {
  task: NoroFlowTask;
  busy: boolean;
  summarizing: boolean;
  corrected: string;
  rule: string;
  note: string;
  onCorrected: (value: string) => void;
  onRule: (value: string) => void;
  onNote: (value: string) => void;
  onOpenRecord: () => void;
  onSummarize: () => void;
  onReview: (decision: ReviewDecision) => void;
}) {
  const awaitingReview = task.status === "NEEDS_HUMAN_REVIEW";
  return (
    <div
      className={
        awaitingReview
          ? "rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 dark:bg-amber-500/20"
          : "rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            {task.definitionTitle ?? "فرآیند"} — {task.stageTitle}
          </span>
          <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
            {STATUS_LABEL[task.status] ?? task.status}
          </Badge>
          {task.assigneeType === "AI_AGENT" && <AiStageBadge compact />}
        </div>
        <div className="flex items-center gap-2">
          <SlaBadge status={task.slaStatus} remainingHours={task.remainingHours} compact />
          {task.confidenceScore && (
            <bdi dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {task.confidenceScore}
            </bdi>
          )}
        </div>
      </div>

      <div className="mt-2">
        <InstanceStageStepper stages={task.stageProgress} compact />
      </div>

      {task.stageTargetStatus && (
        <p className="mt-2 text-xs text-muted-foreground">
          وضعیت هدف این مرحله روی رکورد: <strong>{task.stageTargetStatus}</strong>
        </p>
      )}

      {task.reasoningSummary && (
        <p className="mt-2 text-xs leading-6 text-muted-foreground">{task.reasoningSummary}</p>
      )}

      {task.aiSuggestedOutput && (
        <div className="mt-2 rounded-md border border-violet-200/80 bg-gradient-to-br from-blue-50 via-violet-50 to-pink-50 p-3 dark:border-violet-500/30 dark:from-blue-950/35 dark:via-violet-950/35 dark:to-pink-950/25">
          <p className="text-[11px] font-bold text-violet-950 dark:text-violet-200">
            پیشنهاد ایجنت مرحله
          </p>
          <p className="mt-1 text-xs leading-6 text-violet-950 dark:text-violet-100">
            {task.aiSuggestedOutput.summary}
          </p>
          <ul className="mt-1 flex flex-col gap-1 text-[11px] leading-5 text-violet-900 dark:text-violet-200">
            {task.aiSuggestedOutput.checklist.map((item, index) => (
              <li key={index}>• {item}</li>
            ))}
          </ul>
        </div>
      )}

      {task.aiSummary && (
        <div className="mt-2 rounded-md border border-zinc-200/70 bg-white/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
          <p className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
            خلاصه اجرایی (۱x)
          </p>
          <ol className="mt-1 flex flex-col gap-1 text-xs leading-6 text-zinc-700 dark:text-zinc-300">
            {task.aiSummary.summary.map((line, index) => (
              <li key={index} className="tabular-nums">
                {index + 1}. {line}
              </li>
            ))}
          </ol>
          <p className="mt-2 whitespace-pre-line rounded bg-slate-100 p-2 text-[11px] leading-6 text-zinc-700 dark:bg-zinc-950/80 dark:text-zinc-300">
            {task.aiSummary.referralNote}
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!task.recordId} onClick={onOpenRecord}>
          <FileSearch className="size-3.5" aria-hidden="true" />
          پیش‌نمایش رکورد نورودیتا
        </Button>
        <Button type="button" size="sm" variant="outline" loading={summarizing} onClick={onSummarize}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          خلاصه‌سازی و پیشنهاد هامش (1x)
        </Button>
      </div>

      {awaitingReview && (
        <div className="mt-3 flex flex-col gap-2">
          <Textarea
            placeholder="خروجی تصحیح‌شده (JSON اختیاری)"
            value={corrected}
            onChange={(e) => onCorrected(e.target.value)}
          />
          <input
            className="h-8 rounded-md border border-zinc-200 bg-transparent px-2.5 text-xs text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
            placeholder="قانون استخراج‌شده برای حافظه خودآموز (اختیاری)"
            value={rule}
            onChange={(e) => onRule(e.target.value)}
          />
          <input
            className="h-8 rounded-md border border-zinc-200 bg-transparent px-2.5 text-xs text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
            placeholder="یادداشت بازبین (اختیاری)"
            value={note}
            onChange={(e) => onNote(e.target.value)}
          />
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          loading={busy}
          onClick={() => onReview("APPROVE")}
        >
          <Check className="size-3.5" aria-hidden="true" />
          تایید و مرحله بعد
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          disabled={!task.aiSuggestedOutput}
          title={task.aiSuggestedOutput ? undefined : "برای این مرحله پیشنهاد ایجنتی ثبت نشده است."}
          onClick={() => onReview("APPROVE")}
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          اصلاح نظر ایجنت
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          onClick={() => onReview("SEND_BACK")}
        >
          <Undo2 className="size-3.5" aria-hidden="true" />
          بازگشت
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="text-rose-700 dark:text-rose-300"
          loading={busy}
          onClick={() => onReview("REJECT")}
        >
          <X className="size-3.5" aria-hidden="true" />
          رد
        </Button>
      </div>
    </div>
  );
}
