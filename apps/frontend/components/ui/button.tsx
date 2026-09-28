import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 touch-manipulation items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-[var(--tenant-accent)] focus-visible:ring-3 focus-visible:ring-[color-mix(in_srgb,var(--tenant-accent)_32%,transparent)] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:order-first [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--tenant-accent)] text-[var(--accent-foreground)] shadow-[0_10px_24px_color-mix(in_srgb,var(--tenant-accent)_22%,transparent)] hover:bg-[var(--tenant-accent-hover)] aria-expanded:bg-[var(--tenant-accent-pressed)] *:data-[slot=button-loading-indicator]:text-[var(--accent-foreground)]",
        outline:
          "border-[color-mix(in_srgb,var(--tenant-accent)_28%,var(--border))] bg-background text-[var(--tenant-accent)] hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent-hover)] aria-expanded:bg-[var(--tenant-accent-soft)] aria-expanded:text-[var(--tenant-accent-pressed)] *:data-[slot=button-loading-indicator]:text-[var(--tenant-accent)] dark:bg-input/30 dark:hover:bg-[var(--tenant-accent-soft)]",
        secondary:
          "bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)] hover:bg-[color-mix(in_srgb,var(--tenant-accent)_20%,var(--paper))] hover:text-[var(--tenant-accent-hover)] aria-expanded:bg-[color-mix(in_srgb,var(--tenant-accent)_22%,var(--paper))] aria-expanded:text-[var(--tenant-accent-pressed)] *:data-[slot=button-loading-indicator]:text-[var(--tenant-accent)]",
        ghost:
          "text-[var(--tenant-accent)] hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent-hover)] aria-expanded:bg-[var(--tenant-accent-soft)] aria-expanded:text-[var(--tenant-accent-pressed)] *:data-[slot=button-loading-indicator]:text-[var(--tenant-accent)] dark:hover:bg-[var(--tenant-accent-soft)]",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 *:data-[slot=button-loading-indicator]:text-destructive dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "border-transparent bg-transparent text-[var(--tenant-accent)] underline-offset-4 shadow-none hover:bg-transparent hover:text-[var(--tenant-accent-hover)] hover:underline *:data-[slot=button-loading-indicator]:text-[var(--tenant-accent)]",
      },
      size: {
        default:
          "h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        icon: "size-10",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/** Matches each button size's own icon size, since Spinner sets its own default and would otherwise skip the base `[&_svg:not([class*='size-'])]` auto-sizing. */
const loadingIndicatorSizeBySize: Record<
  NonNullable<VariantProps<typeof buttonVariants>["size"]>,
  string
> = {
  default: "size-4",
  xs: "size-3",
  sm: "size-3.5",
  lg: "size-4",
  icon: "size-4",
  "icon-xs": "size-3",
  "icon-sm": "size-3.5",
  "icon-lg": "size-4",
}

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean
  }) {
  const loadingIndicatorSize = loadingIndicatorSizeBySize[size ?? "default"]

  return (
    <ButtonPrimitive
      data-slot="button"
      data-loading={loading ? "" : undefined}
      disabled={disabled || loading}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {loading && (
        <Spinner
          data-slot="button-loading-indicator"
          data-icon="inline-start"
          className={loadingIndicatorSize}
        />
      )}
      {children}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
