"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { getSession, logout as logoutRequest } from "@/lib/auth-api";
import {
  clearAuthSession,
  displayNameOf,
  platformRoleLabelOf,
  readAuthSession,
  writeAuthSession,
  type AuthUser,
} from "@/lib/auth-client";

export type SessionState = {
  user: AuthUser | null;
  loading: boolean;
  /** `true` once `GET /auth/me` has confirmed a live session (cookie-driven). */
  authenticated: boolean;
};

/**
 * Resolves the live session from `GET /auth/me` (the httpOnly cookie is the
 * real credential). The cached `readAuthSession()` copy seeds the state right
 * after mount so the UI can paint a name immediately instead of flashing a
 * placeholder — without desyncing the server-rendered markup.
 *
 * Hydration safety: the initial state MUST be identical on the server and on the
 * client's first render. The server cannot read `localStorage`, so `user` starts
 * as `null` on both and the cached copy is applied in an effect (one commit
 * later, still before the network round-trip resolves). Seeding synchronously in
 * the `useState` initializer would make the hydrated DOM disagree with the SSR
 * HTML (e.g. the SuperAdmin-only platform entry) and force React to regenerate
 * the tree.
 */
export function useSession() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const current = await getSession();
      setUser(current);
      setAuthenticated(true);
      writeAuthSession({ user: current });
    } catch {
      // 401 (or a network failure) means there is no usable session.
      setUser(null);
      setAuthenticated(false);
      clearAuthSession();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Seed the cached (non-authoritative) identity once, after hydration. The
    // functional updater never clobbers a value `refresh()` may have already
    // resolved, and never runs during SSR.
    const cached = readAuthSession();
    if (!cached) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUser((current) => current ?? cached);
  }, []);

  useEffect(() => {
    // External-system read; the synchronous `setLoading(true)` inside `refresh`
    // is intentional state reset for the request, not derived render state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  return { user, loading, authenticated, refresh };
}

/** Signs the user out (clears the cookie server-side) and returns to `/auth`. */
export function useLogout() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const signOut = useCallback(async () => {
    setPending(true);
    try {
      await logoutRequest();
    } finally {
      clearAuthSession();
      setPending(false);
      router.replace("/auth?mode=password");
      router.refresh();
    }
  }, [router]);

  return { signOut, pending };
}

export { displayNameOf, platformRoleLabelOf };
