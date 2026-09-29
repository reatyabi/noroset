"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BarChart3, CheckCircle2, Target } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError } from "@/lib/auth-client";
import {
  applyInsight,
  evaluateGoal,
  getReportOverview,
  type ReportOverview,
} from "@/lib/nororeport-api";

const STATUS_LABEL: Record<string, string> = {
  ON_TRACK: "در مسیر",
  AT_RISK: "در خطر",
  OFF_TRACK: "خارج از مسیر",
  ACHIEVED: "محقق شده",
};

const STATUS_BADGE: Record<string, string> = {
  ON_TRACK: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  AT_RISK: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  OFF_TRACK: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  ACHIEVED: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
};

export function NoroReportView() {
  // NOTE: deliberately not named `module` — the bare name shadows the CJS global.
  const currentModule = moduleBySlug("nororeport");

  const [data, setData] = useState<ReportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getReportOverview());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت گزارش.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function simulate(goalId: string) {
    const value = Number(draft[goalId]);
    if (Number.isNaN(value)) return;
    setBusy(goalId);
    setError(null);
    try {
      await evaluateGoal(goalId, { currentValue: value });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ارزیابی هدف.");
    } finally {
      setBusy(null);
    }
  }

  async function apply(id: string) {
    setBusy(id);
    setError(null);
    try {
      await applyInsight(id);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در اعمال اقدام.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <MicaWindow module={currentModule}>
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

        {loading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-40 w-full rounded-lg" />
            ))}
          </div>
        ) : (data?.goals.length ?? 0) === 0 ? (
          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardContent className="flex flex-col items-start gap-4 py-8">
              <p className="text-sm leading-7 text-muted-foreground">
                هنوز هدف استراتژیک تعریف نشده است.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CounterCard label="رکوردها" value={data?.counters.records ?? 0} />
              <CounterCard label="ثبت‌ها" value={data?.counters.submissions ?? 0} />
              <CounterCard label="وظایف در انتظار" value={data?.counters.pendingTasks ?? 0} />
              <CounterCard label="تحلیل‌های باز" value={data?.counters.openInsights ?? 0} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {data?.goals.map((g) => (
                <Card
                  key={g.id}
                  className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between gap-2 text-base font-black">
                      <span className="flex items-center gap-2">
                        <Target className="size-4" />
                        {g.title}
                      </span>
                      <Badge variant="secondary" className={STATUS_BADGE[g.status] ?? "text-muted-foreground"}>
                        {STATUS_LABEL[g.status] ?? g.status}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <p className="text-sm leading-7 text-muted-foreground">
                      پیشرفت:{" "}
                      <span className="font-semibold tabular-nums">{g.currentValue}</span> از{" "}
                      <span className="font-semibold tabular-nums">{g.targetValue}</span>{" "}
                      <span className="tabular-nums">{g.metricUnit}</span>
                    </p>
                    <div className="flex gap-2">
                      <Input
                        inputMode="numeric"
                        value={draft[g.id] ?? ""}
                        onChange={(e) => setDraft((p) => ({ ...p, [g.id]: e.target.value }))}
                        placeholder="مقدار جاری…"
                        className="tabular-nums"
                      />
                      <Button
                        variant="outline"
                        loading={busy === g.id}
                        onClick={() => void simulate(g.id)}
                      >
                        شبیه‌سازی انحراف
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {data?.insights.length ? (
              <div className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 text-base font-black">
                  <BarChart3 className="size-4" />
                  تحلیل ریشه‌ای (RCA)
                </h2>
                {data.insights.map((ins) => (
                  <Card
                    key={ins.id}
                    className="win11-nested border-zinc-200/60 bg-slate-50 text-zinc-700 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-300"
                  >
                    <CardContent className="flex flex-col gap-2 py-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-semibold">
                          <AlertTriangle className="size-4 text-amber-500" />
                          <bdi dir="ltr" className="font-mono text-xs">{ins.bottleneckModule}</bdi>
                        </span>
                        {ins.isApplied ? (
                          <Badge variant="secondary" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            اعمال شد
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            loading={busy === ins.id}
                            onClick={() => void apply(ins.id)}
                          >
                            <CheckCircle2 className="size-4" />
                            اعمال اقدام
                          </Button>
                        )}
                      </div>
                      <p className="text-sm leading-7">{ins.findingSummary}</p>
                      <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                        {ins.bottleneckEntityId}
                      </bdi>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </MicaWindow>
  );
}

function CounterCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardContent className="flex flex-col gap-1 py-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-2xl font-black tabular-nums">{value}</span>
      </CardContent>
    </Card>
  );
}
