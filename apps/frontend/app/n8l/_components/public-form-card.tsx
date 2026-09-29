"use client";

import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormFieldRenderer } from "@/components/noroform/form-field-renderer";
import { submitN8lPublicForm, type N8lSubmitReceipt } from "@/lib/n8l-api";
import type { FormField } from "@/lib/noroform-api";
import { receiptTimestamp } from "@/lib/noroform-format";

/**
 * Surface 3 (DS §3.3): zero-auth inline form. Reuses the shared
 * `FormFieldRenderer` so Iranian native inputs (Sheba / national ID / mobile /
 * Jalali date / province-city / currency) render identically here and in the
 * workspace Studio. MUST NOT import `app/(workspace)` or auth providers.
 */
export function PublicFormCard({
  tenantSlug,
  schemaId,
  title,
  fieldsSchema,
}: {
  tenantSlug: string;
  schemaId: string;
  title: string;
  fieldsSchema: FormField[];
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<N8lSubmitReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    setError(null);
    const payload: Record<string, unknown> = {};
    for (const field of fieldsSchema) payload[field.name] = values[field.name] ?? "";
    try {
      setReceipt(await submitN8lPublicForm(tenantSlug, schemaId, payload));
      setValues({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "ارسال فرم با خطا روبه‌رو شد.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <span className="text-sm font-semibold">درخواست شما با موفقیت ثبت شد.</span>
        </div>
        <p className="text-xs">
          کد رهگیری:{" "}
          <bdi dir="ltr" className="font-mono font-bold tabular-nums">
            {receipt.trackingCode}
          </bdi>
        </p>
        <p className="text-[11px] tabular-nums text-emerald-900/80 dark:text-emerald-200/80">
          {receiptTimestamp(receipt.submittedAt)}
        </p>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
      data-density="comfortable"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{title}</span>

      {fieldsSchema.length === 0 ? (
        <p className="text-xs leading-6 text-muted-foreground">این فرم فیلدی برای نمایش ندارد.</p>
      ) : (
        fieldsSchema.map((field) => (
          <FormFieldRenderer
            key={field.name}
            field={field}
            value={values[field.name] ?? ""}
            onChange={(next) => setValues((prev) => ({ ...prev, [field.name]: next }))}
            idPrefix={`n8l-${schemaId.slice(0, 6)}`}
          />
        ))
      )}

      {error && (
        <p className="text-xs leading-6 text-rose-600 dark:text-rose-300" aria-live="assertive">
          {error}
        </p>
      )}

      <Button type="submit" loading={submitting} className="min-h-11">
        <Send className="size-4" />
        ثبت درخواست
      </Button>
    </form>
  );
}
