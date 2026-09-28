"use client"

import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { ChevronRightIcon, MoreHorizontalIcon } from "lucide-react"
import * as React from "react"

import { DirectionProvider, useDirection } from "@/components/ui/direction"
import { cn } from "@/lib/utils"

/**
 * Base UI resolves logical values (and this file's chevron mirroring) through
 * its own DirectionContext, which defaults to "ltr" and is never read from the
 * DOM `dir` attribute. Measure the ambient CSS direction where the breadcrumb
 * is rendered and feed it into Base UI's own DirectionProvider — the same fix
 * already applied to ContextMenu/Menubar/Tooltip/Slider/Toast in this repo —
 * so BreadcrumbSeparator can mirror its chevron from the provider instead of a
 * CSS-only `rtl:` variant, which cannot tell a nested `dir="rtl"` subtree apart
 * from an LTR document.
 *
 * The anchor renders with `display: contents`, so it reads the ambient
 * direction without generating a box inside the breadcrumb's layout.
 *
 * Default direction is RTL: the initial state is "rtl" so the first paint is
 * already mirrored, and the measurement below only overrides it when the
 * ambient CSS direction is explicitly LTR.
 */
function useAmbientDir() {
  const [dir, setDir] = React.useState<"ltr" | "rtl">("rtl")
  const anchorRef = React.useRef<HTMLSpanElement>(null)

  React.useEffect(() => {
    function update() {
      if (!anchorRef.current) return
      setDir(
        getComputedStyle(anchorRef.current).direction === "rtl" ? "rtl" : "ltr"
      )
    }

    update()

    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["dir"],
      subtree: true,
    })

    return () => observer.disconnect()
  }, [])

  return { dir, anchorRef }
}

/**
 * Provides direction to every breadcrumb part. An explicit `dir` prop is used
 * as-is so the first paint is already correct; otherwise the ambient CSS
 * direction is measured and kept in sync (the same contract as Toast).
 *
 * Default direction is RTL — `dir` falls back to "rtl" on both the nav element
 * and the DirectionProvider when neither an explicit prop nor a measured
 * ambient direction is available.
 */
function Breadcrumb({
  dir,
  children,
  ...props
}: React.ComponentProps<"nav">) {
  const { dir: ambientDir, anchorRef } = useAmbientDir()
  const direction = dir === "ltr" || dir === "rtl" ? dir : ambientDir

  return (
    <DirectionProvider direction={direction}>
      <nav
        aria-label="breadcrumb"
        data-slot="breadcrumb"
        dir={dir ?? "rtl"}
        {...props}
      >
        <span
          ref={anchorRef}
          data-slot="breadcrumb-dir-anchor"
          style={{ display: "contents" }}
        />
        {children}
      </nav>
    </DirectionProvider>
  )
}

function BreadcrumbList({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="breadcrumb-list"
      className={cn(
        "flex flex-wrap items-center gap-1.5 text-sm break-words text-muted-foreground sm:gap-2.5",
        className
      )}
      {...props}
    />
  )
}

function BreadcrumbItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="breadcrumb-item"
      className={cn("inline-flex min-w-0 items-center gap-1.5", className)}
      {...props}
    />
  )
}

function BreadcrumbLink({
  className,
  render,
  ...props
}: useRender.ComponentProps<"a">) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(
          "min-w-0 truncate transition-colors hover:text-foreground",
          className
        ),
      },
      props
    ),
    render,
    state: { slot: "breadcrumb-link" },
  })
}

function BreadcrumbPage({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="breadcrumb-page"
      role="link"
      aria-disabled="true"
      aria-current="page"
      className={cn("min-w-0 truncate font-heading text-2xl font-black leading-10 text-foreground sm:text-3xl", className)}
      {...props}
    />
  )
}

/**
 * Reads the direction provided by the nearest `Breadcrumb` (Base UI's own
 * DirectionContext, which now defaults to "rtl" via the provider above) and
 * mirrors the chevron through the `[&>svg]` child selector, so a custom
 * `children` separator icon is mirrored exactly like the default one.
 */
function BreadcrumbSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"li">) {
  const direction = useDirection()

  return (
    <li
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      className={cn(
        "[&>svg]:size-3.5",
        direction === "rtl" && "[&>svg]:-scale-x-100",
        className
      )}
      {...props}
    >
      {children ?? <ChevronRightIcon />}
    </li>
  )
}

function BreadcrumbEllipsis({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      aria-hidden="true"
      className={cn("flex size-9 items-center justify-center", className)}
      {...props}
    >
      <MoreHorizontalIcon className="size-4" />
      <span className="sr-only">More</span>
    </span>
  )
}

export {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
}