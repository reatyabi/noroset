import { ArrowUpRight, BadgeCheck, QrCode, Search } from "lucide-react";

interface LinkItem {
  id: string;
  label: string;
  href: string;
  group: "forms" | "support" | "login";
  featured?: boolean;
}

const links: LinkItem[] = [
  { id: "support", label: "پشتیبانی آنلاین", href: "https://example.com/support", group: "support" },
  { id: "public-form", label: "ثبت درخواست خدمات", href: "https://example.com/request", group: "forms" },
  { id: "staff-login", label: "ورود پرسنل", href: "https://app.noroset.com/norocore", group: "login" },
  { id: "newsletter", label: "عضویت در خبرنامه", href: "https://example.com/newsletter", group: "forms" },
  { id: "featured-app", label: "شروع همکاری", href: "https://example.com/onboarding", group: "forms", featured: true },
];

const groups = [
  { key: "all", label: "همه لینک‌ها" },
  { key: "forms", label: "فرم‌های عمومی" },
  { key: "support", label: "پشتیبانی" },
  { key: "login", label: "ورود پرسنل" },
];

export default async function N8lPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-12 sm:py-16">
      {/* Organization Identity Header */}
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-16 place-items-center rounded-2xl bg-[var(--tenant-primary-light)] text-2xl font-black text-white dark:bg-[var(--tenant-primary-dark)] dark:text-zinc-950">
          {tenantSlug.slice(0, 1).toUpperCase()}
        </span>
        <h1 className="flex items-center gap-1.5 text-xl font-black">
          {tenantSlug}
          <BadgeCheck className="size-5 text-[var(--tenant-accent)]" aria-hidden="true" />
        </h1>
        <p className="max-w-sm text-sm leading-7 text-muted-foreground">
          لینک‌های عمومی این سازمان را از این‌جا دنبال کنید.
        </p>
      </header>

      {/* Category filter pills (URL-synced group tabs) */}
      <nav className="flex flex-wrap justify-center gap-2" aria-label="دسته‌بندی لینک‌ها">
        {groups.map((g) => (
          <a
            key={g.key}
            href={`?group=${g.key}`}
            className="min-h-10 rounded-full border border-slate-200/90 bg-white px-4 py-2 text-xs font-semibold text-muted-foreground transition-all duration-300 ease-out hover:-translate-y-0.5 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {g.label}
          </a>
        ))}
      </nav>

      {/* Instant search (shown when links > 8) */}
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          inputMode="search"
          placeholder="جستجو در لینک‌ها…"
          className="min-h-11 w-full rounded-2xl border border-slate-200/90 bg-white ps-10 pe-4 text-sm shadow-xs outline-none transition-all duration-300 ease-out focus-visible:border-ring dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
        />
      </div>

      {/* Link cards */}
      <div className="flex flex-col gap-3">
        {links.map((link) =>
          link.featured ? (
            <a
              key={link.id}
              href={link.href}
              className="flex min-h-14 items-center justify-between rounded-2xl bg-[var(--tenant-primary-light)] p-4 font-bold text-white shadow-xs transition-transform active:scale-[0.99] dark:bg-[var(--tenant-primary-dark)] dark:text-zinc-950"
            >
              <span>{link.label}</span>
              <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            </a>
          ) : (
            <a
              key={link.id}
              href={link.href}
              className="flex min-h-14 items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all duration-300 ease-out hover:bg-slate-50/80 active:scale-[0.99] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800/80"
            >
              <span className="text-sm font-semibold">{link.label}</span>
              <ArrowUpRight className="size-4 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
            </a>
          ),
        )}
      </div>

      {/* QR share */}
      <button
        type="button"
        className="mx-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200/90 bg-white px-4 py-2 text-xs font-semibold text-muted-foreground transition-all duration-300 ease-out hover:-translate-y-0.5 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <QrCode className="size-4" aria-hidden="true" />
        اشتراک‌گذاری با کد QR
      </button>
    </div>
  );
}
