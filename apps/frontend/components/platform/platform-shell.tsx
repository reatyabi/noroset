"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, LayoutDashboard, ShieldCheck } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";

/**
 * "NoroSet OS" SuperAdmin shell (Vertical Slice 10 — independent route).
 *
 * This is Surface 1's **global admin context**, deliberately decoupled from the
 * `(workspace)` shell: no Windows 11 wallpaper, no taskbar, and crucially **no
 * tenant/workspace switcher** — the platform studio operates above any single
 * tenant. It renders its own Admin Suite Bar and a plain fluid content region.
 *
 * Not importing the workspace shell is intentional (physical separation), so a
 * future change to the workspace OS chrome can never leak into this route.
 */
export function PlatformShell({ children }: { children: ReactNode }) {
  return (
    <div
      data-surface="platform"
      className="relative flex min-h-screen w-full flex-col bg-slate-100 dark:bg-zinc-950"
    >
      <AdminSuiteBar />
      <main className="flex w-full flex-1 flex-col px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  );
}

/**
 * Admin Suite Bar for the platform route.
 *
 * Left: platform identity (badge + LTR route hint). Right: session identity and
 * a hand-off back to the tenant workspace. It intentionally omits the workspace
 * `WorkspaceSwitcher` because `/platform` is a global, cross-tenant context.
 */
function AdminSuiteBar() {
  return (
    <header className="sticky top-0 z-20 flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/75 bg-zinc-100/80 px-4 py-1.5 backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span
          data-slot="platform-brand"
          className="flex min-w-0 items-center gap-2"
          aria-label="پنل مدیریت پلتفرم نوروست"
        >
          <span className="grid size-6 shrink-0 place-items-center rounded bg-violet-600 text-white">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-black text-zinc-900 dark:text-zinc-100">
              NoroSet OS — پنل پلتفرم
            </span>
            <bdi dir="ltr" className="block truncate font-mono text-[10px] tabular-nums text-muted-foreground">
              /platform
            </bdi>
          </span>
        </span>
      </div>

      <AdminIdentity />
    </header>
  );
}

/** Session identity + hand-off back to the workspace (read-only, no switching). */
function AdminIdentity() {
  const { user, loading } = useSession();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {loading ? (
        <>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-7 w-28 rounded-lg" />
        </>
      ) : (
        <>
          <span className="flex min-w-0 items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
            <LayoutDashboard className="size-3.5" aria-hidden="true" />
            <span className="truncate">{user?.fullName ?? "مدیر پلتفرم"}</span>
            {user?.tenantSlug && (
              <bdi dir="ltr" className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {user.tenantSlug}
              </bdi>
            )}
          </span>
          <Link
            href="/core"
            className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1 text-xs font-bold text-zinc-800 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowUpRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
            بازگشت به فضای کاری
          </Link>
        </>
      )}
    </div>
  );
}
