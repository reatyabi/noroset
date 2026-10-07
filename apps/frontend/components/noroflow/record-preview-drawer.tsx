"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { NoroFlowTask } from "@/lib/noroflow-api";

/** Read-only linked `NoroData` record preview (DS §6 mobile bottom Drawer). */
export function RecordPreviewDrawer({
  task,
  onClose,
}: {
  task: NoroFlowTask | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={Boolean(task)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="text-start">پیش‌نمایش رکورد نورودیتا (خواندنی)</SheetTitle>
        </SheetHeader>
        {task?.record ? (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>شناسه رکورد:</span>
              <bdi dir="ltr" className="font-mono">
                {task.record.id}
              </bdi>
            </div>
            {task.entityStatusField && (
              <p className="text-xs">
                وضعیت فعلی (
                <bdi dir="ltr" className="font-mono">
                  {task.entityStatusField}
                </bdi>
                ): <strong>{String(task.record.data[task.entityStatusField] ?? "—")}</strong>
              </p>
            )}
            <dl className="flex flex-col gap-1.5">
              {Object.entries(task.record.data).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-start justify-between gap-3 rounded-md border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
                >
                  <bdi dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                    {key}
                  </bdi>
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {value === null || value === undefined || value === "" ? "—" : String(value)}
                  </span>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">رکوردی به این وظیفه متصل نیست.</p>
        )}
      </SheetContent>
    </Sheet>
  );
}
