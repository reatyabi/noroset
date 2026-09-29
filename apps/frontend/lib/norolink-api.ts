import { getJson, postJson } from "@/lib/auth-client";

export type NoroLinkEndpoint = {
  id: string;
  name: string;
  protocolType: "REST_API" | "WEBHOOK" | "MCP_SERVER" | "IRAN_ACCOUNTING";
  baseUrl: string;
  connectionConfig: Record<string, unknown>;
  status: string;
  createdAt: string;
};

export type NoroLinkLog = {
  id: string;
  endpointId: string;
  correlationEntityId: string | null;
  httpStatus: number | null;
  requestPayload: Record<string, unknown> | null;
  responsePayload: Record<string, unknown> | null;
  durationMs: number | null;
  createdAt: string;
};

export type LogsResult = {
  items: NoroLinkLog[];
  nextCursor: string | null;
};

export type N8lLinkItem = {
  id: string;
  label: string;
  href: string;
  group?: string;
  featured?: boolean;
};

export function listEndpoints() {
  return getJson<NoroLinkEndpoint[]>("/norolink/endpoints");
}

export function createEndpoint(body: {
  name: string;
  protocolType: string;
  baseUrl: string;
  connectionConfig?: Record<string, unknown>;
  secrets?: Array<{ keyName: string; value: string }>;
}) {
  return postJson<{ endpointId: string }>("/norolink/endpoints", body);
}

export function listLogs(params: { cursor?: string; limit?: number; endpointId?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.endpointId) qs.set("endpointId", params.endpointId);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return getJson<LogsResult>(`/norolink/logs${suffix}`);
}

export function updateN8lLinks(body: { bio?: string; links?: N8lLinkItem[] }) {
  return postJson<{ n8l: Record<string, unknown> }>("/norolink/n8l", body);
}
