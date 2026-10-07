import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * NoroForm module header (DS §3.1 — "هدر ماژول نوروفرم").
 *
 * A **background-less** two-section bar rendered at the top of every NoroForm
 * surface:
 *   - right (start): the module / form title (optionally with a `subtitle` row),
 *   - left (end): the surface's action buttons (`actions`).
 *
 * It deliberately carries **no `win11-card` frame, background, border or
 * shadow** so it reads as part of the fluid `win11-mica-window` surface instead
 * of looking like a nested card.
 *
 * The action cluster is `flex-row-reverse`, so pass the buttons in their
 * intended **left-to-right** reading order and the first child lands on the far
 * left of the bar.
 */
export function NoroFormHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      data-slot="noroform-header"
      className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-black text-zinc-900 dark:text-zinc-100">
          {title}
        </div>
        {subtitle ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {subtitle}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-row-reverse flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
