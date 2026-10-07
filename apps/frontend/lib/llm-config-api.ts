import { getJson, postJson, putJson } from "@/lib/auth-client";

/**
 * Tenant-level LLM configuration (Vertical Slice 9).
 *
 * The API key is write-only: `LlmConfigView.apiKeyPreview` is a masked string
 * (`sk-a…1234`). `baseURL`/`model` are stored in `tenants.branding_tokens`;
 * the key is pgcrypto-encrypted server-side.
 */
export type LlmConfigView = {
  configured: boolean;
  baseURL: string | null;
  model: string | null;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  source: "TENANT" | "PLATFORM" | "NONE";
  platformAvailable: boolean;
};

export type LlmConfigInput = {
  baseURL: string;
  model: string;
  apiKey?: string | null;
  clearApiKey?: boolean;
};

export type LlmTestResult = {
  ok: boolean;
  configured: boolean;
  model?: string;
  latencyMs?: number;
  reason?: string;
  message?: string;
  usage?: { promptTokens: number; completionTokens: number };
};

export function getLlmConfig() {
  return getJson<LlmConfigView>("/ai/llm-config");
}

export function updateLlmConfig(body: LlmConfigInput) {
  return putJson<LlmConfigView>("/ai/llm-config", body);
}

export function testLlmConfig() {
  return postJson<LlmTestResult>("/ai/llm-config/test", {});
}

export const llmSourceLabels: Record<LlmConfigView["source"], string> = {
  TENANT: "کلید اختصاصی سازمان",
  PLATFORM: "کلید سراسری پلتفرم",
  NONE: "تنظیم‌نشده",
};
