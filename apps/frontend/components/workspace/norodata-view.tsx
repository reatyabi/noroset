"use client";

import { useCallback, useEffect, useState } from "react";
import { Database } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError } from "@/lib/auth-client";
import {
  activateNoroData,
  listRecords,
  listTables,
  type NoroDataRecord,
  type NoroDataTable,
} from "@/lib/norodata-api";

export function NoroDataView() {
  const module = moduleBySlug("norodata");
  const [tables, setTables] = useState<NoroDataTable[]>([]);
  const [records, setRecords] = useState<Record<string, NoroDataRecord[]>>({});
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTables(await listTables());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت جداول.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openTable(id: string) {
    setActiveTable(id);
    if (records[id]) return;
    try {
      const r = await listRecords(id);
      setRecords((prev) => ({ ...prev, [id]: r }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت رکوردها.");
    }
  }

  async function upgrade() {
    setActivating(true);
    setError(null);
    try {
      await activateNoroData();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در فعال‌سازی NoroData.");
    } finally {
      setActivating(false);
    }
  }

  const shadow = tables.filter((t) => t.isShadow);

  return (
    <MicaWindow module={module}>
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>تلاش دوباره</Button>
          </div>
        )}

        {shadow.length > 0 && (
          <div className="rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
            <p className="text-sm leading-7">جداول سایه فقط‌خوانی هستند. برای ویرایش کامل، NoroData را فعال کنید.</p>
            <Button className="mt-2" loading={activating} onClick={() => void upgrade()}>ارتقا به NoroData برای ویرایش</Button>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-black"><Database className="size-4" /> جداول داده</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading ? (
                <Skeleton className="h-10 w-full rounded-lg" />
              ) : tables.length === 0 ? (
                <p className="text-sm leading-7 text-muted-foreground">هنوز جدولی ساخته نشده است.</p>
              ) : (
                tables.map((t) => (
                  <div key={t.id}>
                    <button
                      type="button"
                      onClick={() => void openTable(t.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 text-start text-sm hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800"
                    >
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{t.name}</span>
                      {t.isShadow ? (
                        <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">سایه</Badge>
                      ) : (
                        <Badge className="px-1.5 py-0.5 text-[11px]">فعال</Badge>
                      )}
                    </button>
                    {activeTable === t.id && (
                      <div className="mt-1 flex flex-col gap-1 ps-3">
                        {(records[t.id] ?? []).length === 0 ? (
                          <p className="text-xs text-muted-foreground">بدون رکورد</p>
                        ) : (
                          (records[t.id] ?? []).map((r) => (
                            <pre key={r.id} className="truncate rounded bg-slate-50 px-2 py-1 text-[11px] leading-5 text-zinc-600 dark:bg-zinc-950 dark:text-zinc-300">{JSON.stringify(r.data)}</pre>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="text-base font-black">راهنما</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-7 text-muted-foreground">
              جداول فعال قابلیت ویرایش کامل دارند. برای جداول سایه، از دکمه ارتقا استفاده کنید تا بدون جابه‌جایی داده، حالت فعال شود.
            </CardContent>
          </Card>
        </div>
      </div>
    </MicaWindow>
  );
}
