import * as React from "react"

import { cn } from "@/lib/utils"

type CardDensity = "compact" | "spatial" | "default" | "comfortable"

const cardDensityClasses: Record<CardDensity, string> = {
  compact:
    "[--card-spacing:--spacing(3)] [--island-radius:var(--radius-island-compact)]",
  spatial:
    "[--card-spacing:--spacing(3.5)] [--island-radius:var(--radius-island-spatial)]",
  default:
    "[--card-spacing:--spacing(4)] [--island-radius:var(--radius-island-default)]",
  comfortable:
    "[--card-spacing:--spacing(5)] [--island-radius:var(--radius-island-comfortable)]",
}

const cardSizeClasses: Record<"default" | "sm", string> = {
  default: "",
  sm: "[--card-spacing:--spacing(3)]",
}

function Card({
  className,
  density = "default",
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { density?: CardDensity; size?: "default" | "sm" }) {
  return (
    <div
      data-slot="card"
      data-density={density}
      data-size={size}
      className={cn(
        "group/card glass-island flex flex-col gap-(--card-spacing) overflow-hidden py-(--card-spacing) text-sm text-card-foreground transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-[inherit] *:[img:last-child]:rounded-b-[inherit]",
        cardDensityClasses[density],
        cardSizeClasses[size],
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
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-[inherit] px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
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
        "flex items-center rounded-b-[inherit] border-t bg-muted/50 p-(--card-spacing)",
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
}
