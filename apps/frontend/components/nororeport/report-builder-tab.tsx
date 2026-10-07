"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, PieChart, Plus, Sigma, Sparkles, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_TYPE_HINT, ReportChart } from "@/components/nororeport/report-chart";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import { SENSITIVITY_BADGE_CLASS, SENSITIVITY_LABELS } from "@/lib/norodata-api";
import {
  REPORT_AGGREGATION_LABELS,
  REPORT_CHART_LABELS,
  REPORT_SOURCE_LABELS,
  createReport,
  executeReport,
  listReports,
  type ReportAggregation,
  type ReportChartType,
  type ReportDefinition,
  type ReportExecution,
  type ReportListItem,
  type ReportSourceModule,
  type ReportTableOption,
} from "@/lib/nororeport-api";

import { MODULE_HREF, shortId } from "./report-shared";

const CHART_ICON: Record<ReportChartType, typeof BarChart3> = {
  BAR: BarChart3,
  LINE: TrendingUp,
  PIE: PieChart,
  KPI: Sigma,
};

const FLOW_GROUP_OPTIONS = [
  { key: "status", label: "وضعیت وظیفه" },
  { key: "stage", label: "مرحله فرآیند" },
  { key: "definition", label: "فرآیند" },
];

const FORM_GROUP_OPTIONS = [
  { key: "schema", label: "فرم" },
  { key: "channel", label: "کانال ثبت" },
  { key: "day", label: "روز" },
];

/**
 * Tab 2 — گزارش‌ساز پویا و نمودارهای تحلیلی.
 *
 * Reports persist entirely inside `nororeport_dashboards.widgets_config` and are
 * rendered with dependency-free SVG charts. Tab state itself is URL-synced by
 * the parent view (DS §4 / DS-04).
 */
export function ReportBuilderTab({
  draft,
  onSaved,
}: {
  /** AI-drafted report handed over from Tab 3. */
  draft?: ReportDefinition | null;
  onSaved?: () => void;
}) {
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [tables, setTables] = useState<ReportTableOption[]>([]);
  const [clearance, setClearance] = useState<string>("INTERNAL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [sourceModule, setSourceModule] = useState<ReportSourceModule>("NORODATA");
  const [sourceTableId, setSourceTableId] = useState("");
  const [aggregation, setAggregation] = useState<ReportAggregation>("COUNT");
  const [metricField, setMetricField] = useState("");
  const [groupByField, setGroupByField] = useState("");
  const [chartType, setChartType] = useState<ReportChartType>("BAR");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [execution, setExecution] = useState<ReportExecution | null>(null);
  const [executing, setExecuting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listReports();
      setReports(result.reports);
      setTables(result.tables);
      setClearance(result.clearance);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت گزارش‌های پویا.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // Prefill the builder when Tab 3 hands over an AI-drafted report. Adjusting
  // state during render (the "reset state on prop change" pattern) keeps the
  // derived builder form in sync without a cascading effect render.
  const [loadedDraftId, setLoadedDraftId] = useState<string | null>(null);
  if (draft && loadedDraftId !== draft.id) {
    setLoadedDraftId(draft.id);
    setTitle(draft.title);
    setSourceModule(draft.sourceModule);
    setSourceTableId(draft.sourceTableId ?? "");
    setAggregation(draft.aggregation);
    setMetricField(draft.metricField ?? "");
    setGroupByField(draft.groupByField ?? "");
    setChartType(draft.chartType);
    setSelectedId(draft.id);
  }

  const selectedTable = tables.find((table) => table.id === sourceTableId) ?? null;

  const runReport = useCallback(async (reportId: string) => {
    setExecuting(true);
    setError(null);
    try {
      setExecution(await executeReport(reportId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در اجرای گزارش.");
      setExecution(null);
    } finally {
      setExecuting(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    void (async () => {
      await runReport(selectedId);
    })();
  }, [selectedId, runReport]);

  async function save() {
    if (title.trim().length < 2) {
      setError("عنوان گزارش را وارد کنید.");
      return;
    }
    if (sourceModule === "NORODATA" && !sourceTableId) {
      setError("برای گزارش نورودیتا انتخاب جدول مبدأ لازم است.");
      return;
    }
    if (aggregation !== "COUNT" && !metricField) {
      setError("برای تجمیع SUM/AVG انتخاب یک ستون عددی لازم است.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await createReport({
        title: title.trim(),
        sourceModule,
        sourceTableId: sourceTableId || undefined,
        aggregation,
        groupByField: groupByField || undefined,
        metricField: aggregation === "COUNT" ? undefined : metricField || undefined,
        chartType,
      });
      setNotice(`گزارش «${saved.report.title}» ذخیره شد.`);
      setSelectedId(saved.report.id);
      await load();
      onSaved?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیره گزارش با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  const groupOptions =
    sourceModule === "NOROFLOW"
      ? FLOW_GROUP_OPTIONS
      : sourceModule === "NOROFORM"
        ? FORM_GROUP_OPTIONS
        : (selectedTable?.groupFields ?? []);

  const numericOptions =
    sourceModule === "NORODATA"
      ? (selectedTable?.numericFields ?? [])
      : sourceModule === "NOROFLOW"
        ? [
            { key: "dwell_hours", label: "مدت توقف (ساعت)" },
            { key: "confidence", label: "امتیاز اطمینان" },
          ]
        : [];

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
          {notice}
        </div>
      )}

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

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
            <Plus className="size-4" aria-hidden="true" />
            ساخت گزارش پویا
            <Badge variant="secondary" className="ms-auto tabular-nums">
              سطح دسترسی:{" "}
              {SENSITIVITY_LABELS[clearance as keyof typeof SENSITIVITY_LABELS] ?? clearance}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="report-title">عنوان گزارش</Label>
            <Input
              id="report-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: گردش مالی ماهانه"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>منبع داده</Label>
            <Select
              value={sourceModule}
              onValueChange={(value) => {
                setSourceModule((value ?? "NORODATA") as ReportSourceModule);
                setSourceTableId("");
                setMetricField("");
                setGroupByField("");
              }}
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(REPORT_SOURCE_LABELS) as ReportSourceModule[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {REPORT_SOURCE_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {sourceModule === "NORODATA" && (
            <div className="flex flex-col gap-2">
              <Label>جدول مبدأ (فقط جدول‌های مجاز)</Label>
              <Select value={sourceTableId} onValueChange={(value) => setSourceTableId(value ?? "")}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="انتخاب جدول…" />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((table) => (
                    <SelectItem key={table.id} value={table.id}>
                      {table.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTable && (
                <Badge
                  className={
                    SENSITIVITY_BADGE_CLASS[
                      selectedTable.sensitivityLevel as keyof typeof SENSITIVITY_BADGE_CLASS
                    ]
                  }
                >
                  {SENSITIVITY_LABELS[selectedTable.sensitivityLevel as keyof typeof SENSITIVITY_LABELS]}
                </Badge>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label>نوع تجمیع</Label>
            <Select
              value={aggregation}
              onValueChange={(value) => setAggregation((value ?? "COUNT") as ReportAggregation)}
            >
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(REPORT_AGGREGATION_LABELS) as ReportAggregation[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {REPORT_AGGREGATION_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {aggregation !== "COUNT" && (
            <div className="flex flex-col gap-2">
              <Label>ستون عددی</Label>
              <Select value={metricField} onValueChange={(value) => setMetricField(value ?? "")}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="انتخاب ستون…" />
                </SelectTrigger>
                <SelectContent>
                  {numericOptions.map((field) => (
                    <SelectItem key={field.key} value={field.key}>
                      {field.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label>گروه‌بندی</Label>
            <Select value={groupByField} onValueChange={(value) => setGroupByField(value ?? "")}>
              <SelectTrigger className="h-10">
                <SelectValue
                  placeholder={sourceModule === "NORODATA" ? "انتخاب ستون…" : "انتخاب کلید…"}
                />
              </SelectTrigger>
              <SelectContent>
                {groupOptions.map((field) => (
                  <SelectItem key={field.key} value={field.key}>
                    {field.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2 md:col-span-2 xl:col-span-3">
            <Label>نوع نمودار</Label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="نوع نمودار">
              {(Object.keys(REPORT_CHART_LABELS) as ReportChartType[]).map((key) => {
                const Icon = CHART_ICON[key];
                const active = chartType === key;
                return (
                  <Button
                    key={key}
                    type="button"
                    variant={active ? "default" : "outline"}
                    aria-pressed={active}
                    className={
                      active
                        ? "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                        : undefined
                    }
                    onClick={() => setChartType(key)}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {REPORT_CHART_LABELS[key]}
                  </Button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{CHART_TYPE_HINT[chartType]}</p>
          </div>

          <div className="md:col-span-2 xl:col-span-3">
            <Button
              className="min-h-10 bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400"
              loading={busy}
              onClick={() => void save()}
            >
              <Sparkles className="size-4" aria-hidden="true" />
              ذخیره و اجرای گزارش
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-40 w-full rounded-lg" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardContent className="flex flex-col items-start gap-4 py-8">
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز گزارش پویایی ساخته نشده است. با فرم بالا اولین گزارش را بسازید یا از تحلیلگر هوشمند
              بخواهید آن را برای شما طراحی کند.
            </p>
            <Badge className="ai-pill-badge border bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 px-2.5 py-1 text-xs text-violet-950 dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200">
              ✦ طراحی خودکار با نورو‌ای‌آی (۱x)
            </Badge>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,260px)_1fr]">
          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="text-sm font-black">
                گزارش‌های ذخیره‌شده ({persianNumber(reports.length)})
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {reports.map((item) => {
                const active = selectedId === item.report.id;
                return (
                  <Button
                    key={item.report.id}
                    type="button"
                    variant={active ? "default" : "outline"}
                    aria-pressed={active}
                    className={
                      active
                        ? "justify-start bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                        : "justify-start"
                    }
                    onClick={() => setSelectedId(item.report.id)}
                  >
                    <span className="truncate text-start">{item.report.title}</span>
                  </Button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
                {execution?.title ?? "نتیجه گزارش"}
                {execution && (
                  <>
                    <Badge variant="secondary">{REPORT_SOURCE_LABELS[execution.sourceModule]}</Badge>
                    <Badge variant="secondary" className="tabular-nums">
                      {REPORT_AGGREGATION_LABELS[execution.aggregation]}
                    </Badge>
                    {execution.tableName && (
                      <span className="text-xs text-muted-foreground">{execution.tableName}</span>
                    )}
                  </>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ReportExecutionBody execution={execution} executing={executing} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-black tabular-nums">{value.toLocaleString("en-US")}</span>
    </div>
  );
}

/** Populated / blocked / empty result states of a report execution. */
function ReportExecutionBody({
  execution,
  executing,
}: {
  execution: ReportExecution | null;
  executing: boolean;
}) {
  if (executing) return <Skeleton className="h-48 w-full rounded-lg" />;

  if (!execution) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        یک گزارش را از فهرست انتخاب کنید تا نتایج آن اجرا شود.
      </p>
    );
  }

  if (execution.blocked) {
    return (
      <div className="rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
        <p className="text-sm leading-7">
          {execution.blockedReason ?? "این گزارش به داده‌های بالاتر از سطح دسترسی شما نیاز دارد."}
        </p>
        <p className="mt-2 text-xs">
          برای مشاهده نتایج، سطح دسترسی خود را ارتقا دهید یا با مدیر فضای کاری هماهنگ کنید.
        </p>
      </div>
    );
  }

  return (
    <>
      <ReportChart execution={execution} title={execution.title} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="مجموع تجمیع" value={execution.total} />
        <Metric label="رکورد پایه" value={execution.rowCount} />
        <Metric label="تعداد گروه" value={execution.dataset.length} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">داده‌های گزارش</caption>
          <thead className="text-muted-foreground">
            <tr className="border-b border-zinc-200/70 dark:border-zinc-800">
              <th scope="col" className="px-3 py-2 text-start font-medium">
                گروه
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                مقدار
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                سهم
              </th>
            </tr>
          </thead>
          <tbody>
            {execution.dataset.map((row) => (
              <tr
                key={row.label}
                className="border-b border-zinc-100 last:border-0 dark:border-zinc-800/60"
              >
                <th scope="row" className="px-3 py-2 text-start font-normal">
                  {row.label}
                </th>
                <td className="px-3 py-2 tabular-nums">{row.value.toLocaleString("en-US")}</td>
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{row.share}٪</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {execution.sampleRows.length > 0 && (
        <details className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-zinc-950/90">
          <summary className="cursor-pointer font-semibold">
            نمونه رکوردهای پایه ({persianNumber(execution.sampleRows.length)})
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {execution.sampleRows.slice(0, 10).map((row) => (
              <li key={row.id} className="flex items-center gap-2">
                <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                  {shortId(row.id)}
                </bdi>
                <span className="truncate">
                  {Object.entries(row.values)
                    .slice(0, 4)
                    .map(([key, value]) => `${key}: ${String(value)}`)
                    .join(" • ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <a
        href={MODULE_HREF[execution.sourceModule]}
        className="text-xs font-semibold text-[#0b57d0] underline-offset-4 hover:underline dark:text-blue-400"
      >
        مشاهده منبع داده در {REPORT_SOURCE_LABELS[execution.sourceModule]}
      </a>
    </>
  );
}
