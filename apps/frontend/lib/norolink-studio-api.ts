import { getJson, postJson } from "@/lib/auth-client";

export type NoroLinkSecretPreview = { keyName: string; preview: string };

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type NoroLinkProtocol = "REST_API" | "WEBHOOK" | "MCP_SERVER" | "IRAN_ACCOUNTING";

/** One outbound target from `branding_tokens.norolink.endpoints[]`. */
export type NoroLinkEndpointConfig = {
  id: string;
  name: string;
  protocolType: NoroLinkProtocol;
  baseUrl: string;
  method: HttpMethod;
  headerNames: string[];
  secretRefs: string[];
  secretHeaders: string[];
  timeoutMs: number;
  enabled: boolean;
};

/** One inbound hook from `branding_tokens.norolink.webhooks[]`. */
export type NoroLinkWebhookConfig = {
  hookKey: string;
  label: string;
  targetFormId: string;
  methods: HttpMethod[];
  hmacSecretRef: string | null;
  signatureHeader: string;
  enabled: boolean;
};

export type NoroLinkStudio = {
  endpoints: Array<NoroLinkEndpointConfig & { secrets: NoroLinkSecretPreview[] }>;
  webhooks: NoroLinkWebhookConfig[];
};

export function listStudio() {
  return getJson<NoroLinkStudio>("/norolink/studio");
}

export function saveEndpoint(body: {
  id?: string;
  name: string;
  protocolType: string;
  baseUrl: string;
  method?: HttpMethod;
  headerNames?: string[];
  secrets?: Array<{ keyName: string; value: string; headerName?: string }>;
  enabled?: boolean;
}) {
  return postJson<{ endpointId: string }>("/norolink/endpoints/save", body);
}

export function deleteEndpoint(endpointId: string) {
  return postJson<{ deleted: boolean }>(`/norolink/endpoints/${endpointId}/delete`, {});
}

export function saveWebhook(body: {
  hookKey?: string;
  label?: string;
  targetFormId: string;
  methods?: HttpMethod[];
  hmacSecretRef?: string | null;
  hmacSecretValue?: string | null;
  signatureHeader?: string;
  enabled?: boolean;
}) {
  return postJson<{ hookKey: string }>("/norolink/webhooks/save", body);
}

export function deleteWebhook(hookKey: string) {
  return postJson<{ deleted: boolean }>(`/norolink/webhooks/${hookKey}/delete`, {});
}
