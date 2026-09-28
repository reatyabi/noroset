import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Card island variants.
 *
 * `density` is the skill-mandated page-density selector: it drives the island
 * radius from the shared density tokens (never an ad-hoc `rounded-*`) plus the
 * internal spacing that matches that density band.
 *
 * | density       | radius                   | spacing        | used by                              |
 * | ------------- | ------------------------ | -------------- | ------------------------------------ |
 * | `comfortable` | `--radius-island-comfortable` (14px) | `--spacing(6)` | NoroForm (Zen), profile forms        |
 * | `default`     | `--radius-island-default` (12px)     | `--spacing(5)` | dashboards, auth, landing, account   |
 * | `spatial`     | `--radius-island-spatial` (10px)     | `--spacing(4)` | NoroFlow canvas nodes                |
 * | `compact`     | `--radius-island-compact` (8px)      | `--spacing(3)` | NoroData / NoroReport dense surfaces  |
 *
 * The radius feeds the same `--island-radius` custom property that `.glass-island`
 * consumes, so a card and a glass island on the same page line up by default.
 */
const cardVariants = cva(
  "group/card flex flex-col gap-(--card-spacing) overflow-hidden bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 *:[img:first-child]:rounded-t-[var(--island-radius)] *:[img:last-child]:rounded-b-[var(--island-radius)]",
  {
    variants: {
      density: {
        comfortable: "[--island-radius:var(--radius-island-comfortable)] [--card-spacing:--spacing(6)]",
        default: "[--island-radius:var(--radius-island-default)] [--card-spacing:--spacing(5)]",
        spatial: "[--island-radius:var(--radius-island-spatial)] [--card-spacing:--spacing(4)]",
        compact: "[--island-radius:var(--radius-island-compact)] [--card-spacing:--spacing(3)]",
      },
      /**
       * Glass Island surface (per skill §3): opt-in, because data-heavy tables
       * and canvas nodes sometimes need an opaque surface instead.
       */
      variant: {
        default: "bg-card",
        glass: "glass-island border-transparent bg-[var(--glass-bg)] backdrop-blur-md",
      },
      /**
       * `sm` is *not* a density — it only tightens internal spacing inside an
       * already-selected density (skill §3: "size='sm' is only for compact
       * internal spacing inside an already selected density").
       */
      size: {
        default: "",
        sm: "data-[size=sm]:[--card-spacing:--spacing(3)] [--card-spacing:--spacing(3)]",
      },
    },
    defaultVariants: {
      density: "default",
      variant: "default",
      size: "default",
    },
  }
)

function Card({
  className,
  density,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof cardVariants> & {
    density?: "comfortable" | "default" | "spatial" | "compact"
  }) {
  return (
    <div
      data-slot="card"
      data-density={density ?? "default"}
      data-size={size ?? "default"}
      className={cn(
        cardVariants({ density, variant, size }),
        // Fallback mirrors `.glass-island`'s own default, so a card always has a
        // radius even if a caller overrides the density to an unmapped value.
        "rounded-[var(--island-radius,var(--radius-island-default))]",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-[var(--island-radius)] px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "min-w-0 truncate font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn(
        "line-clamp-2 min-w-0 text-sm text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-[var(--island-radius)] border-t bg-muted/50 p-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cardVariants,
}
