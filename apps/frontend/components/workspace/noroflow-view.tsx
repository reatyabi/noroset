"use client";

import { useCallback, useEffect, useState } from "react";
import { GitBranch } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError } from "@/lib/auth-client";
import { listTasks, reviewTask, type NoroFlowTask } from "@/lib/noroflow-api";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "در انتظار",
  IN_PROGRESS: "در حال انجام",
  NEEDS_HUMAN_REVIEW: "نیاز به بررسی انسانی",
  APPROVED: "تأییدشده",
  REJECTED: "ردشده",
};

export function NoroFlowView() {
  // NOTE: deliberately not named `module` — the bare name shadows the CJS global.
  const currentModule = moduleBySlug("noroflow");

  const [tasks, setTasks] = useState<NoroFlowTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [corrected, setCorrected] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTasks(await listTasks());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت وظایف.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function review(task: NoroFlowTask, approved: boolean) {
    setReviewing(task.id);
    setError(null);
    try {
      const correctedRaw = corrected[task.id]?.trim();
      let correctedOutput: Record<string, unknown> | undefined;
      if (correctedRaw) {
        try {
          correctedOutput = JSON.parse(correctedRaw) as Record<string, unknown>;
        } catch {
          correctedOutput = { corrected: correctedRaw };
        }
      }
      await reviewTask(task.id, {
        approved,
        correctedOutput,
        extractedRule: rules[task.id]?.trim() || undefined,
      });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ثبت بررسی.");
    } finally {
      setReviewing(null);
    }
  }

  return (
    <MicaWindow module={currentModule}>
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>تلاش دوباره</Button>
          </div>
        )}

        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-black"><GitBranch className="size-4" /> کارتابل وظایف</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loading ? (
              <>
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
              </>
            ) : tasks.length === 0 ? (
              <p className="text-sm leading-7 text-muted-foreground">وظیفه‌ای در کارتابل نیست.</p>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  className={
                    task.status === "NEEDS_HUMAN_REVIEW"
                      ? "rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 dark:bg-amber-500/20"
                      : "rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90"
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">مرحله: {task.stageKey}</span>
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">{STATUS_LABEL[task.status] ?? task.status}</Badge>
                    </div>
                    {task.confidenceScore && (
                      <bdi dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">{task.confidenceScore}</bdi>
                    )}
                  </div>
                  {task.reasoningSummary && <p className="mt-1 text-xs leading-6 text-muted-foreground">{task.reasoningSummary}</p>}
                  {task.decisionPayload && (
                    <pre className="mt-2 truncate rounded bg-slate-100 px-2 py-1 text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">{JSON.stringify(task.decisionPayload)}</pre>
                  )}
                  {task.status === "NEEDS_HUMAN_REVIEW" && (
                    <div className="mt-3 flex flex-col gap-2">
                      <Textarea
                        placeholder="خروجی تصحیح‌شده (JSON اختیاری)"
                        value={corrected[task.id] ?? ""}
                        onChange={(e) => setCorrected((prev) => ({ ...prev, [task.id]: e.target.value }))}
                      />
                      <input
                        className="rounded-md border border-zinc-200 bg-transparent px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                        placeholder="قانون استخراج‌شده برای حافظه خودآموز (اختیاری)"
                        value={rules[task.id] ?? ""}
                        onChange={(e) => setRules((prev) => ({ ...prev, [task.id]: e.target.value }))}
                      />
                      <div className="flex gap-2">
                        <Button size="sm" loading={reviewing === task.id} onClick={() => void review(task, true)}>تأیید</Button>
                        <Button size="sm" variant="outline" loading={reviewing === task.id} onClick={() => void review(task, false)}>رد</Button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </MicaWindow>
  );
}
