"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function MarketplaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-10">
      <Alert
        variant="danger"
        className="border-s-4 border-s-rose-600 bg-rose-500/15 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
        aria-live="assertive"
      >
        <AlertTitle>خطا در دریافت ایجنت‌ها</AlertTitle>
        <AlertDescription>
          <span>{error.message}</span>
          {error.digest && (
            <span className="mt-1 block">
              <bdi dir="ltr" className="font-mono tabular-nums">{error.digest}</bdi>
            </span>
          )}
          <Button variant="outline" size="sm" onClick={reset} className="mt-3">
            تلاش دوباره
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}
