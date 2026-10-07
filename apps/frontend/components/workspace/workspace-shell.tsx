"use client";

import { Suspense } from "react";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { RealtimeProvider } from "./realtime-provider";
import { DesktopSidebar } from "./desktop-sidebar";
import { Taskbar } from "./taskbar/taskbar";

/**
 * Surface 1 shell (DS §3.1): Windows 11 desktop with a full-height collapsible
 * Desktop Sidebar (primary module nav), a bottom Taskbar (mobile launcher), and
 * no single "Mother Window" wrapping the module surfaces. The main region is
 * **fluid** (full width / full height); there is no global top Suite Bar — the
 * active module's identity is owned by its own background-less in-surface
 * header (e.g. `NoroFormHeader`) and the sidebar's active indicator.
 *
 * **Scroll model (viewport scroll + pinned sidebar).** The *document* (viewport)
 * owns the vertical scroll — never an inner `<main>` scroller. An inner scroller
 * painted its scrollbar on the right edge of `main`, which is exactly the gap
 * *between the docked right sidebar and the module content*. Because the root
 * element is pinned to `dir="ltr"` (see `app/layout.tsx`), the viewport
 * scrollbar is drawn at the **window's right edge — outside the sidebar** —
 * while `<body dir="rtl">` keeps every module RTL. The sidebar is
 * `sticky top-0 h-screen` (see `DesktopSidebar`), so it remains pinned like a
 * fixed rail while the page scrolls underneath it.
 *
 * Nothing above this shell may become a scroll container, otherwise `position:
 * sticky` silently stops sticking: `<body>` therefore carries no
 * `overflow-x: hidden` (see `app/layout.tsx`) and the root `<main>` clips
 * horizontally with `overflow-x-clip`.
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <RealtimeProvider>
      <div
        data-surface="workspace"
        className="relative flex min-h-screen w-full bg-slate-200 dark:bg-zinc-950"
      >
        <Suspense fallback={null}>
          <DesktopSidebar pathname={pathname} />
        </Suspense>
        {/* `pe-14` reserves the fixed Taskbar rail gutter; the logical `end`
            side is the physical left edge in this RTL tree. */}
        <main className="flex w-full flex-1 flex-col pe-14">{children}</main>
        <Taskbar />
      </div>
    </RealtimeProvider>
  );
}

