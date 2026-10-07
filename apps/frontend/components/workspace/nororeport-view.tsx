"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Brain, LayoutDashboard } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { AiDiagnosticsTab } from "@/components/nororeport/ai-diagnostics-tab";
import { ReportBuilderTab } from "@/components/nororeport/report-builder-tab";
import { ReportOverviewTab } from "@/components/nororeport/report-overview-tab";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  applyInsight,
  evaluateGoal,
  getReportOverview,
  listReports,
  type ReportDefinition,
  type ReportOverview,
  type ReportTableOption,
  type TableVelocity,
} from "@/lib/nororeport-api";

type StudioTab = "overview" | "builder" | "diagnostics";

const TABS: Array<{ key: StudioTab; label: string; icon: typeof LayoutDashboard }> = [
  { key: "overview", label: "داشبورد کلان و اهداف استراتژیک", icon: LayoutDashboard },
  { key: "builder", label: "گزارش‌ساز پویا و نمودارها", icon: BarChart3 },
  { key: "diagnostics", label: "تحلیلگر هوشمند و RCA", icon: Brain },
];

/**
 * NoroReport Analytics Studio (Vertical Slice 7).
 *
 * Tab state is URL-synchronized (`?tab=overview|builder|diagnostics`) with ASCII
 * values in the URL and Persian `tabular-nums` in the UI (DS §4 / DS-04).
 */
export function NoroReportView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<ReportOverview | null>(null);
  const [builderTables, setBuilderTables] = useState<ReportTableOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const [busyInsightId, setBusyInsightId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReportDefinition | null>(null);

  const tab = (searchParams.get("tab") as StudioTab | null) ?? "overview";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, reports] = await Promise.all([getReportOverview(), listReports()]);
      setData(overview);
      setBuilderTables(reports.tables);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت داده‌های تحلیلی.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  function setTab(next: StudioTab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`/report?${params.toString()}`, { scroll: false });
  }

  async function simulate(goalId: string, currentValue: number) {
    setBusyGoalId(goalId);
    setError(null);
    try {
      await evaluateGoal(goalId, { currentValue });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ارزیابی هدف.");
    } finally {
      setBusyGoalId(null);
    }
  }

  async function apply(id: string) {
    setBusyInsightId(id);
    setError(null);
    try {
      const result = await applyInsight(id);
      await load();
      if (result.action?.deepLink) router.push(result.action.deepLink);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در اعمال اقدام.");
    } finally {
      setBusyInsightId(null);
    }
  }

  // Velocity data for the diagnostics tab's focus selector, derived from the
  // clearance-filtered builder table options (no cascading state effect).
  const tables: TableVelocity[] = useMemo(
    () =>
      builderTables.map((table) => ({
        tableId: table.id,
        tableName: table.name,
        total: 0,
        last7: 0,
        prev7: 0,
        staleDays: 0,
        sensitivityLevel: table.sensitivityLevel,
      })),
    [builderTables],
  );

  const goalCount = data?.goals.length ?? 0;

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

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="بخش‌های نوروریپورت">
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
            <span>{persianNumber(goalCount)} هدف استراتژیک</span>
            <span>|</span>
            <span>{persianNumber(data?.reports.length ?? 0)} گزارش پویا</span>
            <span>|</span>
            <span>انطباق SLA: {data?.metrics.slaComplianceRate ?? 0}٪</span>
            {data?.clearance && (
              <>
                <span>|</span>
                <Badge variant="secondary" className="tabular-nums">
                  سطح دسترسی: {data.clearance}
                </Badge>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : tab === "overview" ? (
          <ReportOverviewTab
            data={data}
            loading={loading}
            busyGoalId={busyGoalId}
            onSimulate={(goalId, value) => void simulate(goalId, value)}
            onGoToBuilder={() => setTab("builder")}
          />
        ) : tab === "builder" ? (
          <ReportBuilderTab draft={draft} onSaved={() => void load()} />
        ) : (
          <AiDiagnosticsTab
            tables={tables}
            goals={data?.goals ?? []}
            insights={data?.insights ?? []}
            busyInsightId={busyInsightId}
            onApplyInsight={(id) => void apply(id)}
            onDraftReady={(report) => {
              setDraft(report);
              setTab("builder");
            }}
            onChanged={() => void load()}
          />
        )}
      </div>
    </MicaWindow>
  );
}
