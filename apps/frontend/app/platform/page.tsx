"use client";

import { PlatformStudio } from "@/components/platform/platform-studio";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";

/**
 * "NoroSet OS" SuperAdmin route (independent top-level `/platform`).
 *
 * Gated to `SUPER_ADMIN` at the edge of the component (the authoritative check
 * lives in the backend `PlatformStudioService.requireSuperAdmin`). The page
 * renders the studio body only — the Admin Suite Bar and outer chrome are owned
 * by `app/platform/layout.tsx`, so there is no workspace Mica surface here.
 * While the session resolves, a geometry-matched skeleton keeps CLS at zero.
 */
export default function PlatformPage() {
  const { user, loading } = useSession();

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-4">
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  return <PlatformStudio canAccess={user?.roleName === "SUPER_ADMIN"} />;
}
