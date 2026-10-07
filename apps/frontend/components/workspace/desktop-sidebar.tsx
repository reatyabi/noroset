"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import { MODULES } from "./modules";
import { UserProfileMenu, WorkspaceSwitcherList } from "./sidebar-account";

/** One nested sub-view (a "card") inside a module, addressed by its own query
 * string (`?tab=…` / `?view=…`). */
interface SubNav {
  label: string;
  href: string;
  /** Which query param drives this sub-view's address. */
  queryKey: "tab" | "view";
  /** The param value that identifies this sub-view. */
  value: string;
  /** `true` for the default sub-view (active when the param is absent). */
  isDefault?: boolean;
}

/** Sub-view ("card") addresses per module. Modules without URL sub-views
 * (NoroForm, NoroFile, NoroLink) have no entries and render a single link. */
const SUBS: Record<string, SubNav[]> = {
  "/core": [
    { label: "داشبورد", href: "/core", queryKey: "tab", value: "dashboard", isDefault: true },
    { label: "مارکت‌پلیس الگوها", href: "/core?tab=catalog", queryKey: "tab", value: "catalog" },
  ],
  "/data": [
    { label: "شبکه داده", href: "/data?view=grid", queryKey: "view", value: "grid", isDefault: true },
    { label: "کانبان", href: "/data?view=kanban", queryKey: "view", value: "kanban" },
    { label: "طبقه‌بندی و مصرف AI", href: "/data?view=ai", queryKey: "view", value: "ai" },
    { label: "طراحی ستون‌ها", href: "/data?view=columns", queryKey: "view", value: "columns" },
  ],
  "/flow": [
    { label: "کارتابل هوشمند و میز بازبینی", href: "/flow?tab=inbox", queryKey: "tab", value: "inbox", isDefault: true },
    { label: "استودیوی طراحی فرآیند", href: "/flow?tab=studio", queryKey: "tab", value: "studio" },
    { label: "پرونده‌ها و رادار SLA", href: "/flow?tab=radar", queryKey: "tab", value: "radar" },
  ],
  "/report": [
    { label: "داشبورد کلان و اهداف استراتژیک", href: "/report?tab=overview", queryKey: "tab", value: "overview", isDefault: true },
    { label: "گزارش‌ساز پویا و نمودارها", href: "/report?tab=builder", queryKey: "tab", value: "builder" },
    { label: "تحلیلگر هوشمند و RCA", href: "/report?tab=diagnostics", queryKey: "tab", value: "diagnostics" },
  ],
};

/** Resolve the active module from the current pathname (longest prefix match). */
function resolveActiveModule(pathname: string) {
  return (
    MODULES.filter((m) => pathname.startsWith(m.href)).sort((a, b) => b.href.length - a.href.length)[0] ?? null
  );
}

/** A nested sub-view link, indented under its module with a guide line and its
 * own active pill + tint. */
function SubLink({ sub, active }: { sub: SubNav; active: boolean }) {
  return (
    <Link
      href={sub.href}
      aria-label={sub.label}
      className={cn(
        "relative flex items-center rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
        active
          ? "bg-[#0b57d0]/10 text-[#0b57d0] dark:bg-blue-500/15 dark:text-blue-400"
          : "text-zinc-500 hover:bg-slate-200/70 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200",
      )}
    >
      {active && (
        <span
          className="absolute start-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-e-full bg-[#0b57d0] dark:bg-blue-500"
          aria-hidden="true"
        />
      )}
      <span className="truncate">{sub.label}</span>
    </Link>
  );
}

/**
 * Full-height, collapsible desktop sidebar (Surface 1, DS §3.1 elevation rules).
 *
 * The sidebar dominates the header — stretching from the top to the bottom of
 * the viewport — and defaults to the **expanded** state (`isCollapsed = false`).
 * Its header carries the **active module's** logo badge + title (falling back to
 * the Noroset brand on routes outside the module set), replacing the global
 * Noroset branding. The body is **dedicated to the active module**: instead of
 * listing every module, it renders that module's own sub-views ("cards"),
 * separated by their address (`?tab=…` / `?view=…`) as nested, indented links
 * with a vertical primary pill + tint for the active route. Collapsed mode
 * shrinks to an icon-only rail (`w-16`) where the header keeps the collapse
 * toggle and the body shows the module icon with a tooltip. Hidden on mobile
 * (`hidden md:flex`) so the bottom Taskbar remains the module launcher.
 */
export function DesktopSidebar({ pathname }: { pathname: string }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const searchParams = useSearchParams();

  const active = resolveActiveModule(pathname);
  const subs = active ? (SUBS[active.href] ?? []) : [];
  const ActiveIcon = active?.icon;

  return (
    <TooltipProvider delay={0}>
      <aside
        data-layer="desktop-sidebar"
        aria-label="ناوبری ماژول فعال"
        className={cn(
          "sticky top-0 z-30 hidden h-screen shrink-0 flex-col border-e border-slate-200/40 bg-white/50 backdrop-blur-xl transition-[width] duration-300 ease-in-out dark:border-slate-800/40 dark:bg-zinc-900/50 md:flex",
          isCollapsed ? "w-16" : "w-64",
        )}
      >
        <header
          className={cn(
            "flex h-14 shrink-0 items-center gap-2 border-b border-slate-200/40 px-3 dark:border-slate-800/40",
            isCollapsed && "justify-center px-0",
          )}
        >
          {!isCollapsed && (
            <span className="flex min-w-0 items-center gap-2">
              {active && ActiveIcon ? (
                <>
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg text-white",
                      active.badgeClass,
                    )}
                  >
                    <ActiveIcon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="truncate text-sm font-black text-zinc-900 dark:text-zinc-100">
                    {active.title}
                  </span>
                </>
              ) : (
                <>
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#0b57d0] text-sm font-black text-white dark:bg-blue-500 dark:text-zinc-950">
                    ن
                  </span>
                  <span className="truncate text-sm font-black text-zinc-900 dark:text-zinc-100">نوروست</span>
                </>
              )}
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsCollapsed((v) => !v)}
            aria-label={isCollapsed ? "باز کردن نوار کناری" : "بستن نوار کناری"}
            aria-expanded={!isCollapsed}
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 transition-colors hover:bg-slate-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100",
              isCollapsed ? "" : "ms-auto",
            )}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            )}
          </button>
        </header>

        {active && (
          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
            {isCollapsed ? (
              <div className="flex justify-center py-1">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-white", active.badgeClass)}>
                        <ActiveIcon className="size-5" aria-hidden="true" />
                      </span>
                    }
                  />
                  <TooltipContent side="inline-end" align="center" className="text-xs font-semibold">
                    {active.title}
                  </TooltipContent>
                </Tooltip>
              </div>
            ) : null}

            {!isCollapsed && subs.length > 0 && (
              <div className="ms-4 flex flex-col gap-0.5 border-s border-slate-200/70 ps-1 dark:border-slate-700/70">
                {subs.map((sub) => {
                  const current = searchParams.get(sub.queryKey);
                  const subActive = sub.isDefault ? current === null || current === sub.value : current === sub.value;
                  return <SubLink key={sub.href} sub={sub} active={subActive} />;
                })}
              </div>
            )}
          </nav>
        )}

        <footer className="mt-auto flex shrink-0 flex-col gap-1 border-t border-slate-200/40 p-2 dark:border-slate-800/40">
          <WorkspaceSwitcherList isCollapsed={isCollapsed} />
          <UserProfileMenu isCollapsed={isCollapsed} />
        </footer>
      </aside>
    </TooltipProvider>
  );
}
