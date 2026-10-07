"use client";

import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { persianNumber } from "@/lib/noroform-format";
import { InstanceStageStepper, SlaBadge } from "@/components/noroflow/flow-shared";
import { INSTANCE_STATUS_LABELS, type FlowInstance, type SlaStatus } from "@/lib/noroflow-api";

type RadarFilter = "ALL" | "RUNNING" | "AT_RISK" | "CLOSED";

const FILTERS: Array<{ key: RadarFilter; label: string }> = [
  { key: "ALL", label: "همه پرونده‌ها" },
  { key: "RUNNING", label: "در جریان" },
  { key: "AT_RISK", label: "رادار SLA" },
  { key: "CLOSED", label: "بسته‌شده" },
];

/** Tab 3 — پرونده‌های در جریان و رادار SLA (Instances & SLA Radar). */
export function FlowRadarTab({
  instances,
  loading,
  onRefresh,
}: {
  instances: FlowInstance[];
  loading: boolean;
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<RadarFilter>("ALL");

  const filtered = useMemo(
    () =>
      instances.filter((instance) => {
        if (filter === "RUNNING") return instance.status === "RUNNING";
        if (filter === "AT_RISK") {
          return instance.status === "RUNNING" && instance.slaStatus !== "ON_TRACK";
        }
        if (filter === "CLOSED") return instance.status !== "RUNNING";
        return true;
      }),
    [instances, filter],
  );

  const health = useMemo(() => {
    const running = instances.filter((instance) => instance.status === "RUNNING");
    const counters: Record<SlaStatus, number> = { ON_TRACK: 0, AT_RISK: 0, BREACHED: 0 };
    for (const instance of running) counters[instance.slaStatus] += 1;
    return { running: running.length, ...counters };
  }, [instances]);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <HealthCard label="در محدوده مجاز" value={health.ON_TRACK} tone="ok" />
        <HealthCard label="در آستانه نقض مهلت" value={health.AT_RISK} tone="warn" />
        <HealthCard label="نقض مهلت" value={health.BREACHED} tone="danger" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="فیلتر رادار SLA">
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
            {persianNumber(health.running)} پرونده در جریان از {persianNumber(instances.length)}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={onRefresh}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        </div>
      </div>

      {loading ? (
        <>
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </>
      ) : filtered.length === 0 ? (
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardContent className="p-5">
            <p className="text-sm leading-7 text-muted-foreground">
              پرونده‌ای با این فیلتر ثبت نشده است. با تغییر وضعیت یک رکورد در نورودیتا، فرآیند متصل
              خودکار شروع می‌شود.
            </p>
          </CardContent>
        </Card>
      ) : (
        filtered.map((instance) => <InstanceCard key={instance.id} instance={instance} />)
      )}
    </div>
  );
}

/** One running/completed entity instance with its SLA health indicator. */
function InstanceCard({ instance }: { instance: FlowInstance }) {
  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-black">
            {instance.definitionTitle ?? "فرآیند"} — {instance.currentStageTitle}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
              {INSTANCE_STATUS_LABELS[instance.status] ?? instance.status}
            </Badge>
            {instance.status === "RUNNING" && (
              <SlaBadge status={instance.slaStatus} remainingHours={instance.remainingHours} compact />
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          {instance.entityStatusField && (
            <>
              <span>ستون وضعیت:</span>
              <bdi dir="ltr" className="font-mono">
                {instance.entityStatusField}
              </bdi>
              <span>=</span>
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {instance.entityStatusValue ?? "—"}
              </span>
            </>
          )}
          {instance.recordId && (
            <>
              <span>| رکورد:</span>
              <bdi dir="ltr" className="font-mono">
                {instance.recordId.slice(0, 8)}
              </bdi>
            </>
          )}
          {instance.remainingHours !== null && instance.status === "RUNNING" && (
            <span className="tabular-nums">
              | {persianNumber(Math.round(instance.elapsedPercent))}٪ از مهلت سپری شده
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <InstanceStageStepper stages={instance.stageProgress} compact />

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
          <div
            className={
              "h-full rounded-full transition-all " +
              (instance.slaStatus === "BREACHED"
                ? "bg-rose-600 dark:bg-rose-500"
                : instance.slaStatus === "AT_RISK"
                  ? "bg-amber-500"
                  : "bg-emerald-600 dark:bg-emerald-500")
            }
            style={{ width: `${Math.min(100, Math.max(0, instance.elapsedPercent))}%` }}
            role="progressbar"
            aria-valuenow={instance.elapsedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="میزان سپری‌شدن مهلت مرحله"
          />
        </div>

        {instance.history.length > 0 && (
          <ul className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            {instance.history.slice(-3).map((entry, index) => (
              <li key={index} className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  {entry.stageTitle}
                </span>
                <span>— {entry.decision}</span>
                {entry.note && <span>| {entry.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** SLA health counter card. */
function HealthCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "ok" | "warn" | "danger";
}) {
  const classes =
    tone === "ok"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-950 dark:text-emerald-100"
      : tone === "warn"
        ? "border-amber-500/40 bg-amber-500/15 text-amber-950 dark:text-amber-100"
        : "border-rose-500/40 bg-rose-500/15 text-rose-950 dark:text-rose-100";

  return (
    <div className={"rounded-lg border-s-4 p-4 " + classes}>
      <p className="text-xs font-bold">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{persianNumber(value)}</p>
    </div>
  );
}
