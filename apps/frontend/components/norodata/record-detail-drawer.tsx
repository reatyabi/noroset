"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  COLUMN_TYPE_LABELS,
  LINK_TYPE_LABELS,
  SENSITIVITY_BADGE_CLASS,
  SENSITIVITY_LABELS,
  addRecordLink,
  listRecordLinks,
  type NoroDataRecord,
  type NoroDataTable,
  type RecordLink,
} from "@/lib/norodata-api";

function isNumericColumn(type: NoroDataTable["columns"][number]["type"]): boolean {
  return type === "number" || type === "currency_irr" || type === "formula";
}

/**
 * Row Detail Drawer — read-only record view plus cross-table record links
 * (`norodata_records.data.__links`). Links pointing at tables above the
 * caller's clearance are filtered out server-side.
 */
export function RecordDetailDrawer({
  open,
  table,
  record,
  tables,
  onClose,
  onLinksChanged,
}: {
  open: boolean;
  table: NoroDataTable | null;
  record: NoroDataRecord | null;
  tables: NoroDataTable[];
  onClose: () => void;
  onLinksChanged: () => void | Promise<void>;
}) {
  const [links, setLinks] = useState<RecordLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [targetTableId, setTargetTableId] = useState("");
  const [targetRecordId, setTargetRecordId] = useState("");
  const [linkType, setLinkType] = useState<RecordLink["linkType"]>("RELATES_TO");
  const [label, setLabel] = useState("");

  const load = useCallback(async () => {
    if (!table || !record) return;
    setLoading(true);
    setError(null);
    try {
      const result = await listRecordLinks(table.id, record.id);
      setLinks(result.links);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت پیوندها.");
    } finally {
      setLoading(false);
    }
  }, [table, record]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      await load();
    })();
  }, [open, load]);

  async function addLink() {
    if (!table || !record || !targetTableId || !targetRecordId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await addRecordLink(table.id, record.id, {
        linkType,
        targetTableId,
        targetRecordId: targetRecordId.trim(),
        label: label.trim() || undefined,
      });
      setLinks(result.links);
      setTargetRecordId("");
      setLabel("");
      await onLinksChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ثبت پیوند با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-start">
            جزئیات رکورد
            <bdi dir="ltr" className="ms-2 font-mono text-[11px] text-muted-foreground">
              {record?.id.slice(0, 8) ?? "—"}
            </bdi>
          </SheetTitle>
          <SheetDescription className="text-start leading-7">
            {table?.name ?? "—"}
            {table && (
              <Badge className={`ms-2 ${SENSITIVITY_BADGE_CLASS[table.sensitivityLevel]}`}>
                {SENSITIVITY_LABELS[table.sensitivityLevel]}
              </Badge>
            )}
          </SheetDescription>
        </SheetHeader>

        {error && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-sm text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            {error}
          </div>
        )}

        {record && table && (
          <dl className="flex flex-col gap-2">
            {table.columns.map((column) => {
              const value = record.data[column.key];
              return (
                <div
                  key={column.key}
                  className="rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
                >
                  <dt className="text-[11px] font-bold text-muted-foreground">
                    {column.label}
                    <span className="ms-1 text-[10px] font-normal">
                      ({COLUMN_TYPE_LABELS[column.type]})
                    </span>
                  </dt>
                  <dd
                    className={
                      "text-sm text-zinc-900 dark:text-zinc-100 " +
                      (isNumericColumn(column.type) ? "tabular-nums" : "")
                    }
                  >
                    {value === undefined || value === null || value === "" ? (
                      <span className="text-muted-foreground">—</span>
                    ) : isNumericColumn(column.type) ? (
                      <bdi dir="ltr" className="font-mono tabular-nums">
                        {persianNumber(Number(value))}
                      </bdi>
                    ) : (
                      String(value)
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/70 bg-white p-3 dark:border-zinc-800/80 dark:bg-zinc-900">
          <p className="flex items-center gap-1.5 text-xs font-black">
            <Link2 className="size-3.5" aria-hidden="true" />
            پیوندهای بین‌جدولی
          </p>

          {loading ? (
            <p className="text-xs text-muted-foreground">در حال بارگذاری…</p>
          ) : links.length === 0 ? (
            <p className="text-xs leading-6 text-muted-foreground">
              هنوز پیوندی برای این رکورد ثبت نشده است.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {links.map((link) => (
                <li
                  key={link.linkId}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-xs dark:bg-zinc-950/90"
                >
                  <Badge variant="secondary" className="px-1.5 py-0.5 text-[10px]">
                    {LINK_TYPE_LABELS[link.linkType]}
                  </Badge>
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                    {link.targetTableName}
                  </span>
                  {link.label && <span className="text-muted-foreground">{link.label}</span>}
                  <bdi dir="ltr" className="font-mono text-[10px] text-muted-foreground">
                    {link.targetRecordId.slice(0, 8)}
                  </bdi>
                  <Badge className={SENSITIVITY_BADGE_CLASS[link.targetSensitivityLevel]}>
                    {SENSITIVITY_LABELS[link.targetSensitivityLevel]}
                  </Badge>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-2 border-t border-zinc-200/70 pt-2 dark:border-zinc-800/80">
            <div className="flex flex-wrap gap-2">
              <select
                value={linkType}
                onChange={(e) => setLinkType(e.target.value as RecordLink["linkType"])}
                className="h-9 rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                {(Object.keys(LINK_TYPE_LABELS) as RecordLink["linkType"][]).map((type) => (
                  <option key={type} value={type}>
                    {LINK_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
              <select
                value={targetTableId}
                onChange={(e) => setTargetTableId(e.target.value)}
                className="h-9 rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <option value="">جدول مقصد…</option>
                {tables.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </div>
            <Input
              value={targetRecordId}
              onChange={(e) => setTargetRecordId(e.target.value)}
              placeholder="شناسه رکورد مقصد"
              className="font-mono text-xs"
              dir="ltr"
            />
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="برچسب پیوند (اختیاری)"
            />
            <Button
              type="button"
              size="sm"
              disabled={!targetTableId || !targetRecordId.trim()}
              loading={busy}
              className="self-start bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              onClick={() => void addLink()}
            >
              ثبت پیوند
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
