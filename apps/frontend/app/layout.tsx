import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "نوروست | پلتفرم فرایندهای سازمانی",
  description: "پلتفرم چندمستاجری مدیریت فرایندهای کسب‌وکار",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fa-IR" dir="rtl" className="h-full antialiased">
      <body className="min-h-full bg-[var(--paper)] text-[var(--tenant-ink)]">
        <main className="min-h-screen w-full overflow-x-clip">{children}</main>
      </body>
    </html>
  );
}
