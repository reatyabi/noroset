"use client";

import { Fragment, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  Link2,
  Menu,
  UserCog,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SidebarChild = {
  href: string;
  label: string;
};

type SidebarItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  children?: SidebarChild[];
};

const sidebarItems: SidebarItem[] = [
  {
    href: "/ac",
    label: "حساب کاربری",
    icon: UserRound,
    children: [
      { href: "/ac/pro", label: "پروفایل" },
      { href: "/ac/sec", label: "امنیت" },
      { href: "/ac/sub", label: "اشتراک ها و پرداخت ها" },
      { href: "/ac/mes", label: "پیام ها" },
    ],
  },
  {
    href: "/link",
    label: "نورولینک",
    icon: Link2,
    children: [
      { href: "/link/example", label: "صفحه های من" },
      { href: "/link/report/example", label: "آمار صفحه ها" },
    ],
  },
  {
    href: "/admin",
    label: "مدیریت پلتفرم",
    icon: UserCog,
    children: [
      { href: "/admin/users", label: "کاربران" },
      { href: "/admin/modules", label: "ماژول ها" },
      { href: "/admin/plans", label: "پلن ها" },
    ],
  },
];

function normalizePathname(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }

  return pathname;
}

function isDynamicLinkMatch(pathname: string, href: string) {
  if (href === "/link/example") {
    return /^\/link\/[^/]+$/.test(pathname);
  }

  if (href === "/link/report/example") {
    return /^\/link\/report\/[^/]+$/.test(pathname);
  }

  return false;
}

function isHrefActive(pathname: string, href: string) {
  return pathname === href || isDynamicLinkMatch(pathname, href);
}

function isItemActive(pathname: string, item: SidebarItem) {
  return isHrefActive(pathname, item.href) || Boolean(item.children?.some((child) => isHrefActive(pathname, child.href)));
}

function BrandMark({ expanded = false }: { expanded?: boolean }) {
  return (
    <div dir="rtl" className="flex min-h-16 items-center justify-center gap-0 text-right transition-all duration-300 group-hover/sidebar:justify-start group-hover/sidebar:gap-3 group-focus-within/sidebar:justify-start group-focus-within/sidebar:gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--tenant-accent)] text-base font-black text-primary-foreground shadow-[0_10px_24px_color-mix(in_srgb,var(--tenant-accent)_28%,transparent)]">
        ن
      </span>
      <span
        className={cn(
          "origin-right overflow-hidden whitespace-nowrap text-right text-lg font-black text-foreground transition-all duration-300 ease-out",
          expanded ? "max-w-40 translate-x-0 opacity-100" : "max-w-0 translate-x-2 opacity-0",
          "group-hover/sidebar:max-w-40 group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:max-w-40 group-focus-within/sidebar:translate-x-0 group-focus-within/sidebar:opacity-100",
        )}
      >
        سیستم مدیریت
      </span>
    </div>
  );
}

function DesktopSidebarItem({
  expanded,
  item,
  open,
  onToggle,
  pathname,
}: {
  expanded: boolean;
  item: SidebarItem;
  open: boolean;
  onToggle: () => void;
  pathname: string;
}) {
  const Icon = item.icon;
  const hasChildren = Boolean(item.children?.length);
  const isOpen = expanded && open;
  const active = isItemActive(pathname, item);

  return (
    <div dir="rtl" className="text-right">
      {hasChildren ? (
        <div
          className={cn(
            "mx-auto grid h-14 w-12 grid-cols-1 items-center justify-items-center gap-0 overflow-hidden rounded-xl px-0 text-muted-foreground shadow-none transition-all duration-300 ease-out hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent)]",
            "group-hover/sidebar:w-full group-hover/sidebar:grid-cols-[minmax(0,1fr)_20px] group-hover/sidebar:gap-3 group-hover/sidebar:px-2 group-focus-within/sidebar:w-full group-focus-within/sidebar:grid-cols-[minmax(0,1fr)_20px] group-focus-within/sidebar:gap-3 group-focus-within/sidebar:px-2",
            active && "bg-[var(--tenant-accent-soft)] font-bold text-[var(--tenant-accent)]",
          )}
        >
          <a
            href={item.href}
            aria-current={isHrefActive(pathname, item.href) ? "page" : undefined}
            className="grid min-w-0 grid-cols-1 items-center justify-items-center gap-0 text-inherit transition-all duration-300 ease-out group-hover/sidebar:w-full group-hover/sidebar:grid-cols-[24px_minmax(0,1fr)] group-hover/sidebar:gap-3 group-focus-within/sidebar:w-full group-focus-within/sidebar:grid-cols-[24px_minmax(0,1fr)] group-focus-within/sidebar:gap-3"
          >
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <span className="absolute min-w-0 justify-self-stretch translate-x-2 overflow-hidden whitespace-nowrap text-right text-base opacity-0 transition-all duration-300 ease-out group-hover/sidebar:static group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:static group-focus-within/sidebar:translate-x-0 group-focus-within/sidebar:opacity-100">
              {item.label}
            </span>
          </a>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={(isOpen ? "بستن " : "باز کردن ") + item.label}
            aria-expanded={isOpen}
            aria-disabled={!expanded}
            tabIndex={expanded ? 0 : -1}
            onClick={() => {
              if (expanded) {
                onToggle();
              }
            }}
            className="absolute size-8 rounded-lg p-0 text-current opacity-0 shadow-none transition-all duration-300 ease-out hover:translate-y-0 hover:bg-transparent hover:text-current hover:shadow-none group-hover/sidebar:static group-hover/sidebar:opacity-70 group-focus-within/sidebar:static group-focus-within/sidebar:opacity-70"
          >
            <ChevronDown className={cn("size-4 transition-transform duration-300", isOpen && "rotate-180")} aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <a
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "mx-auto grid h-14 w-12 grid-cols-1 items-center justify-items-center gap-0 overflow-hidden rounded-xl px-0 text-muted-foreground transition-all duration-300 ease-out",
            "hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent)]",
            "group-hover/sidebar:w-full group-hover/sidebar:grid-cols-[24px_minmax(0,1fr)_20px] group-hover/sidebar:gap-3 group-hover/sidebar:px-2 group-focus-within/sidebar:w-full group-focus-within/sidebar:grid-cols-[24px_minmax(0,1fr)_20px] group-focus-within/sidebar:gap-3 group-focus-within/sidebar:px-2",
            active && "bg-[var(--tenant-accent-soft)] font-bold text-[var(--tenant-accent)]",
          )}
        >
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          <span className="absolute min-w-0 justify-self-stretch translate-x-2 overflow-hidden whitespace-nowrap text-right text-base opacity-0 transition-all duration-300 ease-out group-hover/sidebar:static group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:static group-focus-within/sidebar:translate-x-0 group-focus-within/sidebar:opacity-100">
            {item.label}
          </span>
          <span className="absolute group-hover/sidebar:static group-focus-within/sidebar:static" aria-hidden="true" />
        </a>
      )}

      {hasChildren && (
        <div
          className={cn(
            "grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out",
            isOpen && "grid-rows-[1fr]",
          )}
        >
          <div className="overflow-hidden">
            <div className={cn("mt-1 space-y-1 pb-2 ps-11 opacity-0 transition-all duration-300 ease-out", isOpen && "opacity-100")}>
              {item.children?.map((child) => {
                const childActive = isHrefActive(pathname, child.href);

                return (
                  <a
                    key={child.href}
                    href={child.href}
                    dir="rtl"
                    tabIndex={isOpen ? 0 : -1}
                    aria-current={childActive ? "page" : undefined}
                    className={cn(
                      "block rounded-xl px-3 py-2 text-right text-sm font-medium text-muted-foreground transition-all duration-300 ease-out hover:bg-muted hover:text-foreground",
                      childActive && "bg-muted font-bold text-foreground",
                    )}
                  >
                    {child.label}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileSidebarItem({ item, onNavigate, pathname }: { item: SidebarItem; onNavigate: () => void; pathname: string }) {
  const Icon = item.icon;
  const active = isItemActive(pathname, item);
  const [open, setOpen] = useState(Boolean(item.children?.length && active));

  return (
    <div dir="rtl" className="space-y-1 text-right">
      {item.children?.length ? (
        <div
          className={cn(
            "flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-muted-foreground transition-all duration-300 ease-out hover:bg-muted hover:text-foreground",
            active && "bg-[var(--tenant-accent-soft)] font-bold text-[var(--tenant-accent)]",
          )}
        >
          <a
            href={item.href}
            onClick={onNavigate}
            aria-current={isHrefActive(pathname, item.href) ? "page" : undefined}
            className="flex min-w-0 flex-1 items-center gap-3 text-right text-inherit"
          >
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">{item.label}</span>
          </a>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={(open ? "بستن " : "باز کردن ") + item.label}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="size-8 shrink-0 rounded-lg p-0 text-current opacity-60 shadow-none transition-all duration-300 ease-out hover:translate-y-0 hover:bg-transparent hover:text-current hover:shadow-none"
          >
            <ChevronDown className={cn("size-4 transition-transform duration-300", open && "rotate-180")} aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <a
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-h-12 w-full items-center justify-start gap-3 rounded-xl px-3 text-right text-muted-foreground transition-all duration-300 ease-out hover:bg-muted hover:text-foreground",
            active && "bg-[var(--tenant-accent-soft)] font-bold text-[var(--tenant-accent)]",
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
          {item.label}
        </a>
      )}

      {item.children?.length ? (
        <div className={cn("grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out", open && "grid-rows-[1fr]")}>
          <div className="overflow-hidden">
            <div className="space-y-1 ps-8">
              {item.children.map((child) => {
                const childActive = isHrefActive(pathname, child.href);

                return (
                  <a
                    key={child.href}
                    href={child.href}
                    dir="rtl"
                    onClick={onNavigate}
                    aria-current={childActive ? "page" : undefined}
                    className={cn(
                      "block rounded-xl px-3 py-2 text-right text-sm font-medium text-muted-foreground transition-all duration-300 ease-out hover:bg-muted hover:text-foreground",
                      childActive && "bg-muted font-bold text-foreground",
                    )}
                  >
                    {child.label}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AppSidebar() {
  const pathname = normalizePathname(usePathname());
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);

  return (
    <Fragment>
      <aside
        dir="rtl"
        data-expanded={desktopExpanded}
        aria-label="منوی اصلی سامانه"
        onMouseEnter={() => setDesktopExpanded(true)}
        onMouseLeave={() => {
          setDesktopExpanded(false);
          setOpenSection(null);
        }}
        onFocus={() => setDesktopExpanded(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setDesktopExpanded(false);
            setOpenSection(null);
          }
        }}
        className={cn(
          "group/sidebar fixed top-4 right-0 z-40 hidden h-[calc(100svh-2rem)] w-20 will-change-[width,right] border border-transparent bg-transparent px-4 py-7 text-right transition-[width,right,border-radius,background-color,border-color,box-shadow] duration-200 ease-out after:absolute after:-inset-y-4 after:-right-5 after:w-6 after:content-[''] lg:block",
          "hover:right-4 hover:w-[360px] hover:rounded-2xl hover:border-[var(--glass-border)] hover:bg-[var(--glass-bg-strong)] hover:shadow-[0_28px_70px_rgb(36_36_36/14%)]",
          "focus-within:right-4 focus-within:w-[360px] focus-within:rounded-2xl focus-within:border-[var(--glass-border)] focus-within:bg-[var(--glass-bg-strong)] focus-within:shadow-[0_28px_70px_rgb(36_36_36/14%)]",
        )}
      >
        <span aria-hidden="true" className="absolute -top-4 inset-x-0 h-4" />
        <span aria-hidden="true" className="absolute -bottom-4 inset-x-0 h-4" />
        <div className="flex h-full flex-col overflow-hidden">
          <BrandMark />

          <nav className="mt-8 space-y-2" aria-label="ماژول‌ها و صفحات">
            {sidebarItems.map((item) => (
              <DesktopSidebarItem
                key={item.href}
                expanded={desktopExpanded}
                item={item}
                pathname={pathname}
                open={openSection === item.href || isItemActive(pathname, item)}
                onToggle={() => setOpenSection((current) => (current === item.href ? null : item.href))}
              />
            ))}
          </nav>

          <div className="mt-auto border-t border-transparent pt-5 transition-colors duration-300 group-hover/sidebar:border-border group-focus-within/sidebar:border-border">
            <div className="flex items-center justify-center gap-0 transition-all duration-300 group-hover/sidebar:justify-start group-hover/sidebar:gap-3 group-focus-within/sidebar:justify-start group-focus-within/sidebar:gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-sm font-bold text-foreground">
                ک
              </span>
              <div className="min-w-0 translate-x-2 overflow-hidden text-right opacity-0 transition-all duration-300 group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:translate-x-0 group-focus-within/sidebar:opacity-100">
                <p className="truncate text-sm font-bold text-foreground">کاربر تستی</p>
                <p className="truncate text-xs text-muted-foreground">مدیر سیستم</p>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <header dir="rtl" className="fixed inset-x-0 top-0 z-40 border-b border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur-md lg:hidden">
        <div className="flex h-16 items-center justify-between px-4">
          <a href="#" className="flex items-center gap-3 text-right" aria-label="صفحه اصلی نوروست">
            <span className="grid size-9 place-items-center rounded-xl bg-[var(--tenant-accent)] text-sm font-bold text-primary-foreground shadow-sm">
              ن
            </span>
            <span className="text-base font-bold text-foreground">نوروست</span>
          </a>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={mobileOpen ? "بستن منو" : "باز کردن منو"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
            className="bg-[var(--glass-bg-strong)] shadow-sm backdrop-blur"
          >
            {mobileOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <Fragment>
            <motion.div
              role="presentation"
              className="fixed inset-0 z-50 bg-foreground/35 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              dir="rtl"
              aria-label="منوی اصلی موبایل"
              className="fixed inset-y-0 right-0 z-50 flex w-1/2 flex-col overflow-hidden border-s border-[var(--glass-border)] bg-[var(--glass-bg-strong)] p-5 text-right shadow-[0_24px_64px_rgb(36_36_36/18%)] backdrop-blur-md lg:hidden"
              initial={{ x: "100%", opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
            >
              <div className="flex items-center justify-between">
                <BrandMark expanded />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="بستن منو"
                  onClick={() => setMobileOpen(false)}
                >
                  <X className="size-5" aria-hidden="true" />
                </Button>
              </div>
              <nav className="mt-7 space-y-1 overflow-y-auto pb-4" aria-label="ماژول‌ها و صفحات موبایل">
                {sidebarItems.map((item) => (
                  <MobileSidebarItem key={item.href} item={item} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
                ))}
              </nav>
            </motion.aside>
          </Fragment>
        )}
      </AnimatePresence>
    </Fragment>
  );
}
