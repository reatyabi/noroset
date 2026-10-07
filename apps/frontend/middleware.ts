import { NextResponse, type NextRequest } from "next/server";

/** Name of the httpOnly session cookie the backend sets on `/auth/*`. */
const SESSION_COOKIE_NAME = "noroset_session";

/** Public Link-Box host suffix (`*.n8l.ir`). */
const N8L_HOST_SUFFIX = ".n8l.ir";

/** Workspace routes protected by the tenant auth guard. */
const WORKSPACE_PREFIXES = [
  "/core",
  "/form",
  "/data",
  "/flow",
  "/link",
  "/report",
  "/file",
  /**
   * `/platform` is an INDEPENDENT top-level route (outside the `(workspace)`
   * group) — it is listed here only so the edge guard still requires a session
   * cookie before the SuperAdmin panel is reached. The authoritative
   * `SUPER_ADMIN` check lives in the backend `PlatformStudioService`.
   */
  "/platform",
];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * DS-03: returns the tenant slug when the request host is a valid `*.n8l.ir`
 * subdomain (e.g. `acme.n8l.ir` → `acme`), otherwise `null`.
 */
function n8lSubdomainSlug(host: string): string | null {
  const h = host.split(":")[0]; // strip port (local/dev)
  if (!h.endsWith(N8L_HOST_SUFFIX)) return null;
  const slug = h.slice(0, -N8L_HOST_SUFFIX.length);
  return slug && !slug.includes(".") ? slug : null;
}

/**
 * Edge-level routing gate (DS-03).
 *
 * - `*.n8l.ir` and `/n8l/*` bypass auth entirely and resolve to the public
 *   Link-Box (zero-auth, zero-workspace coupling).
 * - Workspace routes are presence-gated on the session cookie. A token is only
 *   *presence*-checked here (the edge runtime cannot verify the HMAC or hit the
 *   database); the backend still validates the token on every API call, which
 *   remains the real authorization boundary.
 * - `/auth` is always reachable, even when a session cookie is present, so the
 *   login/register page can be opened independently (account switching, or
 *   recovery from a stale cookie). The page itself surfaces a "continue to
 *   workspace" affordance when a live session exists.
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = request.headers.get("host") ?? "";

  // DS-03 (1): `acme.n8l.ir` → rewrite transparently to `/n8l/<slug>`.
  const slug = n8lSubdomainSlug(host);
  if (slug) {
    const url = request.nextUrl.clone();
    url.pathname = `/n8l/${slug}${pathname === "/" ? "" : pathname}`;
    url.search = search;
    return NextResponse.rewrite(url);
  }

  // DS-03 (1): the explicit `/n8l/*` path is the public Link-Box — zero auth.
  if (matches(pathname, ["/n8l"])) {
    return NextResponse.next();
  }

  // Slice 11 (Pillar 2): `/f/<derived-slug>` is the public external submission
  // form — zero auth, zero workspace coupling, exactly like `/n8l`.
  if (matches(pathname, ["/f"])) {
    return NextResponse.next();
  }

  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (!hasSession && matches(pathname, WORKSPACE_PREFIXES)) {
    const loginUrl = new URL("/auth", request.url);
    loginUrl.searchParams.set("mode", "password");
    // Preserve the original destination so the wizard can bounce the user back.
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|api|media|.*\\..*).*)"],
};
