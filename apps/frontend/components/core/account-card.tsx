import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ChevronLeft, type LucideIcon } from "lucide-react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type AccountCardBreadcrumbItem = {
  label: string;
  href?: string;
};

export type AccountCardQuickAction = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

export type AccountCardFooterAction = {
  label: string;
  href: string;
  icon?: LucideIcon;
};

export type AccountCardProps = {
  title: string;
  breadcrumbs: AccountCardBreadcrumbItem[];
  children?: ReactNode;
  quickAction?: AccountCardQuickAction;
  footerActions?: AccountCardFooterAction[];
  className?: string;
  contentClassName?: string;
  footerClassName?: string;
};

function AccountBreadcrumbs({ items }: { items: AccountCardBreadcrumbItem[] }) {
  return (
    <Breadcrumb dir="rtl">
      <BreadcrumbList className="justify-end gap-1 text-xs font-medium sm:text-sm">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <Fragment key={item.label + "-" + index}>
              <BreadcrumbItem>
                {item.href && !isLast ? (
                  <BreadcrumbLink
                    href={item.href}
                    className="text-muted-foreground no-underline hover:text-[var(--tenant-accent)] hover:no-underline"
                  >
                    {item.label}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="font-bold text-foreground">{item.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
              {!isLast ? <BreadcrumbSeparator className="text-muted-foreground/70" /> : null}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function AccountQuickAction({ action }: { action: AccountCardQuickAction }) {
  const Icon = action.icon;

  return (
    <Link
      href={action.href}
      className={cn(
        "group/account-quick-action inline-flex min-w-0 items-center gap-3 rounded-[var(--radius-island-compact)] p-1.5 text-right no-underline outline-none transition-all duration-300 ease-out",
        "hover:bg-[var(--glass-bg-subtle)] hover:no-underline focus-visible:ring-3 focus-visible:ring-ring/30"
      )}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)] transition-colors group-hover/account-quick-action:bg-[var(--tenant-accent)] group-hover/account-quick-action:text-primary-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="grid min-w-0 gap-1">
        <span className="truncate text-sm font-bold leading-5 text-foreground no-underline">
          {action.title}
        </span>
        <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">
          {action.description}
        </span>
      </span>
    </Link>
  );
}

function AccountCardFooterActionLink({ action }: { action: AccountCardFooterAction }) {
  const Icon = action.icon ?? ChevronLeft;

  return (
    <Link
      href={action.href}
      className={cn(
        "inline-flex min-h-8 min-w-0 items-center justify-end gap-1.5 rounded-md px-2 text-right text-sm font-bold text-[var(--tenant-accent)] no-underline transition-colors",
        "hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent-hover)] hover:no-underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      )}
    >
      <span className="truncate">{action.label}</span>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

export function AccountCard({
  title,
  breadcrumbs,
  children,
  quickAction,
  footerActions = [],
  className,
  contentClassName,
  footerClassName,
}: AccountCardProps) {
  return (
    <section className={cn("w-full text-right", className)} dir="rtl">
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        {quickAction ? (
          <div className="order-2 sm:order-1 sm:max-w-xs">
            <AccountQuickAction action={quickAction} />
          </div>
        ) : null}

        <div className="order-1 grid min-w-0 gap-2 sm:order-2">
          <AccountBreadcrumbs items={breadcrumbs} />
          <h1 className="truncate font-heading text-2xl font-black leading-10 text-foreground sm:text-3xl">
            {title}
          </h1>
        </div>
      </div>

      <Card
        density="comfortable"
        className={cn(
          "min-h-[13rem] gap-0 border-border bg-[var(--glass-bg)] shadow-sm backdrop-blur-md",
          "hover:translate-y-0 hover:border-border hover:shadow-sm"
        )}
      >
        <CardContent className={cn("min-h-[10rem] flex-1 px-4 py-5 sm:px-6", contentClassName)}>
          {children}
        </CardContent>

        {footerActions.length > 0 ? (
          <CardFooter
            className={cn(
              "min-h-14 flex-row-reverse flex-wrap justify-end gap-2 border-t border-border bg-[var(--glass-bg-subtle)] px-4 py-3 text-right sm:px-6",
              footerClassName
            )}
          >
            {footerActions.map((action) => (
              <AccountCardFooterActionLink key={`${action.href}-${action.label}`} action={action} />
            ))}
          </CardFooter>
        ) : null}
      </Card>
    </section>
  );
}
