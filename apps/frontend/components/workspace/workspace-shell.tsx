"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { MODULES } from "./modules";

/**
 * Surface 1 shell (DS §3.1): Windows 11 desktop with a top Desktop Suite Bar,
 * a bottom Taskbar, and no single "Mother Window" wrapping the module windows.
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div
      data-surface="workspace"
      className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-slate-200 dark:bg-zinc-950"
    >
      <DesktopSuiteBar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8">{children}</main>
      <Taskbar pathname={pathname} />
    </div>
  );
}

function DesktopSuiteBar() {
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-white/75 bg-zinc-100/80 px-4 backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80">
      <div className="flex items-center gap-2 rounded-full border border-white/75 bg-white/60 px-3 py-1 text-sm font-semibold text-zinc-900 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100">
        <span className="grid size-5 place-items-center rounded-full bg-[var(--tenant-accent)] text-[10px] font-black text-white">
          ن
        </span>
        <span>فضای کاری سازمان</span>
      </div>
      <p className="hidden text-xs text-zinc-600 dark:text-zinc-400 sm:inline">
        پلتفرم فرایندهای سازمانی نوروست
      </p>
    </header>
  );
}

function Taskbar({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="نوار وظیفه"
      className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-center gap-1 border-t border-white/75 bg-zinc-100/80 px-3 py-2 backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80"
    >
      <div className="flex max-w-full items-center gap-1 overflow-x-auto">
        {MODULES.map((m) => {
          const active = pathname.startsWith(m.href);
          const Icon = m.icon;
          return (
            <Link
              key={m.slug}
              href={m.href}
              aria-label={m.title}
              title={m.title}
              className={cn(
                "flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-all duration-300 ease-out",
                active
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:bg-white/60 dark:text-zinc-400 dark:hover:bg-zinc-800/60",
              )}
            >
              <span className={cn("grid size-5 place-items-center rounded text-white", m.badgeClass)}>
                <Icon className="size-3.5" aria-hidden="true" />
              </span>
              <span className="hidden md:inline">{m.title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
