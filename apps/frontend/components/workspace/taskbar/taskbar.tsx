"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronUp, LogOut, Moon, Settings, Sun } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useDate } from "@/hooks/use-date";
import { useLogout, useSession } from "@/hooks/use-session";
import { useTheme } from "@/hooks/use-theme";
import { displayNameOf, platformRoleLabelOf } from "@/lib/auth-client";
import { formatDate } from "@/lib/persian-date";
import { cn } from "@/lib/utils";

import { MODULES } from "../modules";
import { NotificationCenter } from "./notification-center";
import { FocusTimer } from "./focus-timer";
import { useWorkspaceUi, workspaceUi, type Presence } from "./workspace-ui-store";

const PRESENCE_META: Record<Presence | "focus", { label: string; dotClass: string }> = {
  online: { label: "آنلاین", dotClass: "bg-presence-online" },
  busy: { label: "مشغول", dotClass: "bg-presence-busy" },
  focus: { label: "در حال تمرکز", dotClass: "bg-presence-focus" },
};

function Clock() {
  const now = useDate({ interval: 1000 });

  if (!now) {
    return <div className="h-28 w-12 rounded-lg bg-secondary/40" aria-hidden="true" />;
  }

  return (
    <div className="flex flex-col items-center gap-0.5 leading-tight">
      <time className="font-mono text-sm tabular-nums font-bold text-foreground">
        {formatDate(now.date, "HH:mm")}
      </time>
      <span className="text-[11px] font-medium text-foreground">
        {formatDate(now.date, "EEEE")}
      </span>
      <span className="font-mono text-[11px] tabular-nums text-foreground">
        {formatDate(now.date, "d")}
      </span>
      <span className="text-[11px] text-muted-foreground">
        {formatDate(now.date, "MMMM")}
      </span>
      <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
        {formatDate(now.date, "yyyy")}
      </span>
    </div>
  );
}

function AppDock() {
  const pathname = usePathname();

  return (
    <nav aria-label="نوار وظیفه" className="flex flex-col items-center gap-1">
      {MODULES.map((m) => {
        const active = pathname.startsWith(m.href);
        const Icon = m.icon;
        return (
          <Link
            key={m.slug}
            href={m.href}
            aria-label={m.title}
            title={m.title}
            aria-current={active ? "page" : undefined}
            className="group relative grid size-10 place-items-center rounded-lg transition-transform duration-300 ease-out hover:scale-110"
          >
            <span
              className={cn(
                "grid size-8 place-items-center rounded-lg text-white shadow-sm transition-all duration-300 ease-out",
                m.badgeClass,
                active ? "" : "opacity-75 group-hover:opacity-100",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <span
              className={cn(
                "absolute start-full top-1/2 ms-1 h-4 w-1 -translate-y-1/2 rounded-full bg-primary transition-all duration-300 ease-out",
                active ? "opacity-100" : "opacity-0 group-hover:opacity-50",
              )}
              aria-hidden="true"
            />
          </Link>
        );
      })}
    </nav>
  );
}

function QuickSettings() {
  const ui = useWorkspaceUi();
  const { theme, toggleTheme } = useTheme();

  return (
    <Popover open={ui.quickSettingsOpen} onOpenChange={workspaceUi.setQuickSettingsOpen}>
      <PopoverTrigger
        aria-label="تنظیمات سریع"
        title="تنظیمات سریع"
        className="grid size-10 place-items-center rounded-lg text-foreground/80 transition-colors hover:text-foreground"
      >
        <Settings className="size-5" aria-hidden="true" />
      </PopoverTrigger>

      <PopoverContent
        side="inline-start"
        align="end"
        sideOffset={8}
        className="w-72 rounded-2xl p-0 data-open:slide-in-from-left-8"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="text-sm font-bold text-foreground">تنظیمات سریع</span>
          <Settings className="size-4 text-muted-foreground" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1 p-1.5">
          <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3">
            <span className="flex items-center gap-2 text-sm font-medium text-foreground">
              {theme === "dark" ? (
                <Moon className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Sun className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
              حالت تاریک
            </span>
            <Switch
              checked={theme === "dark"}
              onCheckedChange={() => toggleTheme()}
              aria-label="تغییر تم"
            />
          </div>

          <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3">
            <span className="flex flex-col text-start">
              <span className="text-sm font-medium text-foreground">عدم مزاحمت</span>
              <span className="text-[11px] text-muted-foreground">خاموش‌کردن اعلان‌های غیرضروری</span>
            </span>
            <Switch
              checked={ui.dnd}
              onCheckedChange={(checked) => {
                if (checked !== ui.dnd) workspaceUi.toggleDnd();
              }}
              aria-label="حالت عدم مزاحمت"
            />
          </div>

          <button
            type="button"
            onClick={() => workspaceUi.setPresence(ui.presence === "online" ? "busy" : "online")}
            className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-start transition-colors hover:bg-secondary"
          >
            <span className="flex flex-col">
              <span className="text-sm font-medium text-foreground">وضعیت حضور</span>
              <span className="text-[11px] text-muted-foreground">
                {ui.presence === "online" ? "آنلاین" : "مشغول"}
              </span>
            </span>
            <span
              className={cn(
                "size-2.5 rounded-full",
                ui.presence === "online" ? "bg-presence-online" : "bg-presence-busy",
              )}
              aria-hidden="true"
            />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function UserProfile() {
  const { user } = useSession();
  const { signOut, pending } = useLogout();
  const ui = useWorkspaceUi();

  const name = displayNameOf(user);
  const role = platformRoleLabelOf(user?.roleName);
  const initial = (name.trim().charAt(0) || "؟").toUpperCase();
  const presence = ui.focusStatus === "running" ? "focus" : ui.presence;
  const meta = PRESENCE_META[presence];

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`پروفایل کاربر: ${name}`}
        className="relative rounded-full border border-transparent transition-colors hover:border-border"
      >
        <Avatar size="default" className="size-8">
          <AvatarFallback className="bg-primary text-xs font-black text-primary-foreground">
            {initial}
          </AvatarFallback>
        </Avatar>
        <span
          className={cn(
            "absolute -bottom-0.5 -end-0.5 size-3 rounded-full ring-2 ring-background",
            meta.dotClass,
          )}
          title={meta.label}
          aria-hidden="true"
        />
      </PopoverTrigger>

      <PopoverContent side="inline-start" align="end" sideOffset={8} className="w-60 rounded-2xl p-0 data-open:slide-in-from-left-8">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Avatar size="default" className="size-9">
            <AvatarFallback className="bg-primary text-sm font-black text-primary-foreground">
              {initial}
            </AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold text-foreground">{name}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("size-2 rounded-full", meta.dotClass)} aria-hidden="true" />
              {role ? `${meta.label} · ${role}` : meta.label}
            </span>
          </span>
        </div>

        <div className="p-1.5">
          <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">وضعیت حضور</p>
          <button
            type="button"
            onClick={() => workspaceUi.setPresence(ui.presence === "online" ? "busy" : "online")}
            className="flex min-h-9 w-full items-center justify-between rounded-md px-2.5 text-sm text-foreground transition-colors hover:bg-secondary"
          >
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  "size-2.5 rounded-full",
                  ui.presence === "online" ? "bg-presence-online" : "bg-presence-busy",
                )}
                aria-hidden="true"
              />
              {ui.presence === "online" ? "آنلاین" : "مشغول"}
            </span>
            <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
          </button>
        </div>

        <Separator />
        <div className="p-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={pending}
            onClick={() => void signOut()}
            className="w-full justify-start gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-4" aria-hidden="true" />
            خروج از حساب
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Left sidebar (Surface 1 edge dock) — pinned to the left viewport edge
 * (`end-0` = physical left in this RTL app) and starting below the Desktop
 * Suite Bar header (`top-12`). Its translucent surface matches the header
 * (same glass + border treatment), with docked icons floating along the left
 * margin and subtle hover feedback.
 *
 * Vertical arrangement:
 * - Top: localized date + time (above all icons).
 * - Middle: primary module launcher (app dock).
 * - Bottom (stacked): focus trigger, quick settings, notification bell,
 *   and user profile.
 *
 * The free-floating focus widget is rendered here too — it mounts over the
 * workspace whenever a focus session is active (running/paused).
 */
export function Taskbar() {
  return (
    <>
      <aside
        aria-label="نوار کناری"
        className="fixed top-12 bottom-0 end-0 z-10 flex w-14 flex-col items-center justify-between border-s border-slate-200/40 bg-white/50 py-2 backdrop-blur-xl dark:border-slate-800/40 dark:bg-zinc-900/50"
      >
        <Clock />
        <AppDock />
        <div className="flex flex-col items-center gap-2">
          <FocusTimer variant="sidebar" />
          <QuickSettings />
          <NotificationCenter />
          <UserProfile />
        </div>
      </aside>
      <FocusTimer variant="floating" />
    </>
  );
}
