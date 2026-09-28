import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { HireAgentButton } from "@/components/marketing/hire-agent-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listBlueprints } from "@/lib/marketplace-api";

export const metadata: Metadata = {
  title: "مارکت‌پلیس ایجنت‌ها | نوروست",
  description: "استخدام ایجنت‌های هوش مصنوعی تخصصی از کاتالوگ سراسری نوروست.",
};

const categories = [
  { key: "all", label: "همه" },
  { key: "finance", label: "مالی" },
  { key: "sales", label: "فروش" },
  { key: "hr", label: "منابع انسانی" },
  { key: "support", label: "پشتیبانی" },
  { key: "operations", label: "عملیات" },
];

/**
 * Marketplace (DS §3.2 + §4): public `catalog_agent_blueprints` listing with
 * category filter pills and SEO-crawlable numbered pagination.
 */
export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string }>;
}) {
  const params = await searchParams;
  const category = params.category ?? "all";
  const page = Number(params.page ?? "1");
  const data = await listBlueprints({ category, page, limit: 12 });

  const pageHref = (p: number) =>
    `/marketplace?${new URLSearchParams({ category, page: String(p) }).toString()}`;

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-10 lg:py-16">
      <header className="max-w-2xl">
        <p className="text-sm font-semibold text-[var(--tenant-accent)]">مارکت‌پلیس ایجنت‌ها</p>
        <h1 className="mt-2 text-2xl font-black sm:text-3xl">استخدام ایجنت تخصصی برای سازمان شما</h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">
          هر ایجنت با یک تراکنش، ماژول‌های موردنیاز، فرم‌ها، جداول، گردش‌کارها و KPIهای آماده را در فضای کاری شما فعال می‌کند.
        </p>
      </header>

      <div className="mt-8 flex flex-wrap gap-2">
        {categories.map((c) => (
          <a
            key={c.key}
            href={c.key === "all" ? "/marketplace" : `/marketplace?category=${c.key}`}
            className={`min-h-10 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-300 ease-out hover:-translate-y-0.5 ${
              category === c.key
                ? "border-[var(--tenant-accent)] text-[var(--tenant-accent)]"
                : "border-zinc-200 text-muted-foreground dark:border-white/10"
            }`}
          >
            {c.label}
          </a>
        ))}
      </div>

      {data.items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-10 text-center shadow-xs dark:border-white/10 dark:bg-zinc-900/90">
          <p className="text-sm leading-7 text-muted-foreground">ایجنتی در این دسته‌بندی یافت نشد.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((b) => (
            <Card key={b.slug} className="border-zinc-200 bg-white shadow-xs transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-md dark:border-white/10 dark:bg-zinc-900/90">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg font-black">
                  <Sparkles className="size-4 text-[var(--tenant-accent)]" aria-hidden="true" />
                  {b.title}
                </CardTitle>
                <CardDescription className="leading-7">
                  ماژول‌های موردنیاز:{" "}
                  <bdi dir="ltr" className="font-mono">{b.requiredModules.join("، ")}</bdi>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col items-start gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{b.category}</Badge>
                  <Badge variant="outline">
                    <bdi dir="ltr" className="font-mono tabular-nums">{b.version}</bdi>
                  </Badge>
                </div>
                <HireAgentButton slug={b.slug} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <nav className="mt-10 flex items-center justify-center gap-2" aria-label="صفحه‌بندی">
        {Array.from({ length: data.totalPages }).map((_, i) => {
          const p = i + 1;
          const active = p === page;
          return (
            <a
              key={p}
              href={pageHref(p)}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "inline-flex min-h-11 items-center rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950"
                  : "inline-flex min-h-11 items-center rounded-lg border border-zinc-200 px-4 py-2 text-xs font-semibold text-muted-foreground dark:border-white/10"
              }
            >
              {p}
            </a>
          );
        })}
      </nav>
    </div>
  );
}

