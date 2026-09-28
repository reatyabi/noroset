import type { CSSProperties, ReactNode } from "react";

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

  const branding = {
    "--tenant-primary-light": "#0b57d0",
    "--tenant-primary-dark": "#3b82f6",
    "--radius": "1rem",
  } as CSSProperties;

  return (
    <div
      data-surface="n8l"
      data-tenant-slug={tenantSlug}
      className="min-h-screen bg-slate-50 dark:bg-zinc-950"
      style={branding}
    >
      {children}
    </div>
  );
}
