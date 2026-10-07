"use client";

import { useState } from "react";
import { AlertTriangle, Brain, CheckCircle2, ExternalLink, Wand2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  REPORT_CHART_LABELS,
  aiAnalyzeMetric,
  aiGenerateReport,
  type AnalyzeMetricResult,
  type GenerateReportResult,
  type RcaInsight,
  type ReportDefinition,
  type StrategicGoal,
  type TableVelocity,
} from "@/lib/nororeport-api";

import { BOTTLENECK_LABEL, SEVERITY_BADGE, SEVERITY_LABEL, shortId } from "./report-shared";

const CLAIM = "۱ اعتبار (۱x)";

/**
 * Tab 3 — تحلیلگر هوشمند گلوگاه‌ها و RCA.
 *
 * Both skills are base NoroAI General Skills: a single `1x` deduction on the
 * INTERACTIVE channel through `CreditMeterService`. `analyze-metric` persists its
 * finding into `nororeport_rca_insights`; `generate-report` hands a draft report
 * back to Tab 2.
 */
export function AiDiagnosticsTab({
  tables,
  goals,
  insights,
  busyInsightId,
  onApplyInsight,
  onDraftReady,
  onChanged,
}: {
  tables: TableVelocity[];
  goals: StrategicGoal[];
  insights: RcaInsight[];
  busyInsightId: string | null;
  onApplyInsight: (insightId: string) => void;
  onDraftReady: (report: ReportDefinition) => void;
  onChanged: () => void;
}) {
  const [goalId, setGoalId] = useState("");
  const [tableId, setTableId] = useState("");
  const [analysis, setAnalysis] = useState<AnalyzeMetricResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<GenerateReportResult | null>(null);
  const [drafting, setDrafting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function analyze() {
    setAnalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const result = await aiAnalyzeMetric({
        goalId: goalId || undefined,
        tableId: tableId || undefined,
      });
      setAnalysis(result);
      if (!result.allowed) {
        setError(result.reason);
      } else {
        setNotice(`تحلیل انجام شد و موردی برای پیگیری ثبت گردید (${CLAIM}).`);
        onChanged();
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "تحلیل هوشمند با خطا روبه‌رو شد.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function design() {
    if (prompt.trim().length < 3) {
      setError("توضیح درخواست گزارش را وارد کنید.");
      return;
    }
    setDrafting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await aiGenerateReport(prompt.trim());
      setDraft(result);
      if (!result.allowed) {
        setError(result.reason);
      } else {
        setNotice(`گزارش پیشنهادی ساخته و در گزارش‌ساز پویا ذخیره شد (${CLAIM}).`);
        onDraftReady(result.report);
        onChanged();
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "طراحی هوشمند گزارش با خطا روبه‌رو شد.");
    } finally {
      setDrafting(false);
    }
  }

  const diagnosis = analysis && analysis.allowed ? analysis.diagnosis : null;
  const openInsights = insights.filter((insight) => !insight.isApplied);

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
          {notice}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="win11-card border-violet-200/80 bg-gradient-to-br from-blue-50 via-violet-50 to-pink-50 text-zinc-900 shadow-2xs dark:border-violet-500/30 dark:from-blue-950/35 dark:via-violet-950/35 dark:to-pink-950/25 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
              <Brain className="size-4" aria-hidden="true" />
              تحلیل ریشه‌ای عمیق (RCA)
              <Badge className="ai-pill-badge ms-auto border bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 px-2.5 py-1 text-xs text-violet-950 dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200">
                ✦ {CLAIM}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label>هدف استراتژیک (اختیاری)</Label>
                <Select value={goalId} onValueChange={(value) => setGoalId(value ?? "")}>
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder="بدون هدف مشخص" />
                  </SelectTrigger>
                  <SelectContent>
                    {goals.map((goal) => (
                      <SelectItem key={goal.id} value={goal.id}>
                        {goal.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-2">
                <Label>جدول تمرکز (اختیاری)</Label>
                <Select value={tableId} onValueChange={(value) => setTableId(value ?? "")}>
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder="کل سامانه" />
                  </SelectTrigger>
                  <SelectContent>
                    {tables.map((table) => (
                      <SelectItem key={table.tableId} value={table.tableId}>
                        {table.tableName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button
              className="min-h-10 bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400"
              loading={analyzing}
              onClick={() => void analyze()}
            >
              <Brain className="size-4" aria-hidden="true" />
              اجرای تحلیل و ثبت گلوگاه
            </Button>

            {analyzing ? (
              <Skeleton className="h-40 w-full rounded-lg" />
            ) : diagnosis ? (
              <div className="flex flex-col gap-3 rounded-lg border border-violet-200/70 bg-white/70 p-4 dark:border-violet-500/30 dark:bg-zinc-900/60">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={SEVERITY_BADGE[diagnosis.severity]}>
                    شدت: {SEVERITY_LABEL[diagnosis.severity]}
                  </Badge>
                  <Badge variant="secondary">
                    {BOTTLENECK_LABEL[diagnosis.bottleneckModule] ?? diagnosis.bottleneckModule}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    گلوگاه: {diagnosis.bottleneckEntityLabel}
                  </span>
                  <span className="ms-auto text-xs tabular-nums text-muted-foreground">
                    انحراف: {diagnosis.driftPct}٪
                  </span>
                </div>
                <p className="text-sm leading-7">{diagnosis.findingSummary}</p>
                <ul className="flex flex-col gap-2">
                  {diagnosis.recommendations.map((item) => (
                    <li
                      key={item.key}
                      className="rounded-md border-s-4 border-s-violet-500 bg-violet-500/10 p-3"
                    >
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs leading-6 text-muted-foreground">{item.detail}</p>
                    </li>
                  ))}
                </ul>
                {analysis && analysis.allowed && (
                  <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                    {analysis.insightId}
                  </bdi>
                )}
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">
                تحلیل هنوز اجرا نشده است. شاخص‌های SLA، کهنگی داده و انحراف اهداف به‌صورت خودکار بررسی
                می‌شوند.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
              <Wand2 className="size-4" aria-hidden="true" />
              طراحی گزارش با زبان طبیعی
              <Badge variant="secondary" className="ms-auto tabular-nums">
                {CLAIM}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Label htmlFor="report-prompt">درخواست خود را به فارسی بنویسید</Label>
            <Textarea
              id="report-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="مثلاً: گزارش جمع مبلغ فاکتورها به تفکیک وضعیت"
            />
            <Button
              className="min-h-10 bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400"
              loading={drafting}
              onClick={() => void design()}
            >
              <Wand2 className="size-4" aria-hidden="true" />
              طراحی و ذخیره گزارش
            </Button>

            {drafting ? (
              <Skeleton className="h-28 w-full rounded-lg" />
            ) : draft && draft.allowed ? (
              <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3 dark:bg-zinc-950/90">
                <p className="text-sm font-semibold">{draft.report.title}</p>
                <p className="text-xs leading-6 text-muted-foreground">{draft.rationale}</p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">{REPORT_CHART_LABELS[draft.report.chartType]}</Badge>
                  <Badge variant="secondary" className="tabular-nums">
                    {draft.report.aggregation}
                  </Badge>
                  <Badge variant="secondary">{draft.report.sourceModule}</Badge>
                </div>
                <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                  {shortId(draft.report.id)}
                </bdi>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <AlertTriangle className="size-4 text-amber-500" aria-hidden="true" />
            تحلیل‌های ریشه‌ای ثبت‌شده
            <Badge variant="secondary" className="ms-auto tabular-nums">
              {persianNumber(openInsights.length)} مورد باز
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {insights.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              هنوز تحلیل ریشه‌ای ثبت نشده است. با اجرای تحلیل هوشمند یا شبیه‌سازی انحراف هدف، اولین مورد
              ساخته می‌شود.
            </p>
          ) : (
            insights.map((insight) => (
              <div
                key={insight.id}
                className="flex flex-col gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    {BOTTLENECK_LABEL[insight.bottleneckModule] ?? insight.bottleneckModule}
                  </Badge>
                  <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                    {shortId(insight.bottleneckEntityId)}
                  </bdi>
                  <span className="ms-auto">
                    {insight.isApplied ? (
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        اعمال شد
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        loading={busyInsightId === insight.id}
                        className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                        onClick={() => onApplyInsight(insight.id)}
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        اعمال اقدام
                      </Button>
                    )}
                  </span>
                </div>
                <p className="text-sm leading-7">{insight.findingSummary}</p>
                {typeof insight.suggestedActionPayload?.action === "string" && (
                  <p className="text-xs text-muted-foreground">
                    اقدام پیشنهادی:{" "}
                    <bdi dir="ltr" className="font-mono">
                      {String(insight.suggestedActionPayload.action)}
                    </bdi>
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-4">
        <a
          href="/data"
          className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-[#0b57d0] underline-offset-4 hover:underline dark:text-blue-400"
        >
          <ExternalLink className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
          بررسی رکوردها در نورودیتا
        </a>
        <a
          href="/flow?tab=inbox"
          className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-[#0b57d0] underline-offset-4 hover:underline dark:text-blue-400"
        >
          <ExternalLink className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
          بررسی کارتابل در نوروفلو
        </a>
      </div>
    </div>
  );
}
