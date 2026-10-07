"use client";

import { useEffect, useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  aiGenerateFlow,
  createDefinition,
  listFlowTemplates,
  type StageAssigneeType,
  type FlowStage,
  type FlowTemplatesResult,
} from "@/lib/noroflow-api";

type Mode = "ai" | "template" | "blank";

const MODES: Array<{ key: Mode; label: string }> = [
  { key: "ai", label: "✦ طراحی هوشمند (1x)" },
  { key: "template", label: "۴ الگوی آماده" },
  { key: "blank", label: "طراحی خالی" },
];

export type DraftStage = {
  title: string;
  targetStatusValue: string;
  assigneeType: StageAssigneeType;
  slaHours: number;
};

function emptyStage(index: number): DraftStage {
  return {
    title: "",
    targetStatusValue: "",
    assigneeType: index === 0 ? "ROLE" : "ROLE",
    slaHours: 24,
  };
}

/** `+ طراحی فرآیند جدید` — AI (`1x`) / 4 canonical templates / blank. */
export function FlowStudioDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [mode, setMode] = useState<Mode>("template");
  const [catalog, setCatalog] = useState<FlowTemplatesResult | null>(null);
  const [linkedTableId, setLinkedTableId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [templateKey, setTemplateKey] = useState<string>("");
  const [blankStages, setBlankStages] = useState<DraftStage[]>([emptyStage(0)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || catalog) return;
    void (async () => {
      try {
        const result = await listFlowTemplates();
        setCatalog(result);
        setTemplateKey((prev) => prev || result.templates[0]?.key || "");
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "خطا در دریافت الگوها.");
      }
    })();
  }, [open, catalog]);

  const selectedTable = catalog?.tables.find((table) => table.id === linkedTableId) ?? null;

  function reset() {
    setTitle("");
    setPrompt("");
    setBlankStages([emptyStage(0)]);
  }

  async function create(stages: FlowStage[], source: "AI" | "MANUAL", resolvedTitle: string) {
    setBusy(true);
    setError(null);
    try {
      await createDefinition({
        title: resolvedTitle,
        linkedTableId: linkedTableId || null,
        entityStatusField: selectedTable?.suggestedStatusField ?? null,
        stages,
        source,
      });
      reset();
      onCreated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ساخت فرآیند.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAi() {
    if (prompt.trim().length < 3) {
      setError("توضیح فرآیند موردنیاز را وارد کنید.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const draft = await aiGenerateFlow(prompt.trim(), linkedTableId || null);
      await create(draft.stages, "AI", title.trim() || draft.title);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در طراحی هوشمند فرآیند.");
      setBusy(false);
    }
  }

  function submitTemplate() {
    const template = catalog?.templates.find((item) => item.key === templateKey);
    if (!template) {
      setError("الگویی انتخاب نشده است.");
      return;
    }
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        await createDefinition({
          title: title.trim() || template.title,
          templateKey: template.key,
          linkedTableId: linkedTableId || null,
          entityStatusField: selectedTable?.suggestedStatusField ?? template.entityStatusField,
          entryStatusValue: template.entryStatusValue,
        });
        reset();
        onCreated();
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "خطا در ساخت فرآیند از الگو.");
      } finally {
        setBusy(false);
      }
    })();
  }

  function submitBlank() {
    const stages = blankStages
      .filter((stage) => stage.title.trim())
      .map((stage, index) => ({
        id: `stage_${index + 1}`,
        order: index,
        title: stage.title.trim(),
        targetStatusValue: stage.targetStatusValue.trim() || stage.title.trim(),
        assigneeType: stage.assigneeType,
        ...(stage.assigneeType !== "AI_AGENT" ? { assigneeRole: "MEMBER" as const } : {}),
        slaHours: Number(stage.slaHours) > 0 ? Number(stage.slaHours) : 24,
      }));

    if (stages.length === 0) {
      setError("حداقل یک مرحله با عنوان لازم است.");
      return;
    }
    void create(stages, "MANUAL", title.trim() || "فرآیند بدون عنوان");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-start">طراحی فرآیند جدید</DialogTitle>
          <DialogDescription className="text-start">
            فرآیند را به یک جدول نورودیتا و ستون وضعیت آن متصل کنید تا با تغییر وضعیت رکورد، خودکار
            شروع شود.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-sm text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="روش طراحی فرآیند">
            {MODES.map(({ key, label }) => (
              <Button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                size="sm"
                variant={mode === key ? "default" : "outline"}
                className={
                  mode === key
                    ? "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                    : undefined
                }
                onClick={() => setMode(key)}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="flow-title">عنوان فرآیند</Label>
              <Input
                id="flow-title"
                value={title}
                placeholder="مثال: تایید تنخواه و فاکتور"
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="flow-table">جدول نورودیتا (اختیاری)</Label>
              <select
                id="flow-table"
                className="h-10 rounded-md border border-zinc-200 bg-transparent px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                value={linkedTableId}
                onChange={(e) => setLinkedTableId(e.target.value)}
              >
                <option value="">بدون اتصال به جدول</option>
                {(catalog?.tables ?? []).map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedTable && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>ستون وضعیت پیشنهادی:</span>
              <bdi dir="ltr" className="font-mono">
                {selectedTable.suggestedStatusField ?? "—"}
              </bdi>
              {selectedTable.statusOptions.length > 0 && (
                <>
                  <span>| گزینه‌های وضعیت:</span>
                  <span>{selectedTable.statusOptions.join("، ")}</span>
                </>
              )}
            </div>
          )}

          {mode === "template" && (
            <TemplatePicker catalog={catalog} value={templateKey} onChange={setTemplateKey} />
          )}

          {mode === "blank" && <BlankStageEditor stages={blankStages} onChange={setBlankStages} />}

          {mode === "ai" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="flow-prompt">توضیح فرآیند موردنیاز (فارسی)</Label>
              <Textarea
                id="flow-prompt"
                placeholder="مثال: گردش‌کار تایید تنخواه با کنترل فاکتور، تایید مدیر و تسویه مالی"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <p className="text-[11px] leading-6 text-muted-foreground">
                این قابلیت عمومی نورو‌ای‌آی است و با ضریب{" "}
                <bdi dir="ltr" className="tabular-nums">
                  1x
                </bdi>{" "}
                از سهمیه اعتبار ماهانه شما کسر می‌شود.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge className="ai-pill-badge gap-1 border px-2 py-0.5 text-[11px]">
                <Sparkles className="size-3" aria-hidden="true" />
                نورو‌ای‌آی عمومی
              </Badge>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                مصرف: ۱ اعتبار (1x)
              </span>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                انصراف
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                loading={busy}
                onClick={() => {
                  if (mode === "ai") void submitAi();
                  else if (mode === "template") submitTemplate();
                  else submitBlank();
                }}
              >
                {mode === "ai" ? "✦ طراحی با هوش مصنوعی" : "ساخت فرآیند"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The 4 canonical Persian templates as selectable cards. */
function TemplatePicker({
  catalog,
  value,
  onChange,
}: {
  catalog: FlowTemplatesResult | null;
  value: string;
  onChange: (key: string) => void;
}) {
  if (!catalog) {
    return <p className="text-sm text-muted-foreground">در حال دریافت الگوها…</p>;
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="الگوهای آماده فرآیند">
      {catalog.templates.map((template) => {
        const active = value === template.key;
        return (
          <button
            key={template.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(template.key)}
            className={
              "rounded-lg border p-3 text-start transition-colors " +
              (active
                ? "border-[#0b57d0]/50 bg-[#0b57d0]/10 dark:border-blue-500/40 dark:bg-blue-500/10"
                : "border-zinc-200/60 bg-slate-50 hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800")
            }
          >
            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {template.title}
            </span>
            <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">
              {template.description}
            </span>
            <span className="mt-1 block text-[11px] tabular-nums text-muted-foreground">
              {persianNumber(template.stageCount)} مرحله — شروع خودکار در وضعیت «
              {template.entryStatusValue}»
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Minimal blank stage editor (title → target status → assignee → SLA hours). */
function BlankStageEditor({
  stages,
  onChange,
}: {
  stages: DraftStage[];
  onChange: (stages: DraftStage[]) => void;
}) {
  function update(index: number, patch: Partial<DraftStage>) {
    onChange(stages.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)));
  }

  return (
    <div className="flex flex-col gap-2">
      <Label>مراحل فرآیند</Label>
      {stages.map((stage, index) => (
        <div
          key={index}
          className="win11-nested-card flex flex-col gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tabular-nums text-muted-foreground">
              مرحله {persianNumber(index + 1)}
            </span>
            {stages.length > 1 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onChange(stages.filter((_, i) => i !== index))}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                حذف
              </Button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              placeholder="عنوان مرحله"
              value={stage.title}
              onChange={(e) => update(index, { title: e.target.value })}
            />
            <Input
              placeholder="وضعیت هدف روی رکورد (مثال: تایید مدیر)"
              value={stage.targetStatusValue}
              onChange={(e) => update(index, { targetStatusValue: e.target.value })}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              className="h-10 rounded-md border border-zinc-200 bg-transparent px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
              value={stage.assigneeType}
              onChange={(e) => update(index, { assigneeType: e.target.value as StageAssigneeType })}
            >
              <option value="ROLE">نقش سازمانی</option>
              <option value="AI_AGENT">ایجنت هوش مصنوعی</option>
            </select>
            <Input
              type="number"
              min={1}
              placeholder="مهلت (ساعت)"
              value={String(stage.slaHours)}
              onChange={(e) => update(index, { slaHours: Number(e.target.value) })}
            />
          </div>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => onChange([...stages, emptyStage(stages.length)])}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        افزودن مرحله
      </Button>
    </div>
  );
}
