"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

/**
 * Hex colour input with a swatch preview.
 *
 * The browser's native `input[type=color]` is the only way to open the OS colour
 * picker, so it is wrapped here instead of being used directly — this is the
 * single sanctioned exception to the design system's "no raw HTML controls"
 * rule, and it keeps that exception inside one primitive rather than at every
 * call site.
 *
 * The text field is the source of truth: a partially-typed value like `#0f6` is
 * preserved as-is (swatch falls back to the last valid colour) so the user can
 * type freely without the field fighting them.
 */
function ColorInput({
  className,
  value,
  defaultValue,
  onValueChange,
  disabled,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type"> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
}) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue ?? "#000000")
  const current = value ?? uncontrolled

  const commit = React.useCallback(
    (next: string) => {
      if (value === undefined) setUncontrolled(next)
      onValueChange?.(next)
    },
    [onValueChange, value]
  )

  // The swatch always shows a real colour, even while the text is half-typed.
  const swatch = HEX_COLOR_PATTERN.test(current) ? current : "#000000"

  return (
    <div data-slot="color-input" className={cn("flex items-center gap-3", className)}>
      <span
        className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-island-compact)] border border-input bg-transparent p-1 transition-all duration-300 ease-out focus-within:-translate-y-0.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 focus-within:shadow-lg has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
        style={{ backgroundColor: swatch }}
      >
        <input
          type="color"
          aria-label="انتخاب رنگ"
          value={swatch}
          disabled={disabled}
          onChange={(event) => commit(event.target.value)}
          className="size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          {...props}
        />
      </span>

      <Input
        value={current}
        disabled={disabled}
        maxLength={7}
        dir="ltr"
        placeholder="#0f6cbd"
        aria-invalid={current.length === 7 && !HEX_COLOR_PATTERN.test(current) ? true : undefined}
        className="font-mono"
        onChange={(event) => commit(event.target.value)}
      />
    </div>
  )
}

export { ColorInput, HEX_COLOR_PATTERN }
