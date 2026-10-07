import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { NoroFlowView } from "@/components/workspace/noroflow-view";

/**
 * `NoroFlowView` reads `?tab=inbox|studio|radar` via `useSearchParams`, so it
 * must sit inside a Suspense boundary for the App Router's static prerender
 * pass (same pattern as `/data`).
 */
export default function NoroFlowPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <NoroFlowView />
    </Suspense>
  );
}
