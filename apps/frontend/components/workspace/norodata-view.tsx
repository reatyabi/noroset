"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Columns3, KanbanSquare, Plus, RefreshCw, ShieldCheck, Sparkles, Table2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { CreateTableDialog } from "@/components/norodata/create-table-dialog";
import { RecordDetailDrawer } from "@/components/norodata/record-detail-drawer";
import { MicaWindow } from "@/components/workspace/mica-window";
import { useRealtimeSubscription } from "@/components/workspace/realtime-provider";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import { numberToPersianWords } from "@/lib/number-to-persian-words";
import {
  COLUMN_TYPES,
  COLUMN_TYPE_LABELS,
  DOMAIN_CATEGORIES,
  DOMAIN_LABELS,
  SENSITIVITY_BADGE_CLASS,
  SENSITIVITY_LABELS,
  SENSITIVITY_LEVELS,
  activateNoroData,
  aiCleanseTable,
  aiQueryTable,
  createFormFromTable,
  createRecord,
  deleteRecord,
  exportTableCsv,
  importTableCsv,
  listRecords,
  listTableTemplates,
  listTables,
  syncTableAi,
  updateRecord,
  updateTable,
  type AiQueryResult,
  type DomainCategory,
  type NoroDataColumn,
  type NoroDataRecord,
  type NoroDataTable,
  type SensitivityLevel,
  type TableTemplatesResult,
} from "@/lib/norodata-api";

type StudioView = "grid" | "kanban" | "ai" | "columns";

const VIEW_LABELS: Array<{ key: StudioView; label: string; icon: typeof Table2 }> = [
  { key: "grid", label: "شبکه داده", icon: Table2 },
  { key: "kanban", label: "کانبان", icon: KanbanSquare },
  { key: "ai", label: "طبقه‌بندی و مصرف AI", icon: ShieldCheck },
  { key: "columns", label: "طراحی ستون‌ها", icon: Columns3 },
];

/** Persian Toman words for the summary footer (`currency_irr` totals). */
function tomanWords(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `${numberToPersianWords(Math.round(value))} تومان`;
}


/**
 * NoroData Studio (Vertical Slice 6B) — classification-aware table manager
 * with Grid / Kanban / AI & Classification / Column-design views.
 */
export function NoroDataView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tables, setTables] = useState<NoroDataTable[]>([]);
  const [templates, setTemplates] = useState<TableTemplatesResult | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [table, setTable] = useState<NoroDataTable | null>(null);
  const [records, setRecords] = useState<NoroDataRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [busy, setBusy] = useState(false);

  const view = (searchParams.get("view") as StudioView | null) ?? "grid";
  const density = view === "grid" ? "compact" : "comfortable";

  const [createOpen, setCreateOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [aiResult, setAiResult] = useState<AiQueryResult | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<NoroDataRecord | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const shadowCount = useMemo(() => tables.filter((t) => t.isShadow).length, [tables]);
  const grouped = useMemo(() => {
    const map = new Map<DomainCategory, NoroDataTable[]>();
    for (const item of tables) {
      map.set(item.domainCategory, [...(map.get(item.domainCategory) ?? []), item]);
    }
    return [...map.entries()];
  }, [tables]);

  function setView(next: StudioView) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", next);
    router.replace(`/data?${params.toString()}`);
  }

  const load = useCallback(async (preferredId?: string) => {
    const [rows, templateResult] = await Promise.all([listTables(), listTableTemplates()]);
    setTables(rows);
    setTemplates(templateResult);
    setActiveId((prev) => preferredId ?? rows.find((r) => r.id === prev)?.id ?? rows[0]?.id ?? null);
  }, []);

  const loadRecords = useCallback(async (tableId: string) => {
    setTableLoading(true);
    try {
      const result = await listRecords(tableId);
      setRecords(result.records);
      setTable({
        id: result.table.id,
        name: result.table.name,
        columns: result.table.columns,
        columnsSchema: result.table.columns,
        viewsConfig: [],
        isShadow: result.table.isShadow,
        visibilityScope: "*",
        createdAt: "",
        sensitivityLevel: result.table.sensitivityLevel,
        domainCategory: result.table.domainCategory,
        aiIndexEnabled: result.table.aiIndexEnabled,
        aiContextNote: result.table.aiContextNote,
        aiReady: result.table.aiReady,
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت رکوردها.");
      setRecords([]);
      setTable(null);
    } finally {
      setTableLoading(false);
    }
  }, []);

  // Inline IIFE keeps the fetch inside a callback so the effect body never calls
  // setState synchronously (`react-hooks/set-state-in-effect`).
  useEffect(() => {
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        await load();
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "خطا در دریافت جداول.");
      } finally {
        setLoading(false);
      }
    })();
  }, [load]);

  useEffect(() => {
    const tableId = activeId;
    if (!tableId) return;
    void (async () => {
      await loadRecords(tableId);
    })();
  }, [activeId, loadRecords]);

  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      await load();
      if (activeId) await loadRecords(activeId);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در بازخوانی داده‌ها.");
    } finally {
      setBusy(false);
    }
  }

  async function upgrade() {
    setActivating(true);
    setError(null);
    try {
      await activateNoroData();
      setNotice("NoroData فعال شد؛ همه جداول سایه اکنون قابل ویرایش هستند.");
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در فعال‌سازی NoroData.");
    } finally {
      setActivating(false);
    }
  }

  // Live SSE invalidations: repaint tables/records instantly when a record is
  // created or mutated (a background agent or webhook writing to a table).
  useRealtimeSubscription("NORODATA", () => {
    void refresh();
  });


  return (
    <MicaWindow>
      <div className="flex flex-col gap-4" data-density={density}>
        {error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void refresh()}>
              تلاش دوباره
            </Button>
          </div>
        )}

        {notice && (
          <div className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
            {notice}
          </div>
        )}

        {shadowCount > 0 && (
          <div className="rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
            <p className="text-sm leading-7">
              {persianNumber(shadowCount)} جدول سایه فقط‌خوانی است. برای ویرایش کامل، NoroData را فعال کنید.
            </p>
            <Button className="mt-2" loading={activating} onClick={() => void upgrade()}>
              ارتقا به NoroData برای ویرایش
            </Button>
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <TableSidebar
              grouped={grouped}
              activeId={activeId}
              onSelect={setActiveId}
              onCreate={() => setCreateOpen(true)}
              onReload={() => void refresh()}
            />
            <div className="flex flex-col gap-4">
              <ViewTabs view={view} onView={setView} />
              {activeId && table ? (
                <StudioPanel
                  key={table.id}
                  view={view}
                  table={table}
                  tables={tables}
                  records={records}
                  loading={tableLoading}
                  busy={busy}
                  question={question}
                  aiResult={aiResult}
                  onQuestion={setQuestion}
                  onAiResult={setAiResult}
                  onRecordsChanged={async () => {
                    await loadRecords(table.id);
                    await load(table.id);
                  }}
                  onOpenRecord={(record) => {
                    setSelectedRecord(record);
                    setDrawerOpen(true);
                  }}
                  onTableChanged={setTable}
                  setBusy={setBusy}
                  setError={setError}
                  setNotice={setNotice}
                />
              ) : (
                <EmptyState onCreate={() => setCreateOpen(true)} />
              )}
            </div>
          </div>
        )}
      </div>

      <CreateTableDialog
        open={createOpen}
        templates={templates}
        onClose={() => setCreateOpen(false)}
        onCreated={async (id) => {
          setNotice("جدول طبقه‌بندی‌شده ساخته شد.");
          setActiveId(id);
          await load(id);
        }}
      />

      <RecordDetailDrawer
        open={drawerOpen}
        table={table}
        record={selectedRecord}
        tables={tables}
        onClose={() => setDrawerOpen(false)}
        onLinksChanged={async () => {
          if (table) await loadRecords(table.id);
        }}
      />
    </MicaWindow>
  );
}

/** Sidebar: tables grouped by `domainCategory` with classification badges. */
function TableSidebar({
  grouped,
  activeId,
  onSelect,
  onCreate,
  onReload,
}: {
  grouped: Array<[DomainCategory, NoroDataTable[]]>;
  activeId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onReload: () => void;
}) {
  return (
    <Card className="win11-card h-fit border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base font-black">
          <span>جداول طبقه‌بندی‌شده</span>
          <Button variant="ghost" size="sm" onClick={onReload} aria-label="بازخوانی">
            <RefreshCw className="size-4" />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button
          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          onClick={onCreate}
        >
          <Plus className="size-4" />
          ساخت جدول طبقه‌بندی‌شده
        </Button>

        {grouped.length === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">هنوز جدولی ساخته نشده است.</p>
        ) : (
          grouped.map(([domain, items]) => (
            <div key={domain} className="flex flex-col gap-1.5">
              <p className="text-[11px] font-black text-muted-foreground">{DOMAIN_LABELS[domain]}</p>
              {items.map((item) => {
                const isActive = item.id === activeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    aria-current={isActive ? "true" : undefined}
                    className={
                      "flex flex-col gap-1 rounded-lg border px-3 py-2 text-start transition-colors " +
                      (isActive
                        ? "border-[#0b57d0]/50 bg-[#0b57d0]/10 dark:border-blue-500/40 dark:bg-blue-500/10"
                        : "border-zinc-200/60 bg-slate-50 hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800")
                    }
                  >
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.name}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge className={SENSITIVITY_BADGE_CLASS[item.sensitivityLevel]}>
                        {SENSITIVITY_LABELS[item.sensitivityLevel]}
                      </Badge>
                      {item.aiReady && (
                        <Badge className="ai-pill-badge gap-1 border px-1.5 py-0.5 text-[11px]">
                          <Sparkles className="size-3" aria-hidden="true" />
                          AI-Ready
                        </Badge>
                      )}
                      {item.isShadow && (
                        <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
                          سایه
                        </Badge>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/** URL-synchronized view switcher (`?view=grid|kanban|ai|columns`). */
function ViewTabs({ view, onView }: { view: StudioView; onView: (view: StudioView) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="نمای استودیو نورودیتا">
      {VIEW_LABELS.map(({ key, label, icon: Icon }) => (
        <Button
          key={key}
          type="button"
          role="tab"
          aria-selected={view === key}
          variant={view === key ? "default" : "outline"}
          size="sm"
          className={
            view === key
              ? "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              : undefined
          }
          onClick={() => onView(key)}
        >
          <Icon className="size-4" aria-hidden="true" />
          {label}
        </Button>
      ))}
    </div>
  );
}

/** `empty` state (DS §7): clear Persian message + manual-create CTA. */
function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <Table2 className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm leading-7 text-muted-foreground">
          هنوز جدولی ساخته نشده است. با «ساخت جدول طبقه‌بندی‌شده» شروع کنید.
        </p>
        <Button
          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          onClick={onCreate}
        >
          <Plus className="size-4" />
          ساخت جدول طبقه‌بندی‌شده
        </Button>
      </CardContent>
    </Card>
  );
}

/** Routes the active view to its body, sharing one set of record callbacks. */
function StudioPanel(props: {
  view: StudioView;
  table: NoroDataTable;
  tables: NoroDataTable[];
  records: NoroDataRecord[];
  loading: boolean;
  busy: boolean;
  question: string;
  aiResult: AiQueryResult | null;
  onQuestion: (value: string) => void;
  onAiResult: (result: AiQueryResult | null) => void;
  onRecordsChanged: () => void | Promise<void>;
  onOpenRecord: (record: NoroDataRecord) => void;
  onTableChanged: (table: NoroDataTable) => void;
  setBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
}) {
  const { view } = props;

  if (view === "kanban") return <KanbanView {...props} />;
  if (view === "ai") return <AiClassificationView {...props} />;
  if (view === "columns") return <ColumnDesignView {...props} />;
  return <GridView {...props} />;
}

/** Grid view — inline CRUD, AI query bar, cleanse, CSV, summary footer. */
function GridView({
  table,
  records,
  loading,
  busy,
  question,
  aiResult,
  onQuestion,
  onAiResult,
  onRecordsChanged,
  onOpenRecord,
  setBusy,
  setError,
  setNotice,
}: Parameters<typeof StudioPanel>[0]) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  const numericTotals = useMemo(() => {
    const totals: Record<string, { sum: number; avg: number; count: number }> = {};
    for (const record of records) {
      for (const column of table.columns) {
        if (column.type !== "number" && column.type !== "currency_irr" && column.type !== "formula") {
          continue;
        }
        const raw = Number(record.data[column.key]);
        if (!Number.isFinite(raw)) continue;
        const bucket = totals[column.key] ?? { sum: 0, avg: 0, count: 0 };
        bucket.sum += raw;
        bucket.count += 1;
        bucket.avg = bucket.sum / bucket.count;
        totals[column.key] = bucket;
      }
    }
    return totals;
  }, [records, table.columns]);

  async function submitDraft() {
    const payload: Record<string, unknown> = {};
    for (const column of table.columns) {
      const raw = draft[column.key];
      if (raw === undefined || raw === "") continue;
      payload[column.key] =
        column.type === "number" || column.type === "currency_irr" || column.type === "formula"
          ? Number(raw.replace(/[,\s]/g, ""))
          : raw;
    }
    if (Object.keys(payload).length === 0) {
      setError("برای ثبت رکورد، حداقل یک مقدار وارد کنید.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await (editingId ? updateRecord(editingId, payload) : createRecord(table.id, payload));
      setDraft({});
      setEditingId(null);
      setNotice(editingId ? "رکورد به‌روزرسانی شد." : "رکورد ثبت و در حافظه هوش مصنوعی همگام شد.");
      await onRecordsChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ثبت رکورد با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function runQuery() {
    if (question.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      onAiResult(await aiQueryTable(question.trim(), table.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "پرسش هوشمند با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function runCleanse() {
    setBusy(true);
    setError(null);
    try {
      const result = await aiCleanseTable(table.id);
      setNotice(
        `پاک‌سازی انجام شد: ${persianNumber(result.changedRecords)} رکورد و ${persianNumber(
          result.changedFields,
        )} مقدار اصلاح شد (${persianNumber(result.charged)} اعتبار ۱x).`,
      );
      await onRecordsChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "پاک‌سازی داده با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function runExport() {
    setBusy(true);
    setError(null);
    try {
      const result = await exportTableCsv(table.id);
      // UTF-8 BOM so Excel renders Persian correctly (the server prepends it too).
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${result.fileName}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(`${persianNumber(result.rowCount)} رکورد در فایل CSV خروجی ذخیره شد.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خروجی CSV با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function runImport(file: File) {
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const result = await importTableCsv(table.id, text);
      setNotice(`${persianNumber(result.imported)} رکورد درون‌ریزی شد.`);
      await onRecordsChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "درون‌ریزی CSV با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function removeRecord(recordId: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteRecord(recordId);
      setNotice("رکورد حذف و از حافظه هوش مصنوعی پاک شد.");
      await onRecordsChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "حذف رکورد با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader className="gap-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
          <span>{table.name}</span>
          <Badge className={SENSITIVITY_BADGE_CLASS[table.sensitivityLevel]}>
            {SENSITIVITY_LABELS[table.sensitivityLevel]}
          </Badge>
          <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">
            {DOMAIN_LABELS[table.domainCategory]}
          </Badge>
          {table.aiReady && (
            <Badge className="ai-pill-badge gap-1 border px-1.5 py-0.5 text-[11px]">
              <Sparkles className="size-3" aria-hidden="true" />
              AI-Ready
            </Badge>
          )}
        </CardTitle>

        {/* Natural-language AI query bar (`1x`) + tooling. */}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={question}
            onChange={(e) => onQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runQuery();
            }}
            placeholder="پرسش هوشمند: بیشتر از ۱۰۰۰ یا جمع مبلغ…"
            className="min-w-52 flex-1"
          />
          <Button variant="outline" size="sm" loading={busy} onClick={() => void runQuery()}>
            <Sparkles className="size-4" aria-hidden="true" />
            پرسش ۱x
          </Button>
          <Button variant="outline" size="sm" loading={busy} onClick={() => void runCleanse()}>
            AI Cleanse ۱x
          </Button>
          <Button variant="outline" size="sm" loading={busy} onClick={() => void runExport()}>
            خروجی CSV
          </Button>
          <label className="inline-flex h-8 cursor-pointer items-center rounded-md border border-zinc-200 px-2.5 text-xs dark:border-zinc-800">
            درون‌ریزی CSV
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runImport(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {aiResult && (
          <div className="rounded-lg border border-zinc-200/70 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
            <p className="text-sm leading-7 text-zinc-800 dark:text-zinc-200">{aiResult.answer}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                {persianNumber(aiResult.matches.length)} رکورد مطابق · سطح دسترسی{" "}
                {SENSITIVITY_LABELS[aiResult.clearance]}
              </span>
            </p>
          </div>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {/* Inline record add / edit */}
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-zinc-200/70 bg-slate-50 p-2.5 dark:border-zinc-800/80 dark:bg-zinc-950/90">
          {table.columns.map((column) => (
            <label key={column.key} className="flex flex-col gap-1 text-[11px] font-bold">
              {column.label}
              <Input
                value={draft[column.key] ?? ""}
                onChange={(e) => setDraft((prev) => ({ ...prev, [column.key]: e.target.value }))}
                placeholder={column.placeholder ?? ""}
                className="h-8 w-36 text-xs"
              />
            </label>
          ))}
          <Button
            size="sm"
            loading={busy}
            className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
            onClick={() => void submitDraft()}
          >
            <Plus className="size-4" />
            {editingId ? "ذخیره ویرایش" : "افزودن رکورد"}
          </Button>
          {editingId && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditingId(null);
                setDraft({});
              }}
            >
              انصراف
            </Button>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-full rounded-md" />
            <Skeleton className="h-8 w-full rounded-md" />
          </div>
        ) : records.length === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">هنوز رکوردی ثبت نشده است.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-zinc-950/90">
                  {table.columns.map((column) => (
                    <th
                      key={column.key}
                      className="border-b border-zinc-200/70 px-2 py-1.5 text-start font-black dark:border-zinc-800/80"
                    >
                      {column.label}
                    </th>
                  ))}
                  <th className="border-b border-zinc-200/70 px-2 py-1.5 text-start font-black dark:border-zinc-800/80">
                    عملیات
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50 dark:hover:bg-zinc-950/70">
                    {table.columns.map((column) => {
                      const value = record.data[column.key];
                      const numeric =
                        column.type === "currency_irr" ||
                        column.type === "number" ||
                        column.type === "formula";
                      return (
                        <td
                          key={column.key}
                          className="border-b border-zinc-200/50 px-2 py-1 dark:border-zinc-800/60"
                        >
                          {value === undefined || value === null || value === "" ? (
                            <span className="text-muted-foreground">—</span>
                          ) : numeric ? (
                            <bdi dir="ltr" className="font-mono tabular-nums">
                              {persianNumber(Number(value))}
                            </bdi>
                          ) : (
                            String(value)
                          )}
                        </td>
                      );
                    })}
                    <td className="border-b border-zinc-200/50 px-2 py-1 dark:border-zinc-800/60">
                      <span className="flex flex-wrap items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onOpenRecord(record)}>
                          جزئیات
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-700 dark:text-rose-300"
                          onClick={() => void removeRecord(record.id)}
                        >
                          حذف
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Summary footer: جمع کل / میانگین (`tabular-nums` + Toman words). */}
        <div className="rounded-lg border border-zinc-200/70 bg-slate-50 p-3 text-xs dark:border-zinc-800/80 dark:bg-zinc-950/90">
          <p className="mb-1.5 font-black">جمع‌بندی زنده</p>
          {Object.keys(numericTotals).length === 0 ? (
            <p className="text-muted-foreground">ستون عددی برای محاسبه وجود ندارد.</p>
          ) : (
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
              {Object.entries(numericTotals).map(([key, bucket]) => {
                const column = table.columns.find((c) => c.key === key);
                return (
                  <li key={key} className="tabular-nums">
                    <span className="font-bold">{column?.label ?? key}:</span> جمع کل{" "}
                    <bdi dir="ltr" className="font-mono">
                      {persianNumber(Math.round(bucket.sum))}
                    </bdi>
                    {column?.type === "currency_irr" && ` (${tomanWords(bucket.sum)})`} · میانگین{" "}
                    <bdi dir="ltr" className="font-mono">
                      {persianNumber(Math.round(bucket.avg))}
                    </bdi>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * "طبقه‌بندی و مصرف AI" — classification editor, `ON_MUTATE` agent binding,
 * instant AI-memory sync, and one-click NoroForm creation.
 */
function AiClassificationView({
  table,
  busy,
  onTableChanged,
  setBusy,
  setError,
  setNotice,
}: Parameters<typeof StudioPanel>[0]) {
  const [sensitivityLevel, setSensitivityLevel] = useState<SensitivityLevel>(table.sensitivityLevel);
  const [domainCategory, setDomainCategory] = useState<DomainCategory>(table.domainCategory);
  const [aiIndexEnabled, setAiIndexEnabled] = useState(table.aiIndexEnabled);
  const [aiContextNote, setAiContextNote] = useState(table.aiContextNote);
  const [agentMembershipId, setAgentMembershipId] = useState("");
  const [indexed, setIndexed] = useState<number | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await updateTable(table.id, {
        sensitivityLevel,
        domainCategory,
        aiIndexEnabled,
        aiContextNote,
        onMutateAgentMembershipId: agentMembershipId || null,
      });
      onTableChanged({
        ...table,
        sensitivityLevel,
        domainCategory,
        aiIndexEnabled,
        aiContextNote,
        aiReady: aiIndexEnabled,
      });
      setNotice("طبقه‌بندی و اتصال ایجنت ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیره طبقه‌بندی با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setError(null);
    try {
      const result = await syncTableAi(table.id);
      setIndexed(result.indexed);
      setNotice(
        result.removed
          ? "ایندکس هوش مصنوعی این جدول پاک شد (aiIndexEnabled خاموش است)."
          : `${persianNumber(result.indexed)} رکورد با حافظه هوش مصنوعی همگام شد.`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "همگام‌سازی با حافظه هوش مصنوعی با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  async function createForm() {
    setBusy(true);
    setError(null);
    try {
      const result = await createFormFromTable(table.id, `فرم ورودی ${table.name}`);
      setNotice(
        `فرم «${result.title}» با ${persianNumber(result.fieldCount)} فیلد ساخته و به جدول متصل شد.`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ساخت فرم ورودی با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="text-base font-black">طبقه‌بندی سازمانی و مصرف هوش مصنوعی</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-bold">
            سطح طبقه‌بندی (sensitivityLevel)
            <select
              value={sensitivityLevel}
              onChange={(e) => setSensitivityLevel(e.target.value as SensitivityLevel)}
              className="h-10 rounded-md border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              {SENSITIVITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {SENSITIVITY_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold">
            حوزه سازمانی (domainCategory)
            <select
              value={domainCategory}
              onChange={(e) => setDomainCategory(e.target.value as DomainCategory)}
              className="h-10 rounded-md border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              {DOMAIN_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {DOMAIN_LABELS[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={aiIndexEnabled}
              onChange={(e) => setAiIndexEnabled(e.target.checked)}
              className="size-4"
            />
            ایندکس هوش مصنوعی (aiIndexEnabled)
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold">
            اتصال ایجنت روی رویداد ON_MUTATE
            <Input
              value={agentMembershipId}
              onChange={(e) => setAgentMembershipId(e.target.value)}
              placeholder="agent membership id"
              className="font-mono text-xs"
              dir="ltr"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
            راهنمای تفسیر برای ایجنت‌ها (aiContextNote)
            <Textarea
              value={aiContextNote}
              onChange={(e) => setAiContextNote(e.target.value)}
              rows={3}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            loading={busy}
            className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
            onClick={() => void save()}
          >
            ذخیره طبقه‌بندی
          </Button>
          <Button variant="outline" loading={busy} onClick={() => void syncNow()}>
            <Sparkles className="size-4" aria-hidden="true" />
            همگام‌سازی فوری با حافظه هوش مصنوعی
          </Button>
          <Button variant="outline" loading={busy} onClick={() => void createForm()}>
            + ساخت فرم ورودی (NoroForm) از این جدول
          </Button>
        </div>

        {indexed !== null && (
          <p className="text-xs leading-6 text-muted-foreground tabular-nums">
            آخرین همگام‌سازی: {persianNumber(indexed)} رکورد در ai_knowledge_chunks
          </p>
        )}

        <div className="rounded-lg border border-zinc-200/70 bg-slate-50 p-3 text-xs leading-6 text-muted-foreground dark:border-zinc-800/80 dark:bg-zinc-950/90">
          هر رکورد جدول‌های فعال با عنوان{" "}
          <bdi dir="ltr" className="font-mono">
            source_doc_title = &quot;NoroData:&lt;tableName&gt;#&lt;recordId&gt;&quot;
          </bdi>{" "}
          و سطح{" "}
          <bdi dir="ltr" className="font-mono">
            visibility_scope = SENSITIVITY:{sensitivityLevel}
          </bdi>{" "}
          در <bdi dir="ltr" className="font-mono">ai_knowledge_chunks</bdi> ذخیره می‌شود و تنها برای
          کاربران با سطح دسترسی کافی قابل بازیابی است.
        </div>
      </CardContent>
    </Card>
  );
}

/** "طراحی ستون‌ها" — column inventory editor for the active table. */
function ColumnDesignView({
  table,
  busy,
  setBusy,
  setError,
  setNotice,
}: Parameters<typeof StudioPanel>[0]) {
  const [columns, setColumns] = useState<NoroDataColumn[]>(table.columns);

  async function persist() {
    setBusy(true);
    setError(null);
    try {
      await updateTable(table.id, { columns });
      setNotice("ساختار ستون‌های جدول ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیره ستون‌ها با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="text-base font-black">طراحی ستون‌ها</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {columns.length === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">ستونی تعریف نشده است.</p>
        ) : (
          columns.map((column, index) => (
            <div
              key={column.key}
              className="grid gap-2 rounded-lg border border-zinc-200/70 bg-slate-50 p-2.5 dark:border-zinc-800/80 dark:bg-zinc-950/90 sm:grid-cols-3"
            >
              <label className="flex flex-col gap-1 text-[11px] font-bold">
                برچسب
                <Input
                  value={column.label}
                  onChange={(e) =>
                    setColumns((prev) =>
                      prev.map((c, i) => (i === index ? { ...c, label: e.target.value } : c)),
                    )
                  }
                  className="h-8 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-bold">
                نوع داده
                <select
                  value={column.type}
                  onChange={(e) =>
                    setColumns((prev) =>
                      prev.map((c, i) =>
                        i === index ? { ...c, type: e.target.value as NoroDataColumn["type"] } : c,
                      ),
                    )
                  }
                  className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {COLUMN_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {COLUMN_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-bold">
                فرمول / گزینه‌ها
                <Input
                  value={column.formula ?? (column.options ?? []).join("|")}
                  onChange={(e) => {
                    const value = e.target.value;
                    setColumns((prev) =>
                      prev.map((c, i) => {
                        if (i !== index) return c;
                        return c.type === "formula"
                          ? { ...c, formula: value }
                          : { ...c, options: value.split("|").map((v) => v.trim()).filter(Boolean) };
                      }),
                    );
                  }}
                  placeholder={column.type === "formula" ? "colA * colB" : "گزینه۱|گزینه۲"}
                  className="h-8 text-xs"
                />
              </label>
              <p className="text-[10px] text-muted-foreground sm:col-span-3">
                کلید فنی:{" "}
                <bdi dir="ltr" className="font-mono">
                  {column.key}
                </bdi>
              </p>
            </div>
          ))
        )}

        <Button
          loading={busy}
          className="self-start bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
          onClick={() => void persist()}
        >
          ذخیره ساختار ستون‌ها
        </Button>
      </CardContent>
    </Card>
  );
}

function KanbanView({
  table,
  records,
  loading,
  busy,
  onRecordsChanged,
  onOpenRecord,
  setBusy,
  setError,
  setNotice,
}: Parameters<typeof StudioPanel>[0]) {
  const selectColumns = table.columns.filter(
    (column) => column.type === "select" && (column.options?.length ?? 0) > 0,
  );
  const [groupKey, setGroupKey] = useState(selectColumns[0]?.key ?? "");
  const column = selectColumns.find((c) => c.key === groupKey) ?? selectColumns[0] ?? null;

  const board = useMemo(() => {
    if (!column) return [];
    const key = column.key;
    const options = column.options ?? [];
    return options.map((option) => ({
      option,
      items: records.filter((record) => String(record.data[key] ?? "") === option),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupKey, records]);

  async function move(record: NoroDataRecord, nextStage: string) {
    if (!column) return;
    setBusy(true);
    setError(null);
    try {
      await updateRecord(record.id, { ...record.data, [column.key]: nextStage });
      setNotice(`مرحله رکورد به «${nextStage}» تغییر کرد.`);
      await onRecordsChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "جابه‌جایی مرحله با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  if (!column) {
    return (
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardContent className="py-10 text-center text-sm leading-7 text-muted-foreground">
          برای نمای کانبان، جدول باید یک ستون «انتخابی» با گزینه‌های وضعیت داشته باشد.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
          <span>کانبان بر پایه</span>
          <select
            value={groupKey}
            onChange={(e) => setGroupKey(e.target.value)}
            className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
          >
            {selectColumns.map((candidate) => (
              <option key={candidate.key} value={candidate.key}>
                {candidate.label}
              </option>
            ))}
          </select>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-32 w-full rounded-lg" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {board.map(({ option, items }) => (
              <div
                key={option}
                className="flex flex-col gap-2 rounded-lg border border-zinc-200/70 bg-slate-50 p-2.5 dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <p className="flex items-center justify-between text-xs font-black">
                  <span>{option}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {persianNumber(items.length)}
                  </span>
                </p>
                {items.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">خالی</p>
                ) : (
                  items.map((record) => (
                    <div
                      key={record.id}
                      className="flex flex-col gap-1.5 rounded-md border border-zinc-200/60 bg-white p-2 text-xs dark:border-zinc-800/80 dark:bg-zinc-900"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenRecord(record)}
                        className="text-start font-semibold text-zinc-900 dark:text-zinc-100"
                      >
                        {String(record.data[table.columns[0]?.key ?? ""] ?? record.id.slice(0, 8))}
                      </button>
                      <select
                        value={option}
                        disabled={busy}
                        onChange={(e) => void move(record, e.target.value)}
                        className="h-7 rounded border border-zinc-200 bg-white px-1.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-950"
                      >
                        {(column.options ?? []).map((candidate) => (
                          <option key={candidate} value={candidate}>
                            {candidate}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

