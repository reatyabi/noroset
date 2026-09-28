import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-2.5 py-2 text-start text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pe-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-border bg-muted/45 text-foreground *:data-[slot=alert-description]:text-muted-foreground",
        neutral:
          "border-border bg-muted/45 text-foreground *:data-[slot=alert-description]:text-muted-foreground",
        success:
          "border-success/50 bg-success/10 text-success *:data-[slot=alert-description]:text-success/90 dark:border-success/60 dark:bg-success/15 dark:text-success dark:*:data-[slot=alert-description]:text-success/85",
        warning:
          "border-muted-foreground/25 bg-muted/45 text-muted-foreground *:data-[slot=alert-description]:text-muted-foreground dark:border-muted-foreground/30 dark:bg-muted/20 dark:text-muted-foreground dark:*:data-[slot=alert-description]:text-muted-foreground",
        danger:
          "border-destructive/50 bg-destructive/10 text-destructive *:data-[slot=alert-description]:text-destructive/90 dark:border-destructive/60 dark:bg-destructive/15 dark:text-destructive dark:*:data-[slot=alert-description]:text-destructive/85",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-sm text-balance md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
        className
      )}
      {...props}
    />
  );
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("absolute end-2 top-2", className)}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
