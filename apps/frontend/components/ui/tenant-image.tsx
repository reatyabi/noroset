"use client"

import * as React from "react"
import { ImageOff } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Image component for tenant-supplied sources.
 *
 * The design system forbids raw HTML controls, and `next/image` cannot be used
 * for these URLs: a tenant's logo/cover can point at any host (or be a `data:`
 * URL from the dev fallback uploader), which would require a per-host loader
 * configuration. This primitive is the single sanctioned place where a raw
 * `<img>` lives, so call sites never touch one directly.
 *
 * It also centralizes what a naive `<img>` gets wrong in this context:
 * - **Broken sources degrade gracefully** to a labelled placeholder instead of
 *   the browser's broken-image glyph, because a tenant can save a URL that later
 *   stops resolving.
 * - **Layout shift is avoided** by rendering the placeholder in the same box.
 */
function TenantImage({
  src,
  alt,
  className,
  imgClassName,
  fallback,
  loading = "lazy",
  decoding = "async",
  ...props
}: Omit<React.ComponentProps<"img">, "src" | "alt" | "className"> & {
  src: string
  alt: string
  /** Classes for the wrapper box (sizing, radius, overflow). */
  className?: string
  /** Classes for the `<img>` itself (object-fit). */
  imgClassName?: string
  /** Rendered instead of the placeholder when the source fails to load. */
  fallback?: React.ReactNode
}) {
  const [failed, setFailed] = React.useState(false)
  const [loaded, setLoaded] = React.useState(false)

  /**
   * Tracks which `src` the current status belongs to.
   *
   * Reset-on-prop-change is done by comparing during render (React's documented
   * "adjust state when a prop changes" pattern) rather than in an effect: an
   * effect would render one frame with the *previous* source's status, and
   * `setState` in an effect body triggers a cascading render.
   */
  const [trackedSrc, setTrackedSrc] = React.useState(src)
  if (trackedSrc !== src) {
    setTrackedSrc(src)
    setFailed(false)
    setLoaded(false)
  }

  return (
    <span
      data-slot="tenant-image"
      data-state={failed ? "error" : loaded ? "loaded" : "loading"}
      className={cn("relative grid place-items-center overflow-hidden", className)}
    >
      {failed ? (
        (fallback ?? (
          <span className="grid size-full place-items-center text-muted-foreground" aria-hidden="true">
            <ImageOff className="size-1/3 max-h-6 max-w-6" />
          </span>
        ))
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          key={src}
          src={src}
          alt={alt}
          loading={loading}
          decoding={decoding}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            "size-full transition-opacity duration-300 ease-out",
            loaded ? "opacity-100" : "opacity-0",
            imgClassName
          )}
          {...props}
        />
      )}
    </span>
  )
}

export { TenantImage }
