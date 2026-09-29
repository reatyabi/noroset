import { getApiUrl } from "@/lib/auth-client";
import type { FormField, FormMultimodalConfig } from "@/lib/noroform-api";

export type N8lPublicForm = {
  id: string;
  title: string;
  fieldsSchema: FormField[];
  validationRules: Record<string, unknown>;
  multimodalConfig: FormMultimodalConfig;
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
};

export type N8lLinkItem = {
  id: string;
  label: string;
  href: string;
  group?: string;
  featured?: boolean;
};

export type N8lLinkBox = {
  tenantId: string;
  slug: string;
  name: string;
  brandingTokens: Record<string, unknown>;
  n8l: { bio?: string; links?: N8lLinkItem[] };
  forms: N8lPublicForm[];
};

/** Digital receipt identical to the workspace submit route. */
export type N8lSubmitReceipt = {
  submissionId: string;
  trackingCode: string;
  submittedAt: string;
  createdRecordId: string | null;
  formTitle: string;
  spawnedFlowInstanceId: string | null;
  captureChannel: "WEB" | "VOICE_AI" | "VISION_OCR" | "API";
};

/** Server-safe fetch of the public link-box (works in RSC and client). */
export async function fetchN8lPublic(tenantSlug: string): Promise<N8lLinkBox | null> {
  const res = await fetch(`${getApiUrl()}/public/n8l/${tenantSlug}`, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as N8lLinkBox;
}

/** Zero-auth inline form submission from the public link-box. */
export async function submitN8lPublicForm(
  tenantSlug: string,
  schemaId: string,
  submissionPayload: Record<string, unknown>,
): Promise<N8lSubmitReceipt> {
  const res = await fetch(`${getApiUrl()}/public/n8l/${tenantSlug}/forms/${schemaId}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ submissionPayload }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join("، ") : payload.message;
    throw new Error(message || "ارسال فرم با خطا روبه‌رو شد.");
  }
  return payload as N8lSubmitReceipt;
}

