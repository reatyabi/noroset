"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Loader2, LogOut, ShieldCheck } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ApiError, displayNameOf, platformRoleLabelOf, writeAuthSession } from "@/lib/auth-client";
import { switchWorkspace } from "@/lib/auth-api";
import { getHierarchy, type Hierarchy, type HierarchyTenant } from "@/lib/norocore-api";
import { useLogout, useSession } from "@/hooks/use-session";
import { cn } from "@/lib/utils";
import { CreateWorkspaceDialog } from "./tenant-dialogs";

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
      aria-current={tenant.isActive ? "true" : undefined}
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

/**
 * Sidebar workspace switcher (2-tier `سازمان / کسب‌وکار` → `فضای کاری`).
 *
 * Rendered as a persistent, selectable list inside the sidebar footer. Each
 * organization and its child workspaces are listed as items (the active one is
 * highlighted) with separators between organizations, followed by the create
 * actions. Collapsed mode shows an icon-only indicator.
 */
export function WorkspaceSwitcherList({ isCollapsed }: { isCollapsed: boolean }) {
  const router = useRouter();
  const [hierarchy, setHierarchy] = useState<Hierarchy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
    if (tenant.isActive) return;
    setSwitching(tenant.id);
    setError(null);
    try {
      const session = await switchWorkspace(tenant.id);
      writeAuthSession({ user: session.user });
      await load();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در تغییر فضای کاری.");
    } finally {
      setSwitching(null);
    }
  }

  const workspaceLabel =
    activeWorkspace && activeWorkspace.id !== activeOrg?.id ? activeWorkspace.name : "فضای کاری مرکزی";

  if (isCollapsed) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="mx-auto grid size-10 place-items-center rounded-lg bg-[var(--tenant-accent)] text-xs font-black text-white">
              ن
            </span>
          }
        />
        <TooltipContent side="inline-end" align="center" className="text-xs font-semibold">
          {loading ? "در حال بارگذاری…" : `${activeOrg?.name ?? "بدون کسب‌وکار"} / ${workspaceLabel}`}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="px-2 py-0.5 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">فضاهای کاری</p>

      {loading ? (
        <div className="flex flex-col gap-2 px-1 py-1">
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-lg" />
        </div>
      ) : error ? (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-2 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-xs leading-6">{error}</p>
          <button type="button" onClick={() => void load()} className="mt-1 text-xs font-semibold underline">
            تلاش دوباره
          </button>
        </div>
      ) : orgs.length === 0 ? (
        <p className="px-2 py-1 text-xs leading-6 text-muted-foreground">هنوز کسب‌وکاری ثبت نشده است.</p>
      ) : (
        <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
          {orgs.map((org, i) => (
            <div
              key={org.id}
              className={cn("flex flex-col", i > 0 && "mt-1 border-t border-slate-200/40 pt-1 dark:border-slate-800/40")}
            >
              <SwitchRow
                tenant={org}
                label="فضای کاری مرکزی"
                pending={switching === org.id}
                onPick={() => void pick(org)}
              />
              {(org.workspaces ?? []).map((ws) => (
                <SwitchRow key={ws.id} tenant={ws} pending={switching === ws.id} onPick={() => void pick(ws)} />
              ))}
            </div>
          ))}
        </div>
      )}

      <CreateWorkspaceDialog
        orgId={activeOrg?.id ?? null}
        orgSlug={activeOrg?.slug}
        orgName={activeOrg?.name}
        label="افزودن جدید"
        variant="text"
        onCreated={() => {
          void load();
          router.refresh();
        }}
      />
    </div>
  );
}

/**
 * Signed-in member profile list item at the bottom of the sidebar. Expanded
 * shows avatar + name + role; collapsed shows an avatar-only icon. The dropdown
 * opens upward with the profile summary and a logout action.
 */
export function UserProfileMenu({ isCollapsed }: { isCollapsed: boolean }) {
  const { user } = useSession();
  const { signOut, pending } = useLogout();
  const [open, setOpen] = useState(false);

  const name = displayNameOf(user);
  const role = platformRoleLabelOf(user?.roleName);
  const initial = (name.trim().charAt(0) || "؟").toUpperCase();

  if (isCollapsed) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-label={name || "پروفایل کاربر"}
              className="mx-auto grid size-10 place-items-center rounded-full"
            >
              <span className="grid size-8 place-items-center rounded-full bg-[var(--tenant-accent)] text-sm font-black text-white">
                {initial}
              </span>
            </button>
          }
        />
        <TooltipContent side="inline-end" align="center" className="text-xs font-semibold">
          {name}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start transition-colors hover:bg-slate-200/70 dark:hover:bg-zinc-800/60"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--tenant-accent)] text-sm font-black text-white">
          {initial}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{name}</span>
          {role && <span className="truncate text-xs text-muted-foreground">{role}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-zinc-500" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute bottom-full start-0 z-50 mb-1 w-64 overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center gap-2.5 border-b border-zinc-200/60 p-3 dark:border-zinc-800/80">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--tenant-accent)] text-sm font-black text-white">
              {initial}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-bold text-zinc-900 dark:text-zinc-100">{name}</span>
              {role && <span className="truncate text-xs text-muted-foreground">{role}</span>}
            </span>
          </div>
          <div className="p-1.5">
            {user?.roleName === "SUPER_ADMIN" && (
              <Link
                href="/platform"
                role="menuitem"
                aria-label="رفتن به پنل پلتفرم (NoroSet OS)"
                className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-start text-sm font-semibold text-violet-700 transition-colors hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10"
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                پنل پلتفرم
              </Link>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={pending}
              onClick={() => void signOut()}
              className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-start text-sm text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:text-rose-400 dark:hover:bg-rose-500/10"
            >
              <LogOut className="size-4" aria-hidden="true" />
              خروج از حساب
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

