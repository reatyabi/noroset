"use client";

import type { ReactNode } from "react";
import { Database, FileText, GitBranch, type LucideIcon } from "lucide-react";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function AuthLayout({ children, className }: { children: ReactNode; className?: string }) {
  const modules: Array<[LucideIcon, string]> = [
    [FileText, "نوروفرم"],
    [GitBranch, "نوروفلو"],
    [Database, "نورودیتا"],
  ];

  return (
    <div
      className={cn(
        "relative isolate flex min-h-svh w-full items-center justify-center overflow-hidden bg-[var(--paper)] px-5 py-8 sm:px-8",
        className
      )}
    >
      <div className="absolute inset-x-0 top-0 -z-10 h-2 bg-[var(--tenant-bg)]" />
      <div className="pointer-events-none absolute inset-0 -z-20 noro-flow-canvas opacity-55" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_70%_16%,color-mix(in_srgb,var(--tenant-accent)_16%,transparent),transparent_32%),linear-gradient(180deg,color-mix(in_srgb,var(--paper)_88%,transparent),color-mix(in_srgb,var(--paper)_96%,transparent))]" />

      <div className="grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[1fr_28rem]">
        <section className="hidden lg:block">
          <p className="text-sm font-semibold text-primary">درگاه هویت نوروست</p>
          <h2 className="mt-3 max-w-lg text-4xl font-black leading-[1.45] text-foreground">
            ورود امن به فضای کاری فرم، فرایند و داده
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-8 text-muted-foreground">
            حساب شما بین ماژول‌های نوروفرم، نوروفلو و نورودیتا مشترک است و بعد از ورود به مقصد کاری خود بازمی‌گردید.
          </p>
          <div className="mt-8 grid max-w-2xl gap-3 sm:grid-cols-3">
            {modules.map(([Icon, label]) => (
              <div key={label} className="glass-island flex items-center gap-3 px-3 py-3 [--island-radius:var(--radius-island-comfortable)]">
                <span className="grid size-9 place-items-center rounded-md bg-primary/10 text-primary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="flex justify-center lg:justify-end">{children}</div>
      </div>
    </div>
  );
}

export function AuthLayoutFallback() {
  return (
    <AuthLayout>
      <div className="flex items-center gap-2 rounded-md bg-[var(--glass-bg)] px-4 py-3 text-sm text-muted-foreground shadow-sm">
        <Spinner className="size-4" />
        در حال بارگذاری...
      </div>
    </AuthLayout>
  );
}
