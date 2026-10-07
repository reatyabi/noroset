"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { FileText, PenLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NoroFormHeader } from "@/components/noroform/noroform-header";
import { MicaWindow } from "@/components/workspace/mica-window";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  getFormSchema,
  listFormResults,
  type FormResultsPage,
  type NoroFormSchema,
} from "@/lib/noroform-api";

/** NoroForm results surface — `/form/results/[id]`. */
export default function FormResultsPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [schema, setSchema] = useState<NoroFormSchema | null>(null);
  const [results, setResults] = useState<FormResultsPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getFormSchema(id), listFormResults(id)])
      .then(([s, r]) => {
        if (!cancelled) {
          setSchema(s);
          setResults(r);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "خطا در دریافت نتایج.");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <MicaWindow>
      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => window.location.reload()}>
            تلاش دوباره
          </Button>
        </div>
      )}

      <NoroFormHeader
        title={
          <>
            <FileText className="size-5 text-purple-600" aria-hidden="true" />
            نتایج فرم {schema ? `«${schema.title}»` : ""}
          </>
        }
        actions={
          <>
            {schema ? (
              <Link
                href={`/form/builder/${id}`}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <PenLine className="size-4" aria-hidden="true" />
                طراحی فرم
              </Link>
            ) : null}
            <Link
              href="/form"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <FileText className="size-4" aria-hidden="true" />
              همهٔ فرم‌ها
            </Link>
          </>
        }
      />

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardContent className="flex flex-col gap-2 pt-5">
          {!schema || !results ? (
            <>
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </>
          ) : results.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-muted-foreground dark:border-zinc-700">
              هنوز رکوردی برای این فرم ثبت نشده است.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200/70 text-start dark:border-zinc-800">
                    {schema.fieldsSchema.map((field) => (
                      <th
                        key={field.name}
                        className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-zinc-500 dark:text-zinc-400"
                      >
                        {field.label}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      تاریخ ثبت
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {results.items.map((row) => (
                    <tr key={row.id} className="border-b border-zinc-200/60 last:border-b-0 dark:border-zinc-800">
                      {schema.fieldsSchema.map((field) => (
                        <td key={field.name} className="px-3 py-2 align-top tabular-nums">
                          {String(row.data[field.name] ?? "—")}
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">
                        <bdi dir="ltr" className="font-mono text-[11px]">
                          {row.createdAt.slice(0, 16).replace("T", " ")}
                        </bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {results && results.total > 0 && (
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {persianNumber(results.total)} رکورد
            </p>
          )}
        </CardContent>
      </Card>
    </MicaWindow>
  );
}
