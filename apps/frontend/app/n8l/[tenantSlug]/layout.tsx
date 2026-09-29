import type { CSSProperties, ReactNode } from "react";

import { fetchN8lPublic } from "@/lib/n8l-api";

/**
 * Surface 3 (DS §3.3): zero-auth public Organization Link-Box served on
 * `*.n8l.ir` (or `n8l.ir/[tenantSlug]`). Binds `--tenant-primary-*`/`--radius`
 * to `tenants.branding_tokens` (fetched by `slug` without session/RLS auth).
 *
 * MUST NEVER import `(workspace)` layouts, auth/session providers, or internal
 * stores. Links that target the workspace perform a plain external redirect and
 * the workspace handles its own authentication.
 */
export default async function N8lLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const data = await fetchN8lPublic(tenantSlug);
  const branding = data?.brandingTokens ?? {};

  const primary = typeof branding.primary === "string" ? branding.primary : undefined;
  const primaryLight =
    (typeof branding.primaryLight === "string" ? branding.primaryLight : undefined) ?? primary ?? "#0b57d0";
  const primaryDark =
    (typeof branding.primaryDark === "string" ? branding.primaryDark : undefined) ?? primary ?? "#3b82f6";
  const radius = typeof branding.radius === "string" ? branding.radius : "1rem";

  const style = {
    "--tenant-primary-light": primaryLight,
    "--tenant-primary-dark": primaryDark,
    "--radius": radius,
  } as CSSProperties;

  return (
    <div
      data-surface="n8l"
      data-tenant-slug={tenantSlug}
      className="min-h-screen bg-slate-50 dark:bg-zinc-950"
      style={style}
    >
      {children}
    </div>
  );
}
