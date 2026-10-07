"use client";

import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTimeAgo } from "@/hooks/use-time-ago";
import { cn } from "@/lib/utils";
import { useRealtime } from "./realtime-provider";

const MODULE_META: Record<string, { label: string; badgeClass: string }> = {
  NOROFORM: { label: "نوروفرم", badgeClass: "bg-purple-600" },
  NORODATA: { label: "نورودیتا", badgeClass: "bg-emerald-600" },
  NOROFLOW: { label: "نوروفلو", badgeClass: "bg-sky-600" },
  NOROREPORT: { label: "نورورپورت", badgeClass: "bg-indigo-600" },
  NOROCORE: { label: "نوروکور", badgeClass: "bg-zinc-600" },
  NOROFILE: { label: "نوروفایل", badgeClass: "bg-amber-600" },
  NOROLINK: { label: "نورولینک", badgeClass: "bg-teal-600" },
};

function TimeAgo({ ts }: { ts: string }) {
  const value = useTimeAgo(ts);
  return (
    <span className="text-[10px] tabular-nums text-muted-foreground">
      {value ?? ""}
    </span>
  );
}


/**
 * Universal Notification Bell for the Desktop Suite Bar (DS §3.1). Shows the
 * member's unread ring-buffer (`tenant_memberships.permissions.notifications`)
 * inside a `win11-nested` dropdown and marks items read on demand.
 */
export function NotificationBell() {
  const { notifications, unreadCount, connected, markRead, markAllRead } = useRealtime();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function readOne(id: string) {
    setBusy(true);
    await markRead([id]);
    setBusy(false);
  }

  async function readAll() {
    setBusy(true);
    await markAllRead();
    setBusy(false);
  }

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="اعلان‌ها"
        className={cn(
          "relative grid size-9 place-items-center rounded-full border border-white/75 bg-white/60 text-zinc-700 transition-colors hover:bg-white dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
          !connected && "opacity-60",
        )}
      >
        <Bell className="size-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -end-0.5 grid min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold tabular-nums leading-4 text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 top-11 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-zinc-200/80 bg-slate-50 text-zinc-700 shadow-2xl dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-300">
          <div className="flex items-center justify-between border-b border-zinc-200/60 px-3 py-2 dark:border-zinc-800/80">
            <span className="text-sm font-semibold">اعلان‌ها</span>
            {unreadCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={busy}
                onClick={() => void readAll()}
                className="h-7 gap-1 px-2 text-xs"
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                خواندن همه
              </Button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto p-2">
            {notifications.length === 0 ? (
              <p className="p-3 text-center text-sm leading-7 text-muted-foreground">
                اعلانی ندارید.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {notifications.map((n) => {
                  const meta = MODULE_META[n.module] ?? {
                    label: n.module,
                    badgeClass: "bg-zinc-600",
                  };
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => !n.read && void readOne(n.id)}
                        className={cn(
                          "flex w-full flex-col gap-1 rounded-lg px-2.5 py-2 text-start transition-colors",
                          n.read
                            ? "bg-transparent"
                            : "bg-white hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800/60",
                        )}
                      >
                        <span className="flex w-full items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "grid size-4 shrink-0 place-items-center rounded text-[8px] font-bold text-white",
                                meta.badgeClass,
                              )}
                            >
                              {meta.label.slice(0, 1)}
                            </span>
                            <span className="truncate text-xs font-semibold">{n.title}</span>
                          </span>
                          {!n.read && (
                            <span className="size-2 shrink-0 rounded-full bg-rose-500" aria-hidden="true" />
                          )}
                        </span>
                        <span className="line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                          {n.message}
                        </span>
                        <span className="flex items-center justify-between">
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                            {meta.label}
                          </Badge>
                          <TimeAgo ts={n.ts} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
