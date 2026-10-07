import { getApiUrl } from "@/lib/auth-client";
import type { DigitalReceipt, FormField } from "@/lib/noroform-api";

/**
 * Public Form Gateway client (Vertical Slice 11, Pillar 2).
 *
 * Surface 3 parity: these calls are ZERO-AUTH and must never import
 * `(workspace)` layouts, auth providers, or internal stores. Backed by
 * `GET/POST /api/f/:slug` (proxied by `next.config` rewrites).
 */
export type PublicForm = {
  slug: string;
  formId: string;
  title: string;
  fieldsSchema: FormField[];
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  description: string | null;
  tenant: {
    name: string;
    slug: string;
    brandingTokens: Record<string, unknown>;
  };
};

/** Server-safe fetch of a published form by its derived slug. */
export async function fetchPublicForm(slug: string): Promise<PublicForm | null> {
  const res = await fetch(`${getApiUrl()}/f/${slug}`, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as PublicForm;
}

/** Zero-auth public submission; returns the shared digital receipt. */
export async function submitPublicForm(
  slug: string,
  submissionPayload: Record<string, unknown>,
): Promise<DigitalReceipt> {
  const res = await fetch(`${getApiUrl()}/f/${slug}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ submissionPayload }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join("، ") : payload.message;
    throw new Error(message || "ارسال فرم با خطا روبه‌رو شد.");
  }
  return payload as DigitalReceipt;
}
