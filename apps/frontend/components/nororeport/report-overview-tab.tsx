"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Target, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { persianNumber } from "@/lib/noroform-format";
import type {
  GoalDrift,
  ReportOverview,
  ReportOverviewMetrics,
  StrategicGoal,
} from "@/lib/nororeport-api";

import { STATUS_BADGE, STATUS_LABEL, formatSignedPct, trendClass } from "./report-shared";

/**
 * Tab 1 — داشبورد کلان و اهداف استراتژیک.
 *
 * Cross-spoke KPIs (submission velocity, active records, SLA compliance, goal
 * drift) plus the strategic drift simulator. All figures use `tabular-nums`;
 * technical IDs are wrapped in `<bdi dir="ltr">` (DS-01 §5).
 */
export function ReportOverviewTab({
  data,
  loading,
  busyGoalId,
  onSimulate,
  onGoToBuilder,
}: {
  data: ReportOverview | null;
  loading: boolean;
  busyGoalId: string | null;
  onSimulate: (goalId: string, currentValue: number) => void;
  onGoToBuilder: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});

  if (loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-32 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  const metrics = data?.metrics;
  const goalDrift = data?.goalDrift ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="سرعت ثبت داده (۷ روز)"
          value={metrics?.submissionVelocity.last7 ?? 0}
          driftPct={metrics?.submissionVelocity.driftPct ?? 0}
          hint={`میانگین ۳۰ روز: ${(metrics?.submissionVelocity.last30 ?? 0).toLocaleString("en-US")}`}
        />
        <KpiCard
          label="رکوردهای فعال"
          value={metrics?.activeRecords ?? data?.counters.records ?? 0}
          driftPct={0}
          hint={`تحلیل‌های باز: ${persianNumber(data?.counters.openInsights ?? 0)}`}
        />
        <KpiCard
          label="انطباق SLA"
          value={metrics?.slaComplianceRate ?? 0}
          suffix="٪"
          driftPct={-(metrics?.slaBreachRate ?? 0)}
          hint={`نقض SLA: ${(metrics?.slaBreachRate ?? 0).toLocaleString("en-US")}٪`}
        />
        <KpiCard
          label="وظایف در انتظار"
          value={metrics?.taskBreakdown.pending ?? data?.counters.pendingTasks ?? 0}
          driftPct={0}
          hint={`بازبینی انسانی: ${persianNumber(metrics?.taskBreakdown.review ?? 0)}`}
        />
      </div>

      <TaskBreakdown metrics={metrics} />

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-base font-black">
          <Target className="size-4" aria-hidden="true" />
          اهداف استراتژیک و شبیه‌ساز انحراف
        </h2>
        <Badge variant="secondary" className="ms-auto tabular-nums">
          {persianNumber(data?.goals.length ?? 0)} هدف
        </Badge>
        <Button variant="outline" size="sm" onClick={onGoToBuilder}>
          رفتن به گزارش‌ساز پویا
        </Button>
      </div>

      {(data?.goals.length ?? 0) === 0 ? (
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardContent className="flex flex-col items-start gap-4 py-8">
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز هدف استراتژیک تعریف نشده است. برای پایش انحراف و تحلیل ریشه‌ای، ابتدا یک هدف با
              شاخص قابل اندازه‌گیری بسازید.
            </p>
            <Badge className="ai-pill-badge border bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 px-2.5 py-1 text-xs text-violet-950 dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200">
              ✦ استخدام ایجنت استراتژیک از مارکت‌پلیس
            </Badge>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {data?.goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              drift={goalDrift.find((item) => item.goalId === goal.id) ?? null}
              draftValue={draft[goal.id] ?? ""}
              busy={busyGoalId === goal.id}
              onDraftChange={(value) => setDraft((prev) => ({ ...prev, [goal.id]: value }))}
              onSimulate={() => {
                const value = Number(draft[goal.id]);
                if (!Number.isNaN(value) && draft[goal.id] !== undefined && draft[goal.id] !== "") {
                  onSimulate(goal.id, value);
                }
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  hint,
  driftPct,
  suffix,
}: {
  label: string;
  value: number;
  hint: string;
  driftPct: number;
  suffix?: string;
}) {
  const TrendIcon = driftPct > 0 ? ArrowUpRight : driftPct < 0 ? ArrowDownRight : Minus;
  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardContent className="flex flex-col gap-1 py-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="flex items-center gap-2">
          <span className="text-2xl font-black tabular-nums">
            {value.toLocaleString("en-US")}
            {suffix ?? ""}
          </span>
          <Badge className={`${trendClass(driftPct)} tabular-nums`}>
            <TrendIcon className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
            {formatSignedPct(driftPct)}
          </Badge>
        </span>
        <span className="text-[11px] text-muted-foreground">{hint}</span>
      </CardContent>
    </Card>
  );
}

function TaskBreakdown({ metrics }: { metrics: ReportOverviewMetrics | undefined }) {
  const rows = [
    { label: "در انتظار", value: metrics?.taskBreakdown.pending ?? 0 },
    { label: "در جریان", value: metrics?.taskBreakdown.approved ?? 0 },
    { label: "بازبینی انسانی", value: metrics?.taskBreakdown.review ?? 0 },
    { label: "ردشده", value: metrics?.taskBreakdown.rejected ?? 0 },
  ];
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <Card className="win11-nested border-zinc-200/60 bg-slate-50 text-zinc-700 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-300">
      <CardContent className="flex flex-col gap-3 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <TrendingUp className="size-4" aria-hidden="true" />
            توزیع وظایف کارتابل
          </span>
          <span className="ms-auto text-xs tabular-nums text-muted-foreground">
            میانگین توقف: {metrics?.taskBreakdown.avgDwellHours ?? 0} ساعت
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {rows.map((row) => (
            <Badge key={row.label} variant="secondary" className="tabular-nums">
              {row.label}: {row.value.toLocaleString("en-US")}
            </Badge>
          ))}
          <Badge variant="secondary" className="tabular-nums">
            مجموع: {total.toLocaleString("en-US")}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

function GoalCard({
  goal,
  drift,
  draftValue,
  busy,
  onDraftChange,
  onSimulate,
}: {
  goal: StrategicGoal;
  drift: GoalDrift | null;
  draftValue: string;
  busy: boolean;
  onDraftChange: (value: string) => void;
  onSimulate: () => void;
}) {
  const progressPct = drift?.progressPct ?? 0;
  const expectedPct = drift?.expectedPct ?? 0;

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
          <span className="flex items-center gap-2">
            <Target className="size-4" aria-hidden="true" />
            {goal.title}
          </span>
          <Badge variant="secondary" className={STATUS_BADGE[goal.status] ?? "text-muted-foreground"}>
            {STATUS_LABEL[goal.status] ?? goal.status}
          </Badge>
          {drift && (
            <Badge className={`ms-auto ${trendClass(drift.paceDriftPct)} tabular-nums`}>
              {formatSignedPct(drift.paceDriftPct)} نسبت به مسیر زمانی
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm leading-7 text-muted-foreground">
          پیشرفت: <span className="font-semibold tabular-nums">{goal.currentValue}</span> از{" "}
          <span className="font-semibold tabular-nums">{goal.targetValue}</span>{" "}
          <span className="tabular-nums">{goal.metricUnit}</span>
        </p>

        <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
          <span
            className="absolute inset-y-0 start-0 rounded-full bg-[#0b57d0] dark:bg-blue-500"
            style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
          />
          <span
            className="absolute inset-y-0 w-0.5 bg-zinc-500"
            style={{ insetInlineStart: `${Math.min(100, Math.max(0, expectedPct))}%` }}
            aria-hidden="true"
          />
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          انتظار مسیر زمانی: {expectedPct}٪ — روزهای باقی‌مانده:{" "}
          {drift?.daysRemaining ?? 0}
        </p>

        <div className="flex gap-2">
          <Input
            inputMode="numeric"
            value={draftValue}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder="مقدار جاری برای شبیه‌سازی…"
            className="tabular-nums"
          />
          <Button
            variant="outline"
            loading={busy}
            onClick={onSimulate}
            className="shrink-0"
          >
            شبیه‌سازی انحراف
          </Button>
        </div>

        <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
          {goal.id}
        </bdi>
      </CardContent>
    </Card>
  );
}
