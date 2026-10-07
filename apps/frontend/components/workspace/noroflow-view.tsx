"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GitBranch, ListChecks, Radar, Workflow } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { FlowInboxTab, type TaskReviewExtras } from "@/components/noroflow/flow-inbox-tab";
import { FlowRadarTab } from "@/components/noroflow/flow-radar-tab";
import { FlowStudioTab } from "@/components/noroflow/flow-studio-tab";
import { ApiError, readAuthSession } from "@/lib/auth-client";
import { useRealtimeSubscription } from "@/components/workspace/realtime-provider";
import { persianNumber } from "@/lib/noroform-format";
import {
  aiSummarizeTask,
  listDefinitions,
  listInstances,
  listTasks,
  reviewTask,
  type FlowDefinition,
  type FlowInstance,
  type NoroFlowTask,
  type ReviewDecision,
} from "@/lib/noroflow-api";

type StudioTab = "inbox" | "studio" | "radar";

const TABS: Array<{ key: StudioTab; label: string; icon: typeof GitBranch }> = [
  { key: "inbox", label: "کارتابل هوشمند و میز بازبینی", icon: ListChecks },
  { key: "studio", label: "استودیوی طراحی فرآیند", icon: Workflow },
  { key: "radar", label: "پرونده‌ها و رادار SLA", icon: Radar },
];

/**
 * NoroFlow Studio (Vertical Slice 6C) — entity-driven, multi-stage workflow
 * engine bound to `NoroData` tables and their status columns.
 *
 * Tab state is URL-synchronized (`?tab=inbox|studio|radar`) with ASCII values
 * in the URL and Persian `tabular-nums` in the UI (DS rule §4 / DS-04).
 */
export function NoroFlowView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tasks, setTasks] = useState<NoroFlowTask[]>([]);
  const [definitions, setDefinitions] = useState<FlowDefinition[]>([]);
  const [instances, setInstances] = useState<FlowInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  // Read the cached (non-authoritative) session once, during first render —
  // the httpOnly cookie remains the single source of truth for the API.
  const [membershipId] = useState<string | null>(
    () => (typeof window === "undefined" ? null : readAuthSession()?.membershipId ?? null),
  );

  const tab = (searchParams.get("tab") as StudioTab | null) ?? "inbox";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskRows, definitionRows, instanceRows] = await Promise.all([
        listTasks(),
        listDefinitions(),
        listInstances(),
      ]);
      setTasks(taskRows);
      setDefinitions(definitionRows);
      setInstances(instanceRows);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت داده‌های گردش‌کار.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // Live SSE invalidations: repaint the cartable instantly when a workflow
  // stage advances (a background AI agent or webhook completing a task).
  useRealtimeSubscription("NOROFLOW", () => {
    void load();
  });

  function setTab(next: StudioTab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`/flow?${params.toString()}`);
  }

  async function handleReview(
    task: NoroFlowTask,
    decision: ReviewDecision,
    extras: TaskReviewExtras,
  ) {
    setBusyTaskId(`rev:${task.id}`);
    setError(null);
    setNotice(null);
    try {
      const correctedRaw = extras.correctedOutput?.trim();
      let correctedOutput: Record<string, unknown> | undefined;
      if (correctedRaw) {
        try {
          correctedOutput = JSON.parse(correctedRaw) as Record<string, unknown>;
        } catch {
          correctedOutput = { corrected: correctedRaw };
        }
      }

      const result = await reviewTask(task.id, {
        decision,
        correctedOutput,
        extractedRule: extras.extractedRule?.trim() || undefined,
        note: extras.note?.trim() || undefined,
      });

      setNotice(
        result.status === "COMPLETED"
          ? "پرونده تکمیل شد و وضعیت رکورد به‌روزرسانی گردید."
          : result.status === "REJECTED"
            ? "پرونده رد شد و وضعیت رکورد به «رد‌شده» تغییر کرد."
            : `مرحله بعدی: ${result.nextStageTitle ?? "—"}${
                result.targetStatusValue ? ` — وضعیت جدید رکورد: ${result.targetStatusValue}` : ""
              }${result.stageAgentRan ? " (ایجنت مرحله اجرا شد)" : ""}`,
      );
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ثبت بررسی.");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleSummarize(task: NoroFlowTask) {
    setBusyTaskId(`sum:${task.id}`);
    setError(null);
    setNotice(null);
    try {
      const result = await aiSummarizeTask(task.id);
      setNotice(`خلاصه پرونده آماده شد (${persianNumber(result.charged)} اعتبار ۱x مصرف شد).`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در خلاصه‌سازی پرونده.");
    } finally {
      setBusyTaskId(null);
    }
  }

  const openTasks = tasks.filter(
    (task) => task.status !== "APPROVED" && task.status !== "REJECTED",
  ).length;
  const runningInstances = instances.filter((instance) => instance.status === "RUNNING").length;

  return (
    <MicaWindow>
      <div className="flex flex-col gap-4">
        {error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
              تلاش دوباره
            </Button>
          </div>
        )}

        {notice && (
          <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="بخش‌های نوروفلو">
            {TABS.map(({ key, label, icon: Icon }) => (
              <Button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                variant={tab === key ? "default" : "outline"}
                size="sm"
                className={
                  tab === key
                    ? "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                    : undefined
                }
                onClick={() => setTab(key)}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-muted-foreground">
            <span>{persianNumber(openTasks)} وظیفه باز</span>
            <span>|</span>
            <span>{persianNumber(runningInstances)} پرونده در جریان</span>
            <span>|</span>
            <span>{persianNumber(definitions.length)} فرآیند</span>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : tab === "inbox" ? (
          <FlowInboxTab
            tasks={tasks}
            currentMembershipId={membershipId}
            busyTaskId={busyTaskId}
            onReview={(task, decision, extras) => void handleReview(task, decision, extras)}
            onSummarize={(task) => void handleSummarize(task)}
            onRefresh={() => void load()}
          />
        ) : tab === "studio" ? (
          <FlowStudioTab
            definitions={definitions}
            loading={loading}
            onCreated={() => void load()}
          />
        ) : (
          <FlowRadarTab
            instances={instances}
            loading={loading}
            onRefresh={() => void load()}
          />
        )}
      </div>
    </MicaWindow>
  );
}
