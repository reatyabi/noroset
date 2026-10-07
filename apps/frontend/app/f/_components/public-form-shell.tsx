"use client";

import { useState } from "react";
import { CheckCircle2, Send, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormFieldRenderer } from "@/components/noroform/form-field-renderer";
import { submitPublicForm, type PublicForm } from "@/lib/public-form-api";
import { receiptTimestamp } from "@/lib/noroform-format";
import type { DigitalReceipt } from "@/lib/noroform-api";

/**
 * Surface 3 (public) — the `/f/[slug]` external submission form.
 *
 * Reuses the shared `FormFieldRenderer` so Iranian native inputs (Sheba /
 * national ID / mobile / Jalali date / province-city / currency) render
 * identically to the workspace Studio and the n8l Link-Box. ZERO auth and ZERO
 * `(workspace)` imports — links targeting the workspace must redirect plainly.
 *
 * Implements the DS 6-state matrix: loading (in the page), empty, error,
 * disabled, populated, and a success (receipt) confirmation.
 */
export function PublicFormShell({ form }: { form: PublicForm }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    setError(null);
    const payload: Record<string, unknown> = {};
    for (const field of form.fieldsSchema) payload[field.name] = values[field.name] ?? "";
    try {
      setReceipt(await submitPublicForm(form.slug, payload));
      setValues({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "ارسال فرم با خطا روبه‌رو شد.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <div
        data-density="comfortable"
        className="flex flex-col gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-5 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
      >
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-5" aria-hidden="true" />
          <span className="text-sm font-bold">درخواست شما با موفقیت ثبت شد.</span>
        </div>
        <p className="text-xs leading-6">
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
      data-density="comfortable"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex items-start gap-2 rounded-2xl border border-rose-500/40 border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="text-xs leading-6">{error}</p>
        </div>
      )}

      {form.fieldsSchema.length === 0 ? (
        <p className="rounded-2xl border border-slate-200/90 bg-white p-4 text-sm leading-7 text-muted-foreground dark:border-zinc-800 dark:bg-zinc-900">
          این فرم فیلدی برای نمایش ندارد.
        </p>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
          {form.fieldsSchema.map((field) => (
            <FormFieldRenderer
              key={field.name}
              field={field}
              value={values[field.name] ?? ""}
              onChange={(next) => setValues((prev) => ({ ...prev, [field.name]: next }))}
              idPrefix={`f-${form.slug}`}
            />
          ))}
        </div>
      )}

      <Button type="submit" loading={submitting} className="min-h-11">
        <Send className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        ثبت درخواست
      </Button>
    </form>
  );
}
