import type { Metadata } from "next";
import type { ReactNode } from "react";

import { PlatformShell } from "@/components/platform/platform-shell";

export const metadata: Metadata = {
  title: "NoroSet OS — پنل پلتفرم | نوروست",
  description: "استودیوی مدیریت سراسری پلتفرم نوروست (مدیران ارشد پلتفرم).",
  alternates: { canonical: "/platform" },
};

/**
 * Independent top-level layout for `/platform` (Vertical Slice 10).
 *
 * This route is deliberately OUTSIDE the `(workspace)` route group: the platform
 * studio is a global, cross-tenant admin context with its own Admin Suite Bar
 * (no tenant switcher, no Windows 11 wallpaper/taskbar). It reuses only the root
 * `DirectionProvider` from `app/layout.tsx`.
 */
export default function PlatformLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <PlatformShell>{children}</PlatformShell>;
}
