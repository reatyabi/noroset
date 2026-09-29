import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { NoroDataView } from "@/components/workspace/norodata-view";

/**
 * `NoroDataView` reads `?view=` via `useSearchParams`, so it must sit inside a
 * Suspense boundary for the App Router's static prerender pass.
 */
export default function NoroDataPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <NoroDataView />
    </Suspense>
  );
}
