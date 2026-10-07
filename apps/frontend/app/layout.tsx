import type { Metadata } from "next";
import type { ReactNode } from "react";

import { DirectionProvider } from "@/components/ui/direction";

import "./globals.css";

export const metadata: Metadata = {
  title: "نوروست | پلتفرم فرایندهای سازمانی",
  description: "پلتفرم چندمستاجری مدیریت فرایندهای کسب‌وکار",
};

/**
 * Single source of truth for the app's **reading direction** (content flow).
 *
 * This is the attribute that actually mirrors the layout (text alignment,
 * logical `ms/me/ps/pe/start/end` spacing, `rtl:`/`ltr:` variants). It is
 * applied on **<body>** rather than <html> because the root element is reserved
 * for `VIEWPORT_SCROLLBAR_DIRECTION` — the two are deliberately split so the
 * page's vertical scrollbar sits on the right while every page stays RTL.
 *
 * Because <body> is an ancestor of the entire document tree, the Tailwind
 * `rtl:` variant (`&:where(:dir(rtl), [dir="rtl"], [dir="rtl"] *)`) keeps
 * matching every element as before, and the direction-measuring helpers in
 * `components/ui/*` (Select, Tooltip, Tabs, Toast, Slider, Breadcrumb, …) still
 * read `rtl` from `getComputedStyle(element).direction` at their render site.
 *
 * Base UI's DirectionProvider does not touch HTML or CSS — it only feeds Base
 * UI's own DirectionContext, which those components read for behavior:
 * submenu side, `inline-start`/`inline-end` placement, arrow-key navigation and
 * slider drag. Its default is "ltr", so without this provider any Base UI
 * component that isn't wrapped by a `components/ui/*` helper behaves as LTR.
 * It also covers portaled popups: DirectionContext is React context and crosses
 * portals, unlike the `dir` attribute.
 *
 * A subtree that forces its own direction (e.g. the `dir="ltr"` islands used by
 * the bank/price/plate/national-ID inputs) can nest its own DirectionProvider
 * with the opposite value — the nearest provider wins.
 */
const APP_DIRECTION = "rtl" as const;

/**
 * Direction of the **viewport scroll container**, i.e. the root element.
 *
 * A browser renders a vertical scrollbar on the *left* whenever the scrolling
 * box's own direction is RTL. The page-level (viewport) scroller belongs to the
 * root element, so with the RTL document that this app has, every public page
 * (auth, marketing, `n8l` link-box) showed its scrollbar on the left edge.
 * Pinning <html> (and only <html>) to `ltr` moves that scrollbar to the right
 * edge, while <body dir="rtl"> above keeps the content right-to-left.
 *
 * The workspace shell relies on this too: it scrolls the **viewport** (see
 * `WorkspaceShell`) instead of an inner `<main>` scroller, so the workspace's
 * scrollbar lands at the window's right edge — *outside* the docked right
 * sidebar — rather than in the gap between that sidebar and the module content.
 *
 * Caveat when writing styles: the Tailwind `ltr:` variant expands to
 * `&:where(:dir(ltr), [dir="ltr"], [dir="ltr"] *)`, so this attribute makes it
 * match document-wide. Express "physical left" with logical properties
 * (`start`/`end`) or `:dir()`-aware checks instead of `ltr:*` utilities.
 */
const VIEWPORT_SCROLLBAR_DIRECTION = "ltr" as const;

/**
 * Runs before paint to set the `.dark` class on <html>, avoiding a flash of the
 * wrong theme. Mirrors the logic in `hooks/use-theme.ts` (same storage key).
 */
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("noroset-theme");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="fa-IR"
      dir={VIEWPORT_SCROLLBAR_DIRECTION}
      className="h-full overflow-x-hidden antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      {/*
        `<body>` deliberately carries no `overflow-x: hidden`. Setting it there
        would compute `overflow-y` to `auto` and turn <body> into a scroll
        container whose scrollport never scrolls — which silently disables
        `position: sticky` for every descendant (the workspace sidebar must stay
        pinned while the page scrolls). Horizontal overflow is already clipped by
        the root `<html>` element above, whose overflow propagates to the
        viewport and therefore creates no inner scrollport, and again by the
        `overflow-x-clip` wrapper further down.
      */}
      <body dir={APP_DIRECTION} className="min-h-full bg-[var(--paper)] text-[var(--tenant-ink)]">
        <DirectionProvider direction={APP_DIRECTION}>
          <main className="min-h-screen w-full overflow-x-clip">{children}</main>
        </DirectionProvider>
      </body>
    </html>
  );
}
