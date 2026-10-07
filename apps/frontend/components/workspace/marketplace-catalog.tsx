"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/auth-client";
import {
  installTemplate,
  listWorkspaceTemplates,
  type StorefrontTemplate,
} from "@/lib/marketplace-api";

/**
 * Workspace Marketplace Catalog (Vertical Slice 13).
 *
 * Renders the global ACTIVE templates (grouped by category) inside the NoroCore
 * fluid surface and installs them via the backend Deployment Engine in one click.
 * Implements the mandatory 6-state matrix: loading (CLS=0 skeleton), empty
 * (Dual CTA), error (rose alert), disabled/installed (locked), populated, success.
 */
export function MarketplaceCatalog() {
  const [items, setItems] = useState<StorefrontTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<StorefrontTemplate | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listWorkspaceTemplates();
      setItems(list);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت الگوهای مارکت‌پلیس.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function doInstall(template: StorefrontTemplate) {
    setInstalling(template.id);
    setError(null);
    setSuccess(null);
    try {
      const r = await installTemplate(template.id);
      setInstalledIds((prev) => new Set(prev).add(template.id));
      setSuccess(
        `«${template.title}» نصب شد — ${r.installed.tables} جدول، ${r.installed.forms} فرم و ${r.installed.flows} گردش‌کار ساخته شد.`,
      );
      setPreview(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در نصب الگو.");
    } finally {
      setInstalling(null);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const groups = items.reduce<Record<string, StorefrontTemplate[]>>((acc, item) => {
    const key = item.category || "general";
    acc[key] = [...(acc[key] ?? []), item];
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            تلاش دوباره
          </Button>
        </div>
      )}
      {success && (
        <div
          className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
          aria-live="polite"
        >
          <p className="text-sm leading-7">{success}</p>
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-zinc-200/80 bg-white p-6 text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <p className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="size-4" /> هنوز الگویی برای نصب در دسترس نیست.
          </p>
          <p className="text-xs leading-6 text-muted-foreground">
            به‌زودی الگوهای آماده سازمانی (منابع انسانی، مالی و عملیات) در این کاتالوگ نمایش داده می‌شوند.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void load()}>
              بازخوانی کاتالوگ
            </Button>
            <Button
              size="sm"
              className="ai-pill-badge border border-violet-300 bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 text-violet-950 dark:border-violet-500/40 dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200"
            >
              <Sparkles className="size-3.5" /> درخواست الگوی جدید
            </Button>
          </div>
        </div>
      ) : (
        Object.entries(groups).map(([category, list]) => (
          <section key={category} className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="px-2 py-0.5 text-xs">{category}</Badge>
              <span className="text-xs tabular-nums text-muted-foreground">{list.length} الگو</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((tpl) => {
                const isInstalled = installedIds.has(tpl.id);
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col gap-3 rounded-xl border border-zinc-200/80 bg-white p-4 text-zinc-900 shadow-2xs transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="text-lg" aria-hidden="true">{tpl.icon}</span>
                        <span className="text-sm font-bold">{tpl.title}</span>
                      </span>
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">{tpl.category}</Badge>
                    </div>
                    <p className="line-clamp-3 text-xs leading-6 text-muted-foreground">{tpl.description || "—"}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
                        {tpl.includes.tables} جدول
                      </Badge>
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
                        {tpl.includes.forms} فرم
                      </Badge>
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
                        {tpl.includes.flows} گردش‌کار
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setPreview(tpl)}>
                        جزئیات
                      </Button>
                      {isInstalled ? (
                        <Button size="sm" variant="secondary" disabled>
                          نصب‌شده
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          loading={installing === tpl.id}
                          className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                          onClick={() => void doInstall(tpl)}
                        >
                          <Sparkles className="size-3.5" /> نصب الگو
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
      {/* __CATALOG_DIALOG__ */}

      <Dialog open={Boolean(preview)} onOpenChange={(next) => (next ? undefined : setPreview(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-start">
              {preview ? `${preview.icon} ${preview.title}` : ""}
            </DialogTitle>
            <DialogDescription className="text-start leading-7">
              {preview?.description || "این الگو موارد زیر را در فضای کاری شما ایجاد می‌کند."}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <DialogPanel>
              <ul className="flex flex-col gap-2">
                <li className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <span>جدول‌های نورودیتا</span>
                  <span className="tabular-nums">{preview.includes.tables}</span>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <span>فرم‌های نوروفرم</span>
                  <span className="tabular-nums">{preview.includes.forms}</span>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <span>گردش‌کارهای نوروفلو</span>
                  <span className="tabular-nums">{preview.includes.flows}</span>
                </li>
              </ul>
            </DialogPanel>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>بستن</Button>
            {preview && !installedIds.has(preview.id) && (
              <Button
                loading={installing === preview.id}
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                onClick={() => void doInstall(preview)}
              >
                <Sparkles className="size-3.5" /> نصب الگو
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
