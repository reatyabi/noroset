import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { NoroReportView } from "@/components/workspace/nororeport-view";

/**
 * `NoroReportView` reads `?tab=overview|builder|diagnostics` via
 * `useSearchParams`, so it must sit inside a Suspense boundary for the App
 * Router's static prerender pass (same pattern as `/flow` and `/data`).
 */
export default function NoroReportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <NoroReportView />
    </Suspense>
  );
}
