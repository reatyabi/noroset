"use client";

import { useState } from "react";
import { Building2, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { createOrganization, createWorkspace } from "@/lib/norocore-api";

/** Latin slug preview used in `<bdi>` hints (the backend normalizes the rest). */
function slugPreview(value: string, fallback = "business"): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || fallback;
}

type DialogState = { name: string; slug: string; error: string | null; pending: boolean };

const INITIAL: DialogState = { name: "", slug: "", error: null, pending: false };

/**
 * Creates a Tier 1 `سازمان / کسب‌وکار` (root `tenants` row, `parent_tenant_id`
 * is null) and switches the session to it when requested.
 */
export function CreateOrganizationDialog({ onCreated }: { onCreated?: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DialogState>(INITIAL);
  const [switchAfter, setSwitchAfter] = useState(true);

  async function submit() {
    const name = state.name.trim();
    if (!name) {
      setState((s) => ({ ...s, error: "نام کسب‌وکار را وارد کنید." }));
      return;
    }
    setState((s) => ({ ...s, pending: true, error: null }));
    try {
      await createOrganization({
        name,
        ...(state.slug.trim() ? { slug: state.slug.trim() } : {}),
        switchSession: switchAfter,
      });
      setState(INITIAL);
      setOpen(false);
      onCreated?.();
    } catch (e) {
      setState((s) => ({
        ...s,
        pending: false,
        error: e instanceof ApiError ? e.message : "خطا در ثبت کسب‌وکار.",
      }));
    }
  }

  const effectiveSlug = state.slug.trim() ? slugPreview(state.slug) : slugPreview(state.name, "business");

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setState(INITIAL); }}>
      <DialogTrigger className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800">
        <Building2 className="size-3.5" aria-hidden="true" />
        ثبت کسب‌وکار جدید
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>ثبت کسب‌وکار جدید (سازمان)</DialogTitle>
          <DialogDescription className="leading-7">
            کسب‌وکار، ریشه دو سطحی نوروست است. هر کسب‌وکار می‌تواند چند فضای کاری مستقل با داده، فرم، گردش‌کار و اعتبار جداگانه داشته باشد.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نام کسب‌وکار</span>
            <Input
              value={state.name}
              onChange={(e) => setState((s) => ({ ...s, name: e.target.value }))}
              placeholder="مثال: هلدینگ آریا"
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نشانی (اختیاری)</span>
            <Input
              dir="ltr"
              className="font-mono"
              value={state.slug}
              onChange={(e) => setState((s) => ({ ...s, slug: e.target.value }))}
              placeholder="aria-holding"
            />
            <span className="text-xs text-muted-foreground">
              لینک‌باکس عمومی:{" "}
              <bdi dir="ltr" className="font-mono">
                {effectiveSlug}.n8l.ir
              </bdi>
            </span>
          </label>

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={switchAfter}
              onChange={(e) => setSwitchAfter(e.target.checked)}
              className="size-4 accent-[#0b57d0]"
            />
            <span className="text-zinc-700 dark:text-zinc-300">پس از ثبت، به این کسب‌وکار سوئیچ کن</span>
          </label>

          {state.error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              <p className="text-sm leading-7">{state.error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            انصراف
          </Button>
          <Button loading={state.pending} onClick={() => void submit()}>
            <Plus className="size-4" />
            ثبت کسب‌وکار
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Creates a Tier 2 `فضای کاری` (`tenants.parent_tenant_id = orgId`).
 *
 * The backend prefixes the slug with the parent business slug, because
 * `tenants.slug` is globally unique — a bare `finance` would otherwise be
 * usable by only one business platform-wide.
 */
export function CreateWorkspaceDialog({
  orgId,
  orgSlug,
  orgName,
  onCreated,
  label = "افزودن فضای کاری جدید در این کسب‌وکار",
  variant = "primary",
}: {
  orgId: string | null;
  orgSlug?: string;
  orgName?: string;
  onCreated?: () => void;
  label?: string;
  variant?: "primary" | "text";
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DialogState>(INITIAL);
  const [switchAfter, setSwitchAfter] = useState(true);

  async function submit() {
    if (!orgId) return;
    const name = state.name.trim();
    if (!name) {
      setState((s) => ({ ...s, error: "نام فضای کاری را وارد کنید." }));
      return;
    }
    setState((s) => ({ ...s, pending: true, error: null }));
    try {
      await createWorkspace(orgId, {
        name,
        ...(state.slug.trim() ? { slug: state.slug.trim() } : {}),
        switchSession: switchAfter,
      });
      setState(INITIAL);
      setOpen(false);
      onCreated?.();
    } catch (e) {
      setState((s) => ({
        ...s,
        pending: false,
        error: e instanceof ApiError ? e.message : "خطا در ثبت فضای کاری.",
      }));
    }
  }

  const childSlug = slugPreview(state.slug || state.name, "workspace");
  const effectiveSlug = orgSlug ? `${orgSlug}-${childSlug}` : childSlug;

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setState(INITIAL); }}>
      <DialogTrigger
        disabled={!orgId}
        className={cn(
          "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          variant === "text"
            ? "text-zinc-500 hover:bg-slate-200/70 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200"
            : "bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950 dark:hover:bg-blue-400",
        )}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {label}
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>افزودن فضای کاری جدید</DialogTitle>
          <DialogDescription className="leading-7">
            {orgName ? (
              <>
                این فضای کاری زیر کسب‌وکار «{orgName}» ساخته می‌شود و داده، فرم‌ها، گردش‌کارها و اعتبار آن کاملاً جدا (RLS) خواهد بود.
              </>
            ) : (
              <>برای افزودن فضای کاری، ابتدا یک کسب‌وکار ثبت یا انتخاب کنید.</>
            )}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نام فضای کاری</span>
            <Input
              value={state.name}
              onChange={(e) => setState((s) => ({ ...s, name: e.target.value }))}
              placeholder="مثال: مالی و حسابداری"
              autoFocus
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">نشانی (اختیاری)</span>
            <Input
              dir="ltr"
              className="font-mono"
              value={state.slug}
              onChange={(e) => setState((s) => ({ ...s, slug: e.target.value }))}
              placeholder="finance"
            />
            <span className="text-xs text-muted-foreground">
              نشانی نهایی:{" "}
              <bdi dir="ltr" className="font-mono">
                {effectiveSlug}
              </bdi>
            </span>
          </label>

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={switchAfter}
              onChange={(e) => setSwitchAfter(e.target.checked)}
              className="size-4 accent-[#0b57d0]"
            />
            <span className="text-zinc-700 dark:text-zinc-300">پس از ثبت، به این فضای کاری سوئیچ کن</span>
          </label>

          {state.error && (
            <div
              className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
              aria-live="assertive"
            >
              <p className="text-sm leading-7">{state.error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            انصراف
          </Button>
          <Button loading={state.pending} disabled={!orgId} onClick={() => void submit()}>
            <Plus className="size-4" />
            ثبت فضای کاری
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
