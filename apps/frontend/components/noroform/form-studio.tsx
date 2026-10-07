"use client";

import { useCallback, useState } from "react";
import {
  Building2,
  FileText,
  Monitor,
  Send,
  Settings2,
  Smartphone,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormFieldRenderer } from "@/components/noroform/form-field-renderer";
import { FormStudioSettings } from "@/components/noroform/form-studio-settings";
import { FormSubmissionsTab } from "@/components/noroform/form-submissions-tab";
import { AiAutofillBar } from "@/components/noroform/ai-autofill-bar";
import { DigitalReceiptCard } from "@/components/noroform/digital-receipt-card";
import { ApiError } from "@/lib/auth-client";
import { submitForm, type DigitalReceipt, type NoroFormSchema } from "@/lib/noroform-api";

/**
 * The NoroForm Studio: Tab 1 (fill & preview + digital receipt), Tab 2 (visual
 * designer + settings) and Tab 3 (received submissions).
 */
export function FormStudio({
  schema,
  tenantSlug,
  onUpdated,
}: {
  schema: NoroFormSchema;
  tenantSlug: string;
  onUpdated: (schema: NoroFormSchema) => void;
}) {
  const [tab, setTab] = useState("fill");
  const [values, setValues] = useState<Record<string, string>>({});
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");

  // Reset the fill state whenever a different form is selected. Doing it during
  // render (the "adjust state on prop change" pattern) avoids a synchronous
  // setState inside an effect and therefore an extra cascading render.
  const [loadedSchemaId, setLoadedSchemaId] = useState(schema.id);
  if (loadedSchemaId !== schema.id) {
    setLoadedSchemaId(schema.id);
    setValues({});
    setReceipt(null);
    setError(null);
    setTab("fill");
  }

  const submit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const field of schema.fieldsSchema) payload[field.name] = values[field.name] ?? "";
      const result = await submitForm(schema.id, { submissionPayload: payload });
      setReceipt(result);
      setValues({});
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ثبت فرم با خطا روبه‌رو شد.");
    } finally {
      setSubmitting(false);
    }
  }, [schema, values]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-black text-zinc-900 dark:text-zinc-100">
          <FileText className="size-4 text-purple-600" aria-hidden="true" />
          {schema.title}
        </h2>
        <div className="flex items-center gap-2">
          <Badge
            variant="secondary"
            className={
              schema.status === "PUBLISHED"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300"
            }
          >
            {schema.status === "PUBLISHED" ? "منتشرشده" : "پیش‌نویس"}
          </Badge>
          <Badge
            variant="secondary"
            className={
              schema.visibility === "EXTERNAL_PUBLIC"
                ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }
          >
            {schema.visibility === "EXTERNAL_PUBLIC" ? "عمومی (خارجی)" : "داخلی"}
          </Badge>
        </div>
      </div>

      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} variant="line">
        <TabsList className="w-full">
          <TabsTrigger value="fill">
            <Send className="size-4" />
            تکمیل و پیش‌نمایش فرم
          </TabsTrigger>
          <TabsTrigger value="studio">
            <Settings2 className="size-4" />
            استودیوی طراحی و تنظیمات
          </TabsTrigger>
          <TabsTrigger value="submissions">
            <Building2 className="size-4" />
            پاسخ‌های دریافتی
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fill" className="flex flex-col gap-4 pt-4">
          {receipt ? (
            <DigitalReceiptCard receipt={receipt} onReset={() => setReceipt(null)} />
          ) : (
            <>
              <AiAutofillBar
                schema={schema}
                onExtracted={(next) => {
                  setValues((prev) => ({ ...prev, ...next }));
                  setError(null);
                }}
              />
              <PreviewToolbar value={previewWidth} onChange={setPreviewWidth} />
              <div
                className={
                  previewWidth === "mobile"
                    ? "mx-auto w-full max-w-[390px] rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
                    : "w-full"
                }
                data-density="comfortable"
              >
                <FillForm
                  schema={schema}
                  values={values}
                  submitting={submitting}
                  onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
                  onSubmit={() => void submit()}
                />
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="studio" className="pt-4">
          <FormStudioSettings schema={schema} tenantSlug={tenantSlug} onUpdated={onUpdated} />
        </TabsContent>

        <TabsContent value="submissions" className="pt-4">
          <FormSubmissionsTab schema={schema} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Desktop / Mobile preview width toggle (DS §3.1 responsive shells). */
function PreviewToolbar({
  value,
  onChange,
}: {
  value: "desktop" | "mobile";
  onChange: (value: "desktop" | "mobile") => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-muted-foreground">پیش‌نمایش:</span>
      <Button
        variant={value === "desktop" ? "default" : "outline"}
        size="sm"
        aria-pressed={value === "desktop"}
        onClick={() => onChange("desktop")}
      >
        <Monitor className="size-4" />
        دسکتاپ
      </Button>
      <Button
        variant={value === "mobile" ? "default" : "outline"}
        size="sm"
        aria-pressed={value === "mobile"}
        onClick={() => onChange("mobile")}
      >
        <Smartphone className="size-4" />
        موبایل
      </Button>
    </div>
  );
}

/** Tab 1: the actual fillable form rendered with Iranian native inputs. */
function FillForm({
  schema,
  values,
  submitting,
  onChange,
  onSubmit,
}: {
  schema: NoroFormSchema;
  values: Record<string, string>;
  submitting: boolean;
  onChange: (name: string, value: string) => void;
  onSubmit: () => void;
}) {
  if (schema.fieldsSchema.length === 0) {
    return (
      <p className="text-sm leading-7 text-muted-foreground">
        این فرم هنوز فیلدی ندارد. از تب «استودیوی طراحی و تنظیمات» فیلد اضافه کنید.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {schema.fieldsSchema.map((field) => (
        <FormFieldRenderer
          key={field.name}
          field={field}
          value={values[field.name] ?? ""}
          onChange={(next) => onChange(field.name, next)}
          idPrefix={`studio-${schema.id.slice(0, 6)}`}
        />
      ))}
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0b57d0] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0842a0] disabled:opacity-60 dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400"
      >
        <Send className="size-4" />
        {submitting ? "در حال ثبت…" : "ثبت فرم و دریافت رسید"}
      </button>
    </form>
  );
}
