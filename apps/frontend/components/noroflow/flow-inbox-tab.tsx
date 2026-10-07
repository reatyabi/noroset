"use client";

import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { persianNumber } from "@/lib/noroform-format";
import type { NoroFlowTask, ReviewDecision } from "@/lib/noroflow-api";
import { TaskRow } from "./flow-inbox-row";
import { RecordPreviewDrawer } from "./record-preview-drawer";

export type TaskReviewExtras = {
  correctedOutput?: string;
  extractedRule?: string;
  note?: string;
};

export type QuickFilter = "ALL" | "REVIEW" | "AT_RISK" | "MINE";

const FILTERS: Array<{ key: QuickFilter; label: string }> = [
  { key: "ALL", label: "همه وظایف" },
  { key: "REVIEW", label: "نیازمند بررسی" },
  { key: "AT_RISK", label: "در خطر مهلت" },
  { key: "MINE", label: "سپرده‌شده به من" },
];

/** Tab 1 — کارتابل هوشمند و میز بازبینی (Inbox & Review). */
export function FlowInboxTab({
  tasks,
  currentMembershipId,
  busyTaskId,
  onReview,
  onSummarize,
  onRefresh,
}: {
  tasks: NoroFlowTask[];
  currentMembershipId: string | null;
  busyTaskId: string | null;
  onReview: (task: NoroFlowTask, decision: ReviewDecision, extras: TaskReviewExtras) => void;
  onSummarize: (task: NoroFlowTask) => void;
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<QuickFilter>("ALL");
  const [selected, setSelected] = useState<NoroFlowTask | null>(null);
  const [corrected, setCorrected] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const filtered = useMemo(
    () =>
      tasks.filter((task) => {
        if (filter === "REVIEW") return task.status === "NEEDS_HUMAN_REVIEW";
        if (filter === "AT_RISK") return task.slaStatus !== "ON_TRACK";
        if (filter === "MINE") {
          return currentMembershipId ? task.assigneeMembershipId === currentMembershipId : true;
        }
        return true;
      }),
    [tasks, filter, currentMembershipId],
  );

  const openCount = tasks.filter(
    (task) => task.status !== "APPROVED" && task.status !== "REJECTED",
  ).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="فیلتر سریع کارتابل">
          {FILTERS.map(({ key, label }) => (
            <Button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              className={
                filter === key
                  ? "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                  : undefined
              }
              onClick={() => setFilter(key)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-muted-foreground">
            {persianNumber(openCount)} وظیفه باز از {persianNumber(tasks.length)}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={onRefresh}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm leading-7 text-muted-foreground">
          وظیفه‌ای با این فیلتر در کارتابل نیست.
        </p>
      ) : (
        filtered.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            busy={busyTaskId === `rev:${task.id}`}
            summarizing={busyTaskId === `sum:${task.id}`}
            corrected={corrected[task.id] ?? ""}
            rule={rules[task.id] ?? ""}
            note={notes[task.id] ?? ""}
            onCorrected={(v) => setCorrected((prev) => ({ ...prev, [task.id]: v }))}
            onRule={(v) => setRules((prev) => ({ ...prev, [task.id]: v }))}
            onNote={(v) => setNotes((prev) => ({ ...prev, [task.id]: v }))}
            onOpenRecord={() => setSelected(task)}
            onReview={(decision) =>
              onReview(task, decision, {
                correctedOutput: corrected[task.id],
                extractedRule: rules[task.id],
                note: notes[task.id],
              })
            }
            onSummarize={() => onSummarize(task)}
          />
        ))
      )}

      <RecordPreviewDrawer task={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
