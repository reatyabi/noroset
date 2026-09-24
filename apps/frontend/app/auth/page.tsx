import { Suspense } from "react";
import type { Viewport } from "next";

import { AuthLayoutFallback, AuthWizard } from "@/components/module/auth";

export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
};

export default function AuthPage() {
  return (
    <Suspense fallback={<AuthLayoutFallback />}>
      <AuthWizard />
    </Suspense>
  );
}
