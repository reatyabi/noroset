import type { Metadata } from "next";
import type { ReactNode } from "react";

import { DirectionProvider } from "@/components/ui/direction";

import "./globals.css";

export const metadata: Metadata = {
  title: "نوروست | پلتفرم فرایندهای سازمانی",
  description: "پلتفرم چندمستاجری مدیریت فرایندهای کسب‌وکار",
};

/**
 * Single source of truth for the app's reading direction.
 *
 * The `dir` attribute on <html> is what actually mirrors the layout (text
 * alignment, logical `ms/me/ps/pe/start/end` spacing, `rtl:`/`ltr:` variants).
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

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fa-IR" dir={APP_DIRECTION} className="h-full antialiased">
      <body className="min-h-full bg-[var(--paper)] text-[var(--tenant-ink)]">
        <DirectionProvider direction={APP_DIRECTION}>
          <main className="min-h-screen w-full overflow-x-clip">{children}</main>
        </DirectionProvider>
      </body>
    </html>
  );
}
