import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Layer 1 of the workspace (DS §3.1, v3.3): the module's **fluid surface**.
 *
 * The legacy chrome (Window Titlebar `— □ ✕` + module logo badge + `<h1>`) is
 * gone: the module body spans the full width/height of the desktop canvas with
 * zero nested card boundaries. Any module-level title/actions are owned by the
 * module itself via a background-less in-surface header (e.g. `NoroFormHeader`),
 * and there is no global top Suite Bar in the workspace shell.
 */
export function MicaWindow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      data-layer="module-surface"
      className={cn(
        "win11-mica-window flex min-h-[70vh] w-full flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6",
        className,
      )}
    >
      {children}
    </section>
  );
}
