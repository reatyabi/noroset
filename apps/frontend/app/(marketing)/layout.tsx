import type { ReactNode } from "react";

import { SiteHeader } from "@/components/core/site-header";

/**
 * Surface 2 (DS §3.2): public marketing website with ZERO OS chrome — no
 * Windows 11 wallpaper, window titlebars, or taskbar.
 */
export default function MarketingLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div data-surface="marketing" className="min-h-screen bg-white dark:bg-zinc-950">
      <SiteHeader />
      {children}
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 px-5 py-6 text-sm text-muted-foreground sm:px-8 lg:px-10 dark:border-white/10">
        <p>نوروست، زیرساخت اجرای کسب‌وکار</p>
        <p className="font-mono" dir="ltr">
          Noroset BPaaS
        </p>
      </footer>
    </div>
  );
}
