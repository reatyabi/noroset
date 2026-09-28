declare module "flubber" {
  export function interpolate(fromShape: string, toShape: string, options?: Record<string, unknown>): (t: number) => string
}
