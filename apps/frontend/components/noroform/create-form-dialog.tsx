"use client";

import { useState } from "react";
import { FileText, Sparkles, Wand2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  createFormSchema,
  generateFields,
  type FormField,
  type NoroFormSchema,
} from "@/lib/noroform-api";

/** The 4 one-click Iranian business templates (mirrors the server catalog). */
const TEMPLATE_OPTIONS = [
  { key: "order-intake", title: "فرم ثبت سفارش", hint: "مشتری، مبلغ، تاریخ و شهر تحویل" },
  { key: "leave-mission", title: "فرم مرخصی و ماموریت", hint: "نوع درخواست، بازه زمانی و علت" },
  { key: "petty-cash-invoice", title: "فرم ثبت فاکتور تنخواه", hint: "مبلغ، شبا و تصویر فاکتور" },
  {
    key: "complaint-nonconformity",
    title: "فرم ثبت شکایت / عدم انطباق",
    hint: "شدت، شرح و اطلاعات تماس",
  },
];

/**
 * Creation modal with the 3 approved entry points:
 *   (a) طراحی هوشمند با هوش مصنوعی (1x)  (b) ۴ قالب آماده  (c) فرم خام
 */
export function CreateFormDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (schema: NoroFormSchema) => void | Promise<void>;
}) {
  const [mode, setMode] = useState("ai");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [fields, setFields] = useState<FormField[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function reset() {
    setTitle("");
    setPrompt("");
    setFields([]);
    setError(null);
    setNotice(null);
  }

  async function runAi() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await generateFields(prompt);
      setFields(result.fieldsSchema);
      if (!title) setTitle(prompt.slice(0, 60));
      setNotice(
        `طراحی هوشمند انجام شد — ${persianNumber(result.fieldsSchema.length)} فیلد پیشنهاد شد (${persianNumber(result.charged)} اعتبار ۱x).`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "طراحی هوشمند با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function submitTemplate(templateKey: string) {
    setBusy(true);
    setError(null);
    try {
      const schema = await createFormSchema({ title: "", templateKey });
      reset();
      await onCreated(schema);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ساخت فرم از قالب با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAiOrBlank(useAiFields: boolean) {
    if (!title.trim()) {
      setError("عنوان فرم لازم است.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const schema = await createFormSchema({
        title: title.trim(),
        fieldsSchema: useAiFields ? fields : [],
      });
      reset();
      await onCreated(schema);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ساخت فرم با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-start">ساخت فرم جدید</DialogTitle>
          <DialogDescription className="text-start leading-7">
            با طراحی هوشمند، قالب آماده یا فرم خام شروع کنید. هر فرم یک جدول «.norodata» هم‌راه می‌سازد
            تا داده‌ها بی‌درنگ قابل مشاهده باشند.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <Tabs value={mode} onValueChange={setMode} variant="line">
            <TabsList className="w-full">
              <TabsTrigger value="ai">
                <Sparkles className="size-4" aria-hidden="true" />
                طراحی هوشمند با هوش مصنوعی
              </TabsTrigger>
              <TabsTrigger value="template">
                <FileText className="size-4" aria-hidden="true" />۴ قالب آماده
              </TabsTrigger>
              <TabsTrigger value="blank">
                <Wand2 className="size-4" aria-hidden="true" />
                فرم خام
              </TabsTrigger>
            </TabsList>

            <TabsContent value="ai" className="flex flex-col gap-3 pt-3">
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="nf-ai-prompt"
                  className="flex-col items-start gap-1.5 text-xs font-bold"
                >
                  توضیح دهید چه فرمی می‌خواهید
                </Label>
                <Textarea
                  id="nf-ai-prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="فرم پذیرش خودرو شامل پلاک، کد ملی، موبایل و هزینه تخمینی"
                  className="min-h-24"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                loading={busy}
                onClick={() => void runAi()}
              >
                <Sparkles className="size-4" aria-hidden="true" />
                طراحی فیلدها با هوش مصنوعی (۱x)
              </Button>
              {fields.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {fields.map((field) => (
                    <Badge key={field.name} variant="outline">
                      {field.label}
                      {field.required ? " *" : ""}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="nf-ai-title"
                  className="flex-col items-start gap-1.5 text-xs font-bold"
                >
                  عنوان فرم
                </Label>
                <Input
                  id="nf-ai-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: پذیرش خودرو"
                />
              </div>
            </TabsContent>

            <TabsContent value="template" className="flex flex-col gap-2 pt-3">
              {TEMPLATE_OPTIONS.map((template) => (
                <button
                  key={template.key}
                  type="button"
                  disabled={busy}
                  onClick={() => void submitTemplate(template.key)}
                  className="win11-nested flex min-h-11 flex-col gap-0.5 rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2.5 text-start transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800"
                >
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {template.title}
                  </span>
                  <span className="text-xs text-muted-foreground">{template.hint}</span>
                </button>
              ))}
            </TabsContent>

            <TabsContent value="blank" className="flex flex-col gap-3 pt-3">
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="nf-blank-title"
                  className="flex-col items-start gap-1.5 text-xs font-bold"
                >
                  عنوان فرم
                </Label>
                <Input
                  id="nf-blank-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: فرم گزارش روزانه"
                />
              </div>
            </TabsContent>
          </Tabs>

          {notice && (
            <p
              className="rounded-lg border-s-4 border-emerald-600 bg-emerald-500/15 p-3 text-xs leading-6 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
              aria-live="polite"
            >
              {notice}
            </p>
          )}
          {error && (
            <p
              className="rounded-lg border-s-4 border-rose-600 bg-rose-500/15 p-3 text-xs leading-6 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              {error}
            </p>
          )}
        </DialogPanel>

        <DialogFooter className="gap-2">
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          {mode === "ai" && (
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              loading={busy}
              onClick={() => void submitAiOrBlank(true)}
            >
              ساخت فرم با فیلدهای پیشنهادی
            </Button>
          )}
          {mode === "blank" && (
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              loading={busy}
              onClick={() => void submitAiOrBlank(false)}
            >
              ساخت فرم خام
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
