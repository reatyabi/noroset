"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "#modules", label: "محصولات" },
  { href: "#platform", label: "پلتفرم" },
  { href: "#contact", label: "ارتباط با ما" },
];

export function SiteHeader() {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const updateHeader = () => setIsScrolled(window.scrollY > 16);

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  return (
    <header
      data-scrolled={isScrolled ? "true" : "false"}
      className={cn(
        "sticky top-0 z-50 w-full border-b border-transparent bg-transparent transition-all duration-300 ease-out",
        isScrolled &&
          "border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-sm backdrop-blur-md backdrop-saturate-150",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="صفحه اصلی نوروست">
          <span className="grid size-9 place-items-center rounded-md bg-[var(--tenant-accent)] text-sm font-bold text-primary-foreground shadow-sm">
            ن
          </span>
          <span className="text-lg font-bold">نوروست</span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex" aria-label="ناوبری اصلی">
          {navigation.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="transition-all duration-300 ease-out hover:-translate-y-0.5 hover:text-[var(--tenant-accent)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <HeaderAuthCta isScrolled={isScrolled} />
      </div>
    </header>
  );
}

/**
 * Auth-aware CTA in the public marketing header (Surface 2). Routes to the
 * login gateway when unauthenticated, or to `/core` when a live session
 * exists (label flips to "ورود به کارتابل").
 */
function HeaderAuthCta({ isScrolled }: { isScrolled: boolean }) {
  const { authenticated, loading } = useSession();

  if (loading) {
    return <Skeleton className="h-7 w-28 rounded-md" />;
  }

  return (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={<Link href={authenticated ? "/core" : "/auth/login"} />}
      className={cn(isScrolled ? "bg-[var(--glass-bg-subtle)]" : "bg-[var(--glass-bg)]")}
    >
      {authenticated ? "ورود به کارتابل" : "ورود به سامانه"}
    </Button>
  );
}
