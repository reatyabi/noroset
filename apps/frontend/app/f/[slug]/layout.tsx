import type { CSSProperties, ReactNode } from "react";

import { fetchPublicForm } from "@/lib/public-form-api";

/**
 * Public Form Gateway layout for `/f/[slug]` (Vertical Slice 11, Pillar 2).
 *
 * A zero-auth, zero-workspace-coupled surface. It binds the tenant's
 * `branding_tokens` to `--tenant-primary-*` exactly like the `n8l` Link-Box,
 * but is addressed by a DERIVED form slug so a single form can be shared as a
 * direct external submission link. It MUST NEVER import `(workspace)` layouts,
 * auth/session providers, or internal stores.
 *
 * A "light" canvas (`bg-slate-50` / `dark:bg-zinc-950`) keeps the form readable
 * in both themes (DS §3 Surface parity).
 */
export default async function PublicFormLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const form = await fetchPublicForm(slug);
  const branding = form?.tenant.brandingTokens ?? {};

  const primary = typeof branding.primary === "string" ? branding.primary : undefined;
  const primaryLight =
    (typeof branding.primaryLight === "string" ? branding.primaryLight : undefined) ??
    primary ??
    "#0b57d0";
  const primaryDark =
    (typeof branding.primaryDark === "string" ? branding.primaryDark : undefined) ??
    primary ??
    "#3b82f6";
  const radius = typeof branding.radius === "string" ? branding.radius : "1rem";

  const style = {
    "--tenant-primary-light": primaryLight,
    "--tenant-primary-dark": primaryDark,
    "--radius": radius,
  } as CSSProperties;

  return (
    <div
      data-surface="public-form"
      className="min-h-[100dvh] bg-slate-50 pb-16 dark:bg-zinc-950"
      style={style}
    >
      {children}
    </div>
  );
}
