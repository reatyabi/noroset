"use client";

import { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet, FileText, Plus, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFormDialog } from "@/components/noroform/create-form-dialog";
import { FormStudio } from "@/components/noroform/form-studio";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError, readAuthSession } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import { listFormSchemas, type NoroFormSchema } from "@/lib/noroform-api";

export function NoroFormView() {
  // NOTE: deliberately not named `module` — the bare name shadows the CJS global.
  const currentModule = moduleBySlug("noroform");
  const tenantSlug = readAuthSession()?.tenantSlug ?? "";

  const [schemas, setSchemas] = useState<NoroFormSchema[]>([]);
  const [active, setActive] = useState<NoroFormSchema | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listFormSchemas();
      setSchemas(rows);
      setActive((prev) => rows.find((r) => r.id === prev?.id) ?? rows[0] ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت فرم‌ها.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Inline IIFE keeps the first fetch inside a callback, so the effect body
    // never calls setState synchronously.
    void (async () => {
      await load();
    })();
  }, [load]);

  return (
    <MicaWindow module={currentModule}>
      <div className="flex flex-col gap-4">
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

        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <SchemaSidebar
            schemas={schemas}
            activeId={active?.id ?? null}
            loading={loading}
            onSelect={setActive}
            onCreate={() => setCreateOpen(true)}
            onReload={() => void load()}
          />

          {!active ? (
            <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <FileText className="size-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm leading-7 text-muted-foreground">
                  هنوز فرمی ساخته نشده است. با «ساخت فرم جدید» شروع کنید.
                </p>
                <Button
                  className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus className="size-4" />
                  ساخت فرم جدید
                </Button>
              </CardContent>
            </Card>
          ) : (
            <FormStudio
              key={active.id}
              schema={active}
              tenantSlug={tenantSlug}
              onUpdated={(next) => {
                setActive(next);
                setSchemas((prev) => prev.map((s) => (s.id === next.id ? next : s)));
              }}
            />
          )}
        </div>

        <CreateFormDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={async (schema) => {
            setCreateOpen(false);
            setSchemas((prev) => [schema, ...prev]);
            setActive(schema);
            await load();
          }}
        />
      </div>
    </MicaWindow>
  );
}

function visibilityBadge(schema: NoroFormSchema) {
  if (schema.status === "DRAFT") {
    return { label: "پیش‌نویس", className: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300" };
  }
  return schema.visibility === "PUBLIC_N8L"
    ? {
        label: "عمومی در n8l",
        className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      }
    : { label: "داخلی", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" };
}

/** Sidebar: form list with status / visibility badges and submission counts. */
function SchemaSidebar({
  schemas,
  activeId,
  loading,
  onSelect,
  onCreate,
  onReload,
}: {
  schemas: NoroFormSchema[];
  activeId: string | null;
  loading: boolean;
  onSelect: (schema: NoroFormSchema) => void;
  onCreate: () => void;
  onReload: () => void;
}) {
  return (
    <Card className="win11-card h-fit border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base font-black">
          <span className="flex items-center gap-2">
            <FileSpreadsheet className="size-4" aria-hidden="true" />
            فرم‌های سازمانی
          </span>
          <Button variant="ghost" size="sm" onClick={onReload} aria-label="بازخوانی">
            <RefreshCw className="size-4" />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Button
          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          onClick={onCreate}
        >
          <Plus className="size-4" />
          ساخت فرم جدید
        </Button>

        {loading ? (
          <>
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </>
        ) : schemas.length === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">هنوز فرمی ساخته نشده است.</p>
        ) : (
          schemas.map((schema) => {
            const badge = visibilityBadge(schema);
            const isActive = schema.id === activeId;
            return (
              <button
                key={schema.id}
                type="button"
                onClick={() => onSelect(schema)}
                aria-current={isActive ? "true" : undefined}
                className={
                  "flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-start transition-colors " +
                  (isActive
                    ? "border-[#0b57d0]/50 bg-[#0b57d0]/10 dark:border-blue-500/40 dark:bg-blue-500/10"
                    : "border-zinc-200/60 bg-slate-50 hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800")
                }
              >
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {schema.title}
                </span>
                <span className="flex items-center gap-2">
                  <Badge variant="secondary" className={badge.className}>
                    {badge.label}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {persianNumber(schema.submissionCount)} پاسخ
                  </span>
                </span>
              </button>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
