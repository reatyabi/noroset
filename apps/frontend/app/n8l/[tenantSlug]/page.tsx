import { ArrowUpRight, BadgeCheck, FileText, QrCode } from "lucide-react";

import { fetchN8lPublic } from "@/lib/n8l-api";

import { PublicFormCard } from "../_components/public-form-card";

export default async function N8lPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const data = await fetchN8lPublic(tenantSlug);

  if (!data) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
        <h1 className="text-xl font-black">سازمان یافت نشد</h1>
        <p className="text-sm leading-7 text-muted-foreground">
          لینک‌باکس این سازمان در دسترس نیست.
        </p>
      </div>
    );
  }

  const links = data.n8l.links ?? [];
  const bio = data.n8l.bio;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-12 sm:py-16">
      {/* Organization Identity Header */}
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-16 place-items-center rounded-2xl bg-[var(--tenant-primary-light)] text-2xl font-black text-white dark:bg-[var(--tenant-primary-dark)] dark:text-zinc-950">
          {(data.name || tenantSlug).slice(0, 1).toUpperCase()}
        </span>
        <h1 className="flex items-center gap-1.5 text-xl font-black">
          {data.name}
          <BadgeCheck className="size-5 text-[var(--tenant-accent)]" aria-hidden="true" />
        </h1>
        {bio && <p className="max-w-sm text-sm leading-7 text-muted-foreground">{bio}</p>}
      </header>

      {/* Link cards */}
      {links.length > 0 && (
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
      )}

      {/* Public forms */}
      {data.forms.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-sm font-black text-zinc-900 dark:text-zinc-100">
            <FileText className="size-4" aria-hidden="true" />
            فرم‌های عمومی
          </h2>
          {data.forms.map((form) => (
            <PublicFormCard
              key={form.id}
              tenantSlug={tenantSlug}
              schemaId={form.id}
              title={form.title}
              fieldsSchema={form.fieldsSchema}
            />
          ))}
        </section>
      )}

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
