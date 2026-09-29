import { getIranianBankByShaba } from "@/lib/iranian-bank";
import { normalizePersianDigits } from "@/lib/normalize-persian-digits";
import { numberToPersianWords } from "@/lib/number-to-persian-words";

/**
 * Persian Toman / Rial words for a currency input, e.g. `۱۲٬۵۰۰ تومان` →
 * «دوازده هزار و پانصد تومان». Returns `null` for empty / non-numeric input so
 * callers can skip rendering the preview line entirely.
 */
export function tomanWords(value: string | null | undefined, unit: "تومان" | "ریال" = "تومان"): string | null {
  if (!value) return null;
  const digits = normalizePersianDigits(value).replace(/[^\d]/g, "");
  if (!digits) return null;

  const amount = Number(digits);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const words = numberToPersianWords(amount);
  return words ? `${words} ${unit}` : null;
}

/**
 * Iranian bank name from a Sheba/IBAN value via `persianlabs` bank metadata.
 * Accepts both the full `IR…` form and the bare 22/24-digit body.
 */
export function detectIranianBankBySheba(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = normalizePersianDigits(value).replace(/[^\d]/g, "");
  if (digits.length < 5) return null;

  const bank = getIranianBankByShaba(digits.length === 22 ? `IR${digits}` : digits);
  return bank?.name ?? null;
}

/** Persian tabular date+time for receipts and submission lists. */
export function receiptTimestamp(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      dateStyle: "full",
      timeStyle: "short",
      numberingSystem: "latn",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/** `1,480` → `۱,۴۸۰` for counters rendered with `tabular-nums`. */
export function persianNumber(value: number | string): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
