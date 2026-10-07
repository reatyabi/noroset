import { BadgeCheck } from "lucide-react";

import { fetchPublicForm } from "@/lib/public-form-api";

import { PublicFormShell } from "../_components/public-form-shell";

/**
 * `/f/[slug]` — public external submission route (Vertical Slice 11, Pillar 2).
 *
 * Renders a single published form for unauthenticated external users (orders,
 * registrations, …). Server-rendered so the definition is fetched with zero
 * client auth; the interactive shell is a client component that posts to
 * `POST /api/public/forms/:slug`.
 */
export default async function PublicFormPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const form = await fetchPublicForm(slug);

  if (!form) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
        <h1 className="text-xl font-black">فرم در دسترس نیست</h1>
        <p className="text-sm leading-7 text-muted-foreground">
          این فرم حذف شده، منتشر نشده یا لینک آن نامعتبر است.
        </p>
        <p className="text-xs text-muted-foreground">
          شناسه:{" "}
          <bdi dir="ltr" className="font-mono tabular-nums">
            {slug}
          </bdi>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-10 sm:py-14">
      <header className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-[var(--tenant-primary-light)] text-xl font-black text-white dark:bg-[var(--tenant-primary-dark)] dark:text-zinc-950">
          {(form.tenant.name || form.tenant.slug).slice(0, 1).toUpperCase()}
        </span>
        <h1 className="flex items-center gap-1.5 text-lg font-black">
          {form.tenant.name}
          <BadgeCheck className="size-4 text-[var(--tenant-primary-dark)]" aria-hidden="true" />
        </h1>
        {form.description && (
          <p className="max-w-sm text-xs leading-6 text-muted-foreground">{form.description}</p>
        )}
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-black text-zinc-900 dark:text-zinc-100">{form.title}</h2>
        <PublicFormShell form={form} />
      </section>
    </div>
  );
}
