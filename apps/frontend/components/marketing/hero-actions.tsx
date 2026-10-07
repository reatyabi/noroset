"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";

/**
 * Auth-aware CTA cluster for the public landing hero (Surface 2 — DS §3.2).
 *
 * - Unauthenticated: the primary CTA routes to the registration gateway.
 * - Authenticated: the primary CTA flips its label to "ورود به کارتابل" and
 *   routes directly to `/core` (the workspace owns its own auth guard).
 */
export function HeroActions() {
  const { authenticated, loading } = useSession();

  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {loading ? (
        <>
          <Skeleton className="h-9 w-44 rounded-md" />
          <Skeleton className="h-9 w-40 rounded-md" />
        </>
      ) : (
        <>
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href={authenticated ? "/core" : "/auth?mode=register"} />}
          >
            {authenticated ? "ورود به کارتابل" : "شروع همکاری"}
            <ArrowLeft data-icon="inline-end" className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="bg-white dark:bg-zinc-900"
            nativeButton={false}
            render={<Link href="#modules" />}
          >
            مشاهده پلتفرم
          </Button>
        </>
      )}
    </div>
  );
}
