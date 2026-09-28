"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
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
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/auth-client";
import { hireAgent, listBlueprints, type BlueprintSummary } from "@/lib/marketplace-api";

/** In-workspace hire dialog (DS §7 dual CTA) — browse + one-click hire an agent. */
export function AgentHireDialog() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BlueprintSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hiring, setHiring] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await listBlueprints({ limit: 50 });
      setItems(res.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت ایجنت‌ها.");
    } finally {
      setLoading(false);
    }
  }

  async function hire(slug: string, title: string) {
    setHiring(slug);
    setError(null);
    setSuccess(null);
    try {
      const r = await hireAgent(slug);
      setSuccess(
        `«${title}» با موفقیت استخدام شد — ${r.provisioned.forms} فرم، ${r.provisioned.tables} جدول، ${r.provisioned.flows} گردش‌کار، ${r.provisioned.goals} هدف.`,
      );
      setItems((prev) => prev.filter((b) => b.slug !== slug));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در استخدام ایجنت.");
    } finally {
      setHiring(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) void load(); }}>
      <DialogTrigger className="ai-pill-badge inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 px-3 py-1.5 text-xs font-semibold text-violet-950 transition-all duration-300 ease-out hover:-translate-y-0.5 dark:border-violet-500/40 dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200">
        <Sparkles className="size-3.5" aria-hidden="true" />
        استخدام ایجنت از مارکت‌پلیس
      </DialogTrigger>


      <DialogContent>
        <DialogHeader>
          <DialogTitle>استخدام ایجنت از مارکت‌پلیس</DialogTitle>
          <DialogDescription>
            یک ایجنت تخصصی را انتخاب کنید تا با یک تراکنش، ماژول‌ها، فرم‌ها، جداول و گردش‌کارهای آماده را در فضای کاری شما فعال کند.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : error && items.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
              <p className="text-sm leading-7">{error}</p>
              <Button variant="outline" size="sm" onClick={() => void load()}>تلاش دوباره</Button>
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm leading-7 text-muted-foreground">در حال حاضر ایجنتی برای استخدام موجود نیست.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((b) => (
                <li key={b.slug} className="flex flex-col gap-2 rounded-xl border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 text-[var(--tenant-accent)]" aria-hidden="true" />
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{b.title}</span>
                    </div>
                    <bdi dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">{b.version}</bdi>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {b.requiredModules.map((m) => (
                      <Badge key={m} variant="secondary" className="px-1.5 py-0.5 text-[11px]">
                        <bdi dir="ltr" className="font-mono">{m}</bdi>
                      </Badge>
                    ))}
                  </div>
                  <Button size="sm" loading={hiring === b.slug} onClick={() => void hire(b.slug, b.title)}>
                    استخدام
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {success && (
            <div className="mt-3 rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100" aria-live="polite">
              <p className="text-sm leading-7">{success}</p>
            </div>
          )}
          {error && items.length > 0 && (
            <div className="mt-3 rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
              <p className="text-sm leading-7">{error}</p>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>بستن</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
