"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CheckCheck, Inbox, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTimeAgo } from "@/hooks/use-time-ago";
import type { RealtimeNotification } from "@/lib/realtime-api";
import { cn } from "@/lib/utils";

import { useRealtime } from "../realtime-provider";
import { useWorkspaceUi, workspaceUi } from "./workspace-ui-store";

/**
 * Module badge mapping (DS §3.1 module differentiation). The badge colors are
 * the prescribed Windows 11 module logo tokens shared with `modules.ts`.
 */
const MODULE_META: Record<string, { label: string; badgeClass: string }> = {
  NOROFORM: { label: "نوروفرم", badgeClass: "bg-purple-600" },
  NORODATA: { label: "نورودیتا", badgeClass: "bg-emerald-600" },
  NOROFLOW: { label: "نوروفلو", badgeClass: "bg-sky-600" },
  NOROREPORT: { label: "نورورپورت", badgeClass: "bg-indigo-600" },
  NOROCORE: { label: "نوروکر", badgeClass: "bg-zinc-600" },
  NOROFILE: { label: "نوروفایل", badgeClass: "bg-amber-600" },
  NOROLINK: { label: "نورولینک", badgeClass: "bg-teal-600" },
};

type TabKey = "all" | "mention" | "system";

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "mention", label: "منشن‌ها" },
  { key: "system", label: "سیستمی" },
];

type Category = "mention" | "system" | "activity";

function categoryOf(n: RealtimeNotification): Category {
  if (n.type === "flow.stage_entered") return "mention";
  if (n.type === "goal.kpi_drifted") return "system";
  return "activity";
}

function matchesTab(n: RealtimeNotification, tab: TabKey): boolean {
  if (tab === "all") return true;
  return categoryOf(n) === tab;
}

function TimeAgo({ ts }: { ts: string }) {
  const value = useTimeAgo(ts);
  return (
    <span className="text-[10px] tabular-nums text-muted-foreground">{value ?? ""}</span>
  );
}

/**
 * Notification Center panel anchored to the Taskbar bell. Filters the member's
 * real-time ring-buffer by tab and supports mark-read / dismiss / clear-all.
 */
export function NotificationCenter() {
  const { notifications, unreadCount, connected, markRead, markAllRead, dismiss, dismissAll } =
    useRealtime();
  const ui = useWorkspaceUi();
  const [tab, setTab] = useState<TabKey>("all");
  const [busy, setBusy] = useState(false);

  const filtered = notifications.filter((n) => matchesTab(n, tab));

  async function readAll() {
    setBusy(true);
    await markAllRead();
    setBusy(false);
  }

  return (
    <Popover open={ui.notificationCenterOpen} onOpenChange={workspaceUi.setNotificationCenterOpen}>
      <PopoverTrigger
        aria-label="اعلان‌ها"
        title="اعلان‌ها"
        className={cn(
          "relative grid size-10 place-items-center rounded-lg text-foreground/80 transition-colors hover:text-foreground",
          !connected && "opacity-60",
        )}
      >
        <Bell className="size-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -end-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold tabular-nums leading-4 text-white">
            {unreadCount}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent
        side="inline-start"
        align="end"
        sideOffset={8}
        className="w-[min(24rem,calc(100vw-2rem))] rounded-2xl p-0 data-open:slide-in-from-left-8"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-sm font-bold text-foreground">اعلان‌ها</span>
          <div className="flex items-center gap-1">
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
            {notifications.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="پاک کردن همه اعلان‌ها"
                onClick={() => dismissAll()}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} variant="line" className="px-4 pt-2">
          <TabsList>
            {TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-secondary text-muted-foreground">
              <Inbox className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-foreground">اعلانی ندارید</p>
            <p className="text-xs leading-6 text-muted-foreground">
              رویدادهای فضای کاری (وظایف محول‌شده، تغییر وضعیت و هشدارهای سیستم) اینجا ظاهر می‌شوند.
            </p>
          </div>
        ) : (
          <ScrollArea className="max-h-80">
            <ul className="flex flex-col gap-1 p-2">
              <AnimatePresence initial={false}>
                {filtered.map((n) => {
                  const meta = MODULE_META[n.module] ?? {
                    label: n.module,
                    badgeClass: "bg-zinc-600",
                  };
                  return (
                    <motion.li
                      key={n.id}
                      layout
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                    >
                      <div
                        className={cn(
                          "group flex flex-col gap-1 rounded-md px-2.5 py-2 text-start transition-colors",
                          n.read ? "bg-transparent hover:bg-secondary/40" : "bg-secondary/40 hover:bg-secondary",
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
                            <span className="truncate text-xs font-semibold text-foreground">{n.title}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {!n.read && <span className="size-2 rounded-full bg-destructive" aria-hidden="true" />}
                            <button
                              type="button"
                              aria-label="حذف اعلان"
                              onClick={() => dismiss([n.id])}
                              className="grid size-5 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                            >
                              <X className="size-3" aria-hidden="true" />
                            </button>
                          </span>
                        </span>
                        <span className="line-clamp-2 text-[11px] leading-5 text-muted-foreground">{n.message}</span>
                        <span className="flex items-center justify-between">
                          <button
                            type="button"
                            disabled={n.read}
                            onClick={() => !n.read && void markRead([n.id])}
                            className={cn(
                              "text-[10px] font-medium transition-colors",
                              n.read ? "text-muted-foreground" : "text-primary hover:underline",
                            )}
                          >
                            {n.read ? "خوانده‌شده" : "علامت‌گذاری خوانده‌شده"}
                          </button>
                          <span className="flex items-center gap-1.5">
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              {meta.label}
                            </Badge>
                            <TimeAgo ts={n.ts} />
                          </span>
                        </span>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
