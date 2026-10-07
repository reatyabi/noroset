import { Injectable, Logger } from "@nestjs/common";

/**
 * Auto-PII Redaction Layer (Vertical Slice 9).
 *
 * Intercepts every prompt/context payload *before* it leaves the server for an
 * external LLM, masking Iranian National IDs, mobile numbers, IBAN/Shaba,
 * e‑mails and 16‑digit card numbers with stable tokens such as `[MASKED_NID]`.
 *
 * The service is pure and synchronous: it is a deterministic regex/heuristic
 * transformer with zero DB access, so it can run on the hot path inside any
 * caller's ACID transaction. Which categories are masked is driven by the
 * tenant's existing `ai_tenant_settings.pii_redaction_rules` JSONB array, which
 * the caller resolves with `rulesFrom()`.
 *
 * Spoke isolation: this file never imports another spoke. It is owned by
 * `ai-fabric` (Zone 4) and only re-exports plain data contracts.
 */

export type PiiCategory = "NATIONAL_ID" | "IBAN" | "PHONE" | "EMAIL" | "CARD";

const ALL_CATEGORIES: PiiCategory[] = ["NATIONAL_ID", "IBAN", "PHONE", "EMAIL", "CARD"];

/** Default rule set — mirrors the DDL default of `pii_redaction_rules`. */
export const DEFAULT_PII_RULES: PiiCategory[] = ["NATIONAL_ID", "IBAN", "PHONE"];

const TOKENS: Record<PiiCategory, string> = {
  NATIONAL_ID: "[MASKED_NID]",
  IBAN: "[MASKED_IBAN]",
  PHONE: "[MASKED_MOBILE]",
  EMAIL: "[MASKED_EMAIL]",
  CARD: "[MASKED_CARD]",
};

/** Marker so callers can prove a payload passed through the redactor. */
export const PII_REDACTED_MARKER = "[PII_REDACTED]";

/**
 * Persian/Arabic digits are normalized to ASCII before matching, so
 * `۰۹۱۲۳۴۵۶۷۸۹` is masked exactly like `09123456789`.
 */
const PERSIAN_DIGITS = /[\u06F0-\u06F9]/g;
const ARABIC_DIGITS = /[\u0660-\u0669]/g;

function toAsciiDigits(input: string): string {
  return input
    .replace(PERSIAN_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));
}

/**
 * Ordered, outermost-first matchers. Order matters: IBAN (IR + 24) must be
 * consumed before the bare-digit PHONE/CARD rules can see its digits.
 */
interface PiiRule {
  category: PiiCategory;
  pattern: RegExp;
  /**
   * Optional sanity check on the *matched text*. Used to keep the 16-digit CARD
   * rule from swallowing unrelated long numbers and to apply the Iranian
   * National ID checksum.
   */
  validate?: (match: string) => boolean;
}

/** Iranian National ID (کد ملی) — 10 digits with the official check digit. */
export function isValidIranianNationalId(value: string): boolean {
  const digits = toAsciiDigits(value).replace(/\D/g, "");
  if (!/^\d{10}$/.test(digits)) return false;
  // Reject the well-known "all same digit" placeholder IDs.
  if (/^(\d)\1{9}$/.test(digits)) return false;
  const check = Number(digits[9]);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(digits[i]) * (10 - i);
  const remainder = sum % 11;
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}

const RULES: PiiRule[] = [
  {
    category: "EMAIL",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  },
  {
    category: "IBAN",
    // `IR` + 24 digits (Shaba), tolerating spaces/dashes used as visual grouping.
    pattern: /\bIR[\s-]?\d{2}(?:[\s-]?\d{4}){5}(?:[\s-]?\d{2})?\b/gi,
    validate: (match) => toAsciiDigits(match).replace(/\D/g, "").length >= 24,
  },
  {
    category: "NATIONAL_ID",
    // Guarded so it cannot fire inside a longer digit run (e.g. a 16-digit card).
    pattern: /(?<!\d)(\d{10})(?!\d)/g,
    validate: (match) => isValidIranianNationalId(match),
  },
  {
    category: "CARD",
    // 16-digit Iranian bank card, optionally grouped `6037-9977-...`.
    pattern: /(?<!\d)(?:\d[ -]?){15}\d(?!\d)/g,
    validate: (match) => toAsciiDigits(match).replace(/\D/g, "").length === 16,
  },
  {
    category: "PHONE",
    // `09xxxxxxxxx`, `+989xxxxxxxxx`, `00989…`, `9xxxxxxxxx` (mobile) and
    // Iranian landline `0xx-xxxxxxxx` / `0xxxxxxxxxx`.
    pattern: /(?<!\d)(?:\+?98|0098|0)?[\s-]?9\d{9}(?!\d)|(?<!\d)0\d{2}[\s-]?\d{8}(?!\d)/g,
    validate: (match) => {
      const digits = toAsciiDigits(match).replace(/\D/g, "");
      return /^(?:98)?9\d{9}$/.test(digits) || /^0\d{10}$/.test(digits);
    },
  },
];

@Injectable()
export class PiiRedactorService {
  private readonly logger = new Logger("PiiRedactor");

  /** Normalizes the tenant's `pii_redaction_rules` JSONB into known categories. */
  rulesFrom(raw: unknown): PiiCategory[] {
    if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_PII_RULES];
    const picked = raw
      .map((value) => (typeof value === "string" ? value.toUpperCase() : ""))
      .filter((value): value is PiiCategory => (ALL_CATEGORIES as string[]).includes(value));
    return picked.length > 0 ? [...new Set(picked)] : [...DEFAULT_PII_RULES];
  }

  /** Masks PII inside a single string using the given (or default) rules. */
  redactText(text: string, rules: PiiCategory[] = DEFAULT_PII_RULES): string {
    if (typeof text !== "string" || text.length === 0) return text;
    const active = new Set(rules);
    // Normalize Persian/Arabic digits to ASCII first so `۰۹۱۲۳۴۵۶۷۸۹` matches
    // exactly like `09123456789` (the tokens are digit-only, so casing is safe).
    let output = toAsciiDigits(text);
    for (const rule of RULES) {
      if (!active.has(rule.category)) continue;
      output = output.replace(rule.pattern, (match) => {
        if (rule.validate && !rule.validate(match)) return match;
        return TOKENS[rule.category];
      });
    }
    return output;
  }

  /**
   * Deep-walks any JSON-ish payload (object/array/string/number/bool) and masks
   * every string leaf. The container shape is preserved so a redacted JSONB
   * structure still round-trips as valid JSON.
   */
  redact<T>(payload: T, rules: PiiCategory[] = DEFAULT_PII_RULES): T {
    return this.walk(payload, rules) as T;
  }

  /**
   * Convenience wrapper that stamps a marker onto the payload so the
   * `LlmGatewayService` can assert the caller redacted before sending.
   */
  redactMarked<T extends Record<string, unknown>>(
    payload: T,
    rules: PiiCategory[] = DEFAULT_PII_RULES,
  ): T & { __pii: string } {
    return { ...(this.walk(payload, rules) as T), __pii: PII_REDACTED_MARKER };
  }

  private walk(value: unknown, rules: PiiCategory[]): unknown {
    if (typeof value === "string") return this.redactText(value, rules);
    if (Array.isArray(value)) return value.map((entry) => this.walk(entry, rules));
    if (value && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        out[key] = this.walk(entry, rules);
      }
      return out;
    }
    return value;
  }
}
