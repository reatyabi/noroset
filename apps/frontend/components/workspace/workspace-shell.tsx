"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Layers, Loader2 } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, writeAuthSession } from "@/lib/auth-client";
import { switchWorkspace } from "@/lib/auth-api";
import { getHierarchy, type Hierarchy, type HierarchyTenant } from "@/lib/norocore-api";

import { cn } from "@/lib/utils";

import { MODULES } from "./modules";
import { CreateOrganizationDialog, CreateWorkspaceDialog } from "./tenant-dialogs";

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
  const router = useRouter();
  const [hierarchy, setHierarchy] = useState<Hierarchy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setHierarchy(await getHierarchy());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت ساختار سازمان.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const orgs = hierarchy?.organizations ?? [];
  const activeOrg = orgs.find((o) => o.id === hierarchy?.activeOrganizationId) ?? orgs[0] ?? null;
  const activeWorkspace: HierarchyTenant | null =
    (activeOrg?.workspaces ?? []).find((w) => w.id === hierarchy?.activeWorkspaceId) ??
    (activeOrg && activeOrg.id === hierarchy?.activeWorkspaceId ? activeOrg : null);

  async function pick(tenant: HierarchyTenant) {
    if (tenant.isActive) {
      setOpen(false);
      return;
    }
    setSwitching(tenant.id);
    setError(null);
    try {
      const session = await switchWorkspace(tenant.id);
      // The cookie now targets the new tenant; refresh the cached profile so
      // slug-dependent views (NoroLink n8l preview …) follow immediately.
      writeAuthSession({ user: session.user });
      setOpen(false);
      await load();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در تغییر فضای کاری.");
    } finally {
      setSwitching(null);
    }
  }

  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-white/75 bg-zinc-100/80 px-4 backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/80">
      <div className="relative flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex min-h-9 items-center gap-2 rounded-full border border-white/75 bg-white/60 px-3 text-sm font-semibold text-zinc-900 transition-colors hover:bg-white dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <span className="grid size-5 place-items-center rounded-full bg-[var(--tenant-accent)] text-[10px] font-black text-white">
            ن
          </span>
          {loading ? (
            <Skeleton className="h-4 w-32 rounded" />
          ) : (
            <span className="flex items-center gap-1.5">
              <span className="max-w-40 truncate">{activeOrg?.name ?? "بدون کسب‌وکار"}</span>
              <span className="text-zinc-400 dark:text-zinc-500" aria-hidden="true">
                /
              </span>
              <span className="max-w-40 truncate text-zinc-600 dark:text-zinc-300">
                {activeWorkspace && activeWorkspace.id !== activeOrg?.id
                  ? activeWorkspace.name
                  : "فضای کاری مرکزی"}
              </span>
            </span>
          )}
          <ChevronDown className="size-3.5 text-zinc-500" aria-hidden="true" />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute start-0 top-11 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="max-h-80 overflow-y-auto p-2">
              {loading ? (
                <div className="flex flex-col gap-2 p-2">
                  <Skeleton className="h-9 w-full rounded-lg" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
              ) : error ? (
                <div
                  className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
                  aria-live="assertive"
                >
                  <p className="text-sm leading-7">{error}</p>
                  <button type="button" onClick={() => void load()} className="mt-1 text-xs font-semibold underline">
                    تلاش دوباره
                  </button>
                </div>
              ) : orgs.length === 0 ? (
                <p className="p-3 text-sm leading-7 text-muted-foreground">
                  هنوز کسب‌وکاری ثبت نشده است. با «ثبت کسب‌وکار جدید» شروع کنید.
                </p>
              ) : (
                orgs.map((org) => (
                  <div key={org.id} className="mb-1">
                    <p className="flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                      <Building2 className="size-3.5" aria-hidden="true" />
                      سازمان / کسب‌وکار
                    </p>
                    <SwitchRow
                      tenant={org}
                      label="فضای کاری مرکزی"
                      pending={switching === org.id}
                      onPick={() => void pick(org)}
                    />
                    {(org.workspaces ?? []).length > 0 && (
                      <p className="flex items-center gap-1.5 px-2 pb-1 pt-2 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        <Layers className="size-3.5" aria-hidden="true" />
                        فضاهای کاری
                      </p>
                    )}
                    {(org.workspaces ?? []).map((ws) => (
                      <SwitchRow key={ws.id} tenant={ws} pending={switching === ws.id} onPick={() => void pick(ws)} />
                    ))}
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-zinc-200/80 bg-slate-50 p-2 dark:border-zinc-800 dark:bg-zinc-950/60">
              <CreateWorkspaceDialog
                orgId={activeOrg?.id ?? null}
                orgSlug={activeOrg?.slug}
                orgName={activeOrg?.name}
                onCreated={() => {
                  setOpen(false);
                  void load();
                  router.refresh();
                }}
              />
              <CreateOrganizationDialog
                onCreated={() => {
                  setOpen(false);
                  void load();
                  router.refresh();
                }}
              />
            </div>
          </div>
        )}
      </div>
      <p className="hidden text-xs text-zinc-600 dark:text-zinc-400 sm:inline">
        پلتفرم فرایندهای سازمانی نوروست
      </p>
    </header>
  );
}

/** One selectable tenant row inside the 2-tier switcher (Business or Workspace). */
function SwitchRow({
  tenant,
  label,
  pending,
  onPick,
}: {
  tenant: HierarchyTenant;
  label?: string;
  pending: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={pending}
      onClick={onPick}
      className={cn(
        "flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 text-start text-sm transition-colors",
        tenant.isActive
          ? "bg-slate-100 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
          : "text-zinc-700 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{tenant.name}</span>
        <bdi dir="ltr" className="truncate font-mono text-[10px] tabular-nums text-muted-foreground">
          {tenant.slug}
        </bdi>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {label && <span className="text-[10px] text-muted-foreground">{label}</span>}
        {pending ? (
          <Loader2 className="size-4 animate-spin text-zinc-400" aria-hidden="true" />
        ) : tenant.isActive ? (
          <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        ) : null}
      </span>
    </button>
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
