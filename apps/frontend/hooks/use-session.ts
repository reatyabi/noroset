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
 * real credential). `readAuthSession()` seeds the state so the UI can paint a
 * name immediately instead of flashing a placeholder.
 */
export function useSession() {
  const [user, setUser] = useState<AuthUser | null>(() => readAuthSession());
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
