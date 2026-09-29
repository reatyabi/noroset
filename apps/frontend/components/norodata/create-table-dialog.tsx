"use client";

import { useState } from "react";
import { FileSpreadsheet, Sparkles, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  COLUMN_TYPE_LABELS,
  DOMAIN_CATEGORIES,
  DOMAIN_LABELS,
  SENSITIVITY_BADGE_CLASS,
  SENSITIVITY_LABELS,
  SENSITIVITY_LEVELS,
  aiGenerateTable,
  createTable,
  type DomainCategory,
  type NoroDataColumn,
  type SensitivityLevel,
  type TableTemplatesResult,
} from "@/lib/norodata-api";

type Tab = "ai" | "templates" | "raw";

/** Shared classification header inputs (name + level + domain + AI note). */
export function ClassificationFields({
  name,
  onName,
  sensitivityLevel,
  onSensitivity,
  domainCategory,
  onDomain,
  aiContextNote,
  onNote,
}: {
  name: string;
  onName: (value: string) => void;
  sensitivityLevel: SensitivityLevel;
  onSensitivity: (value: SensitivityLevel) => void;
  domainCategory: DomainCategory;
  onDomain: (value: DomainCategory) => void;
  aiContextNote: string;
  onNote: (value: string) => void;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-zinc-200/70 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/80 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-xs font-bold">
        نام جدول
        <Input value={name} onChange={(e) => onName(e.target.value)} placeholder="نام جدول" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold">
        سطح طبقه‌بندی
        <select
          value={sensitivityLevel}
          onChange={(e) => onSensitivity(e.target.value as SensitivityLevel)}
          className="h-10 rounded-md border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          {SENSITIVITY_LEVELS.map((level) => (
            <option key={level} value={level}>
              {SENSITIVITY_LABELS[level]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold">
        حوزه سازمانی
        <select
          value={domainCategory}
          onChange={(e) => onDomain(e.target.value as DomainCategory)}
          className="h-10 rounded-md border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          {DOMAIN_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {DOMAIN_LABELS[category]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
        راهنمای تفسیر برای ایجنت‌ها
        <Textarea
          value={aiContextNote}
          onChange={(e) => onNote(e.target.value)}
          rows={2}
          placeholder="مثال: مبالغ به تومان است و ستون وضعیت چرخه فروش را نشان می‌دهد."
        />
      </label>
    </div>
  );
}

export function ColumnPreview({ columns }: { columns: NoroDataColumn[] }) {
  if (columns.length === 0) {
    return (
      <p className="text-xs leading-6 text-muted-foreground">
        هنوز ستونی تعریف نشده است. با طراحی هوشمند یا الگوهای آماده شروع کنید.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {columns.map((column) => (
        <Badge key={column.key} variant="secondary" className="px-2 py-1 text-[11px]">
          {column.label}
          <span className="ms-1 text-muted-foreground">({COLUMN_TYPE_LABELS[column.type]})</span>
        </Badge>
      ))}
    </div>
  );
}

/**
 * "+ ساخت جدول طبقه‌بندی‌شده" — 3 tabs: AI design (`1x`), the 4 canonical
 * business templates, and a raw table / CSV-import starting point.
 */
export function CreateTableDialog({
  open,
  templates,
  onClose,
  onCreated,
}: {
  open: boolean;
  templates: TableTemplatesResult | null;
  onClose: () => void;
  onCreated: (tableId: string) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>("ai");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("");
  const [name, setName] = useState("");
  const [columns, setColumns] = useState<NoroDataColumn[]>([]);
  const [sensitivityLevel, setSensitivityLevel] = useState<SensitivityLevel>("INTERNAL");
  const [domainCategory, setDomainCategory] = useState<DomainCategory>("GENERAL");
  const [aiContextNote, setAiContextNote] = useState("");

  const [rawName, setRawName] = useState("");

  function reset() {
    setPrompt("");
    setName("");
    setColumns([]);
    setSensitivityLevel("INTERNAL");
    setDomainCategory("GENERAL");
    setAiContextNote("");
    setRawName("");
    setError(null);
    setNotice(null);
  }

  async function runAi() {
    if (prompt.trim().length < 3) {
      setError("برای طراحی هوشمند، توضیح جدول موردنیاز را وارد کنید.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await aiGenerateTable(prompt.trim());
      setName(result.name);
      setColumns(result.columns);
      setSensitivityLevel(result.classification.sensitivityLevel);
      setDomainCategory(result.classification.domainCategory);
      setAiContextNote(result.classification.aiContextNote);
      setNotice(`${persianNumber(result.charged)} اعتبار (۱x) مصرف شد؛ پیش‌نویس آماده بازبینی است.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "طراحی هوشمند با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(input: Parameters<typeof createTable>[0]) {
    setBusy(true);
    setError(null);
    try {
      const result = await createTable(input);
      reset();
      await onCreated(result.tableId);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ساخت جدول با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }
  void reset;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-start">ساخت جدول طبقه‌بندی‌شده</DialogTitle>
          <DialogDescription className="text-start leading-7">
            سطح طبقه‌بندی، حوزه سازمانی و اتصال به حافظه هوش مصنوعی را از همین‌جا تعیین کنید.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="روش ساخت جدول">
          {(
            [
              { key: "ai" as Tab, label: "طراحی هوشمند با AI (۱x)", icon: Sparkles },
              { key: "templates" as Tab, label: "۴ الگوی آماده سازمانی", icon: FileSpreadsheet },
              { key: "raw" as Tab, label: "جدول خام / درون‌ریزی CSV", icon: Upload },
            ]
          ).map(({ key, label, icon: Icon }) => (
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
              onClick={() => {
                setTab(key);
                setError(null);
              }}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>

        {error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-sm text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            {error}
          </div>
        )}
        {notice && !error && (
          <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
            {notice}
          </div>
        )}
        {tab === "ai" && (
          <div className="flex flex-col gap-3">
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="مثال: جدول پیگیری فروش مشتریان با مبلغ، تاریخ و وضعیت"
              rows={3}
            />
            <Button
              type="button"
              variant="outline"
              loading={busy}
              onClick={() => void runAi()}
              className="self-start"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              تولید پیش‌نویس جدول (۱x)
            </Button>
            <ClassificationFields
              name={name}
              onName={setName}
              sensitivityLevel={sensitivityLevel}
              onSensitivity={setSensitivityLevel}
              domainCategory={domainCategory}
              onDomain={setDomainCategory}
              aiContextNote={aiContextNote}
              onNote={setAiContextNote}
            />
            <ColumnPreview columns={columns} />
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={onClose} type="button">
                انصراف
              </Button>
              <Button
                type="button"
                disabled={columns.length === 0 || !name.trim()}
                loading={busy}
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                onClick={() =>
                  void submit({
                    name: name.trim(),
                    columns,
                    classification: {
                      sensitivityLevel,
                      domainCategory,
                      aiIndexEnabled: true,
                      aiContextNote,
                    },
                  })
                }
              >
                ساخت جدول
              </Button>
            </DialogFooter>
          </div>
        )}
        {tab === "templates" && (
          <div className="flex flex-col gap-2">
            {(templates?.templates ?? []).length === 0 ? (
              <p className="text-sm leading-7 text-muted-foreground">الگویی در دسترس نیست.</p>
            ) : (
              (templates?.templates ?? []).map((template) => (
                <button
                  key={template.key}
                  type="button"
                  disabled={busy}
                  onClick={() => void submit({ name: template.title, templateKey: template.key })}
                  className="flex flex-col gap-1 rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2.5 text-start transition-colors hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {template.title}
                    </span>
                    <Badge className={SENSITIVITY_BADGE_CLASS[template.classification.sensitivityLevel]}>
                      {SENSITIVITY_LABELS[template.classification.sensitivityLevel]}
                    </Badge>
                    <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
                      {DOMAIN_LABELS[template.classification.domainCategory]}
                    </Badge>
                  </span>
                  <span className="text-xs leading-6 text-muted-foreground">{template.description}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {persianNumber(template.columnCount)} ستون
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {tab === "raw" && (
          <div className="flex flex-col gap-3">
            <Input
              value={rawName}
              onChange={(e) => setRawName(e.target.value)}
              placeholder="نام جدول خام"
            />
            <p className="text-xs leading-6 text-muted-foreground">
              یک جدول خام با ستون‌های پایه ساخته می‌شود؛ سپس می‌توانید از تب «درون‌ریزی CSV» داده‌ها را بارگذاری کنید.
            </p>
            <ClassificationFields
              name={rawName}
              onName={setRawName}
              sensitivityLevel={sensitivityLevel}
              onSensitivity={setSensitivityLevel}
              domainCategory={domainCategory}
              onDomain={setDomainCategory}
              aiContextNote={aiContextNote}
              onNote={setAiContextNote}
            />
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={onClose} type="button">
                انصراف
              </Button>
              <Button
                type="button"
                disabled={!rawName.trim()}
                loading={busy}
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                onClick={() =>
                  void submit({
                    name: rawName.trim(),
                    columns: [
                      { key: "title", label: "عنوان", type: "text", required: true, order: 0 },
                      {
                        key: "amount",
                        label: "مبلغ (تومان)",
                        type: "currency_irr",
                        required: false,
                        order: 1,
                      },
                      { key: "date", label: "تاریخ", type: "jalali_date", required: false, order: 2 },
                      {
                        key: "status",
                        label: "وضعیت",
                        type: "select",
                        required: false,
                        options: ["جدید", "در جریان", "تکمیل‌شده"],
                        order: 3,
                      },
                    ],
                    classification: {
                      sensitivityLevel,
                      domainCategory,
                      aiIndexEnabled: true,
                      aiContextNote,
                    },
                  })
                }
              >
                ساخت جدول خام
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
