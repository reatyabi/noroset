import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "ورود / ثبت‌نام | نوروست",
  description: "ورود یا ثبت‌نام در پلتفرم نوروست با شماره موبایل یا رمز عبور.",
  alternates: { canonical: "/auth" },
};

export default function AuthRouteLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
