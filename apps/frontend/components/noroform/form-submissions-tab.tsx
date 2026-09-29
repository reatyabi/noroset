"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, FolderOpen, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/auth-client";
import { persianNumber, receiptTimestamp } from "@/lib/noroform-format";
import {
  listSubmissions,
  type FormSubmissionRow,
  type NoroFormSchema,
  type SubmissionsPage,
} from "@/lib/noroform-api";

/**
 * Tab 3: received answers for the selected form, with the digital tracking code,
 * Jalali timestamp, field values and shortcuts to the `.norodata` file in
 * NoroFile (read-only) and NoroData (full editor).
 */
export function FormSubmissionsTab({ schema }: { schema: NoroFormSchema }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SubmissionsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError(null);
    try {
      setData(await listSubmissions(schema.id, { page: nextPage, limit: 25 }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت پاسخ‌ها.");
    } finally {
      setLoading(false);
    }
  }, [schema.id]);

  useEffect(() => {
    // Inline IIFE keeps the initial fetch inside a callback, so the effect body
    // never calls setState synchronously.
    void (async () => {
      await load(page);
    })();
  }, [load, page]);

  const labelOf = (name: string) =>
    schema.fieldsSchema.find((f) => f.name === name)?.label ?? name;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {data
            ? `نمایش ${persianNumber(data.items.length)} از ${persianNumber(data.total)} پاسخ`
            : "—"}
        </p>
        <div className="flex items-center gap-2">
          {schema.linkedTableId && (
            <>
              <a
                href="/norofile"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 px-3 text-xs font-semibold hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
              >
                <FolderOpen className="size-3.5" />
                مشاهده در نوروفایل
              </a>
              <a
                href="/norodata"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 px-3 text-xs font-semibold hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800"
              >
                <Database className="size-3.5" />
                ویرایش در نورودیتا
              </a>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => void load(page)} aria-label="بازخوانی">
            <RefreshCw className="size-4" />
          </Button>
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

      {loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardContent className="py-8 text-center text-sm leading-7 text-muted-foreground">
            هنوز پاسخی برای این فرم ثبت نشده است.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {data.items.map((row) => (
            <SubmissionRowCard
              key={row.id}
              row={row}
              labelOf={labelOf}
              isShadow={schema.linkedTableIsShadow !== false}
            />
          ))}
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => {
              const next = page - 1;
              setPage(next);
              void load(next);
            }}
          >
            قبلی
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">
            صفحه {persianNumber(page)} از {persianNumber(data.totalPages)}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= data.totalPages}
            onClick={() => {
              const next = page + 1;
              setPage(next);
              void load(next);
            }}
          >
            بعدی
          </Button>
        </div>
      )}
    </div>
  );
}

/** One received answer, keyed by its derived digital tracking code. */
function SubmissionRowCard({
  row,
  labelOf,
  isShadow,
}: {
  row: FormSubmissionRow;
  labelOf: (name: string) => string;
  isShadow: boolean;
}) {
  const entries = Object.entries(row.payload ?? {});

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="font-mono text-xs">
          <bdi dir="ltr">{row.trackingCode}</bdi>
        </CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="bg-zinc-500/15 text-[11px] dark:text-zinc-300">
            {row.captureChannel}
          </Badge>
          {isShadow && (
            <Badge
              variant="secondary"
              className="bg-amber-500/15 text-[11px] text-amber-700 dark:text-amber-300"
            >
              سایه — فقط‌خوانی
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className="text-[11px] tabular-nums text-muted-foreground">
          {receiptTimestamp(row.submittedAt)}
        </p>
        <dl className="grid gap-1.5 text-xs sm:grid-cols-2">
          {entries.map(([name, value]) => (
            <div key={name} className="flex items-baseline gap-1.5">
              <dt className="shrink-0 text-muted-foreground">{labelOf(name)}:</dt>
              <dd className="truncate font-semibold tabular-nums">{displayValue(value)}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function displayValue(value: unknown): string {
  if (value === true || value === "true") return "بله";
  if (value === false || value === "false" || value === "" || value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
