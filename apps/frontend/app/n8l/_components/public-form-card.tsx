"use client";

import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitN8lPublicForm } from "@/lib/n8l-api";

interface FieldDef {
  name?: string;
  label?: string;
  type?: string;
  required?: boolean;
}

export function PublicFormCard({
  tenantSlug,
  schemaId,
  title,
  fieldsSchema,
}: {
  tenantSlug: string;
  schemaId: string;
  title: string;
  fieldsSchema: unknown[];
}) {
  const fields: FieldDef[] = (fieldsSchema ?? []).filter(
    (f): f is FieldDef => Boolean(f) && typeof f === "object" && "name" in (f as object),
  );

  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    setError(null);
    const payload: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.name) payload[f.name] = values[f.name] ?? "";
    }
    try {
      await submitN8lPublicForm(tenantSlug, schemaId, payload);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ارسال فرم با خطا روبه‌رو شد.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="flex min-h-14 items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        <span className="text-sm font-semibold">درخواست شما با موفقیت ثبت شد.</span>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{title}</span>

      {fields.length === 0 ? (
        <p className="text-xs leading-6 text-muted-foreground">این فرم فیلدی برای نمایش ندارد.</p>
      ) : (
        fields.map((f) => (
          <label key={f.name} className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              {f.label ?? f.name}
              {f.required ? " *" : ""}
            </span>
            <Input
              value={values[f.name ?? ""] ?? ""}
              onChange={(e) =>
                setValues((p) => ({ ...p, [f.name ?? ""]: e.target.value }))
              }
              required={Boolean(f.required)}
              className="min-h-11"
            />
          </label>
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
