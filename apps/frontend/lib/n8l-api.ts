import { getApiUrl } from "@/lib/auth-client";

export type N8lPublicForm = {
  id: string;
  title: string;
  fieldsSchema: unknown[];
  validationRules: Record<string, unknown>;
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

export type SubmitResult = {
  submissionId: string;
  createdRecordId: string | null;
  spawnedFlowInstanceId: string | null;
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
): Promise<SubmitResult> {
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
  return payload as SubmitResult;
}
