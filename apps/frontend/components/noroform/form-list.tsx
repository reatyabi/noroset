"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileText, ListChecks, PenLine, Plus, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFormDialog } from "@/components/noroform/create-form-dialog";
import { NoroFormHeader } from "@/components/noroform/noroform-header";
import { MicaWindow } from "@/components/workspace/mica-window";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import { listFormSchemas, type NoroFormSchema } from "@/lib/noroform-api";

function statusBadge(status: NoroFormSchema["status"]) {
  if (status === "PUBLISHED") {
    return { label: "منتشرشده", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" };
  }
  if (status === "ARCHIVED") {
    return { label: "بایگانی‌شده", className: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300" };
  }
  return { label: "پیش‌نویس", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" };
}

function typeBadge(type: NoroFormSchema["formType"]) {
  if (type === "EXTERNAL_PUBLIC") {
    return { label: "عمومی خارجی", className: "bg-blue-500/15 text-blue-700 dark:text-blue-300" };
  }
  return { label: "داخلی", className: "bg-purple-500/15 text-purple-700 dark:text-purple-300" };
}

export function FormList() {
  const [schemas, setSchemas] = useState<NoroFormSchema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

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
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listFormSchemas();
        if (!cancelled) setSchemas(rows);
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "خطا در دریافت فرم‌ها.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <MicaWindow>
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

      <NoroFormHeader
        title={
          <>
            <FileText className="size-5 text-purple-600" aria-hidden="true" />
            فرم‌های سازمانی
          </>
        }
        subtitle={<span className="tabular-nums">{persianNumber(schemas.length)} فرم</span>}
        actions={
          <>
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              size="sm"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-4" aria-hidden="true" />
              ساخت فرم جدید
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void load()} aria-label="بازخوانی">
              <RefreshCw className="size-4" aria-hidden="true" />
              بروزرسانی
            </Button>
          </>
        }
      />

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardContent className="flex flex-col gap-2 pt-5">
          {loading ? (
            <>
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </>
          ) : schemas.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-muted-foreground dark:border-zinc-700">
              هنوز فرمی ساخته نشده است. با «ساخت فرم جدید» شروع کنید.
            </p>
          ) : (
            <div className="flex flex-col">
              {schemas.map((schema) => {
                const status = statusBadge(schema.status);
                const type = typeBadge(schema.formType);
                return (
                  <div
                    key={schema.id}
                    className="flex flex-wrap items-center gap-3 border-b border-zinc-200/70 py-3 last:border-b-0 dark:border-zinc-800"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {schema.title}
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge variant="secondary" className={status.className}>
                          {status.label}
                        </Badge>
                        <Badge variant="secondary" className={type.className}>
                          {type.label}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {persianNumber(schema.submissionCount)} پاسخ
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Link
                        href={`/form/builder/${schema.id}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        <PenLine className="size-4" aria-hidden="true" />
                        ویرایش
                      </Link>
                      <Link
                        href={`/form/results/${schema.id}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        <ListChecks className="size-4" aria-hidden="true" />
                        نتایج
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <CreateFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          setCreateOpen(false);
          void load();
        }}
      />
    </MicaWindow>
  );
}
