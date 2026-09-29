"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { hasLiveSession } from "@/lib/auth-api";
import { ApiError } from "@/lib/auth-client";
import { hireAgent } from "@/lib/marketplace-api";

/**
 * Hire CTA for the public marketplace (DS §3.2). If the visitor is signed in,
 * hire the agent in-place; otherwise redirect to `/auth` and return to the
 * marketplace afterwards (the workspace owns its own authentication).
 */
export function HireAgentButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  async function onClick() {
    setMessage(null);
    setLoading(true);
    setIsError(false);
    try {
      // `noroset_session` is httpOnly, so probe the backend instead of document.cookie.
      if (!(await hasLiveSession())) {
        router.push("/auth?mode=password&next=%2Fmarketplace");
        return;
      }
      await hireAgent(slug);
      setMessage("ایجنت با موفقیت استخدام شد. در حال انتقال به فضای کاری…");
      setTimeout(() => router.push("/norocore"), 900);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.push("/auth?mode=password&next=%2Fmarketplace");
        return;
      }
      setIsError(true);
      setMessage(e instanceof ApiError ? e.message : "خطا در استخدام ایجنت.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={onClick} loading={loading} className="min-h-11">
        <Sparkles className="size-4" aria-hidden="true" />
        استخدام ایجنت
      </Button>
      {message && (
        <p className={isError ? "text-xs text-destructive" : "text-xs text-success"} aria-live="polite">
          {message}
        </p>
      )}
    </div>
  );
}
