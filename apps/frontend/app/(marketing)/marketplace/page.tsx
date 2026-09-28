import type { Metadata } from "next";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "مارکت‌پلیس ایجنت‌ها | نوروست",
  description: "استخدام ایجنت‌های هوش مصنوعی تخصصی از کاتالوگ سراسری نوروست.",
};

/**
 * Marketplace (DS §3.2 + DS §4): public `catalog_agent_blueprints` listing with
 * category filter pills and SEO-crawlable numbered pagination (`<a href="?page=2">`).
 */
const blueprints = [
  { slug: "finance-controller", title: "کنترلر مالی", category: "finance", requiredModules: ["NOROFORM", "NORODATA"] },
  { slug: "hr-onboarding", title: "ایجنت جذب نیرو", category: "hr", requiredModules: ["NOROFORM", "NOROFLOW"] },
  { slug: "support-triage", title: "تریج پشتیبانی", category: "support", requiredModules: ["NOROFLOW", "NOROREPORT"] },
  { slug: "sales-pipeline", title: "پایش قیف فروش", category: "sales", requiredModules: ["NORODATA", "NOROREPORT"] },
  { slug: "procurement-audit", title: "حسابرسی خرید", category: "finance", requiredModules: ["NOROLINK", "NORODATA"] },
  { slug: "inventory-watch", title: "پایش انبار", category: "operations", requiredModules: ["NORODATA", "NOROFLOW"] },
];

const categories = [
  { key: "all", label: "همه" },
  { key: "finance", label: "مالی" },
  { key: "hr", label: "منابع انسانی" },
  { key: "support", label: "پشتیبانی" },
  { key: "sales", label: "فروش" },
  { key: "operations", label: "عملیات" },
];

export default function MarketplacePage() {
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
            href={`?category=${c.key}`}
            className="min-h-10 rounded-full border border-zinc-200 px-4 py-2 text-xs font-semibold text-muted-foreground transition-all duration-300 ease-out hover:-translate-y-0.5 hover:text-[var(--tenant-accent)] dark:border-white/10"
          >
            {c.label}
          </a>
        ))}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {blueprints.map((b) => (
          <Card key={b.slug} className="border-zinc-200 bg-white shadow-xs transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-md dark:border-white/10 dark:bg-zinc-900/90">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg font-black">
                <Sparkles className="size-4 text-[var(--tenant-accent)]" aria-hidden="true" />
                {b.title}
              </CardTitle>
              <CardDescription className="leading-7">
                ماژول‌های موردنیاز: {b.requiredModules.join("، ")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Badge variant="secondary">{b.category}</Badge>
            </CardContent>
          </Card>
        ))}
      </div>

      <nav className="mt-10 flex items-center justify-center gap-2" aria-label="صفحه‌بندی">
        <a href="?page=1" className="inline-flex min-h-11 items-center rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950">
          ۱
        </a>
        <a href="?page=2" className="inline-flex min-h-11 items-center rounded-lg border border-zinc-200 px-4 py-2 text-xs font-semibold text-muted-foreground dark:border-white/10">
          ۲
        </a>
        <Button variant="outline" size="sm" className="min-h-11">
          صفحه بعد
        </Button>
      </nav>
    </div>
  );
}
