"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError } from "@/lib/auth-client";
import { listFormSchemas, submitForm, type NoroFormSchema } from "@/lib/noroform-api";

type FieldDef = { name?: string; label?: string; type?: string; required?: boolean };

export function NoroFormView() {
  const module = moduleBySlug("noroform");
  const [schemas, setSchemas] = useState<NoroFormSchema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<NoroFormSchema | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSchemas(await listFormSchemas());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت فرم‌ها.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function select(schema: NoroFormSchema) {
    setActive(schema);
    setValues({});
    setSuccess(null);
  }

  async function submit() {
    if (!active) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const r = await submitForm(active.id, { submissionPayload: values });
      setSuccess(
        `ثبت شد — کد ارسال: ${r.submissionId.slice(0, 8)}${r.spawnedFlowInstanceId ? " و گردش‌کار آغاز شد" : ""}.`,
      );
      setValues({});
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ثبت فرم.");
    } finally {
      setSubmitting(false);
    }
  }

  const fields: FieldDef[] = (active?.fieldsSchema as FieldDef[]) ?? [];

  return (
    <MicaWindow module={module}>
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>تلاش دوباره</Button>
          </div>
        )}
        {success && (
          <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100" aria-live="polite">
            <p className="text-sm leading-7">{success}</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-black"><FileText className="size-4" /> فرم‌های سازمانی</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading ? (
                <>
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <Skeleton className="h-10 w-full rounded-lg" />
                </>
              ) : schemas.length === 0 ? (
                <p className="text-sm leading-7 text-muted-foreground">هنوز فرمی ساخته نشده است.</p>
              ) : (
                schemas.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => select(s)}
                    className="rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 text-start text-sm font-semibold text-zinc-900 hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {s.title}
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="text-base font-black">{active ? active.title : "انتخاب فرم"}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {!active ? (
                <p className="text-sm leading-7 text-muted-foreground">برای ثبت، یک فرم را از فهرست انتخاب کنید.</p>
              ) : (
                <>
                  {fields.map((f) => (
                    <label key={f.name ?? f.label} className="flex flex-col gap-1 text-sm">
                      <span className="text-zinc-700 dark:text-zinc-300">{f.label ?? f.name}</span>
                      <Input
                        value={values[f.name ?? ""] ?? ""}
                        onChange={(e) => setValues((prev) => ({ ...prev, [f.name ?? ""]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <Button className="mt-2" loading={submitting} onClick={() => void submit()}>ثبت فرم</Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </MicaWindow>
  );
}
