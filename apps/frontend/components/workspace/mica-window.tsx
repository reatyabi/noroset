import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { ModuleMeta } from "./modules";

/**
 * Layer 1 of the workspace (DS §3.1): a standalone Windows 11 Mica window with
 * a Window Titlebar (`—`, `□`, `✕`) and a colored module logo badge.
 */
export function MicaWindow({
  module,
  children,
  className,
}: {
  module: ModuleMeta;
  children: ReactNode;
  className?: string;
}) {
  const Icon = module.icon;
  return (
    <section
      className={cn(
        "win11-mica-window flex min-h-[60vh] flex-col overflow-hidden rounded-xl border border-white/75 bg-zinc-100/80 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80 dark:shadow-black/60",
        className,
      )}
    >
      <header className="flex items-center justify-between border-b border-white/60 bg-white/40 px-3 py-2 dark:border-white/10 dark:bg-black/20">
        <div className="flex items-center gap-2">
          <span className={cn("grid size-6 place-items-center rounded text-white", module.badgeClass)}>
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
          <h1 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{module.title}</h1>
        </div>
        <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true">
          <span className="grid size-6 place-items-center text-xs">—</span>
          <span className="grid size-6 place-items-center border border-white/60 text-xs dark:border-white/10">□</span>
          <span className="grid size-6 place-items-center text-xs">✕</span>
        </div>
      </header>
      <div className="flex-1 p-4 sm:p-5">{children}</div>
    </section>
  );
}
