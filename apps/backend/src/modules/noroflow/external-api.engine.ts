/**
 * Outbound Flow Engine — `EXTERNAL_API` stage executor (Vertical Slice 11).
 *
 * Pure-ish helper (only `fetch` is impure) shared by `NoroFlowService` and
 * provable offline by `scripts/verify-slice-11.mjs` (interpolation + payload
 * building never touch the network).
 *
 * Secrets are resolved by the CALLER through the unified vault, then injected as
 * headers here. They are NEVER written to `norolink_logs` (the log payload is
 * redacted before insert).
 */
import type { ExternalApiStageConfig } from "./noroflow-schema";

/** Renders `{{record.mobile}}` / `{{stage.welcome}}` tokens from a context. */
export function interpolateTemplate(
  template: string,
  context: Record<string, unknown>,
): string {
  if (!template) return "";
  return template.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, path: string) => {
    const value = readPath(context, path);
    if (value === undefined || value === null) return "";
    return typeof value === "string" ? value : String(value);
  });
}

/** Resolves a dotted path (`record.owner.mobile`) inside a nested object. */
export function readPath(source: Record<string, unknown>, path: string): unknown {
  let current: unknown = source;
  for (const segment of path.split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/**
 * Builds the outbound request body. A template that parses as JSON is sent as
 * an object; anything else is sent verbatim as text.
 */
export function renderPayload(
  config: ExternalApiStageConfig,
  context: Record<string, unknown>,
): { body: string; isJson: boolean } {
  const rendered = interpolateTemplate(config.payloadTemplate, context);
  try {
    const parsed = JSON.parse(rendered);
    return { body: JSON.stringify(parsed), isJson: true };
  } catch {
    return { body: rendered, isJson: false };
  }
}

/** Parses `Name: template` lines into resolved header pairs (secrets excluded). */
export function renderHeaders(
  headerTemplate: string | undefined,
  context: Record<string, unknown>,
): Record<string, string> {
  if (!headerTemplate) return {};
  const headers: Record<string, string> = {};
  for (const line of headerTemplate.split("\n")) {
    const index = line.indexOf(":");
    if (index <= 0) continue;
    const name = line.slice(0, index).trim();
    const value = interpolateTemplate(line.slice(index + 1).trim(), context);
    if (name) headers[name] = value;
  }
  return headers;
}

export interface ExternalApiResult {
  ok: boolean;
  status: number | null;
  durationMs: number;
  responseText: string;
  /** Redacted copy safe to persist in `norolink_logs`. */
  logRequest: Record<string, unknown>;
  error: string | null;
}

/**
 * Executes one `EXTERNAL_API` stage call. Never throws — network/transport
 * errors are folded into `{ ok: false, error }` so the caller can decide
 * (via `failFlowOnError`) whether the workflow halts or advances.
 */
export async function executeExternalApiCall(input: {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  isJson: boolean;
  timeoutMs: number;
  context: Record<string, unknown>;
}): Promise<ExternalApiResult> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);

  // Logged payload: templates resolved but WITHOUT secret header values.
  const secretNames = Object.keys(input.headers).filter((name) =>
    /authorization|token|key|secret/i.test(name),
  );
  const logHeaders = { ...input.headers };
  for (const name of secretNames) logHeaders[name] = "[REDACTED]";

  const logRequest: Record<string, unknown> = {
    url: input.url,
    method: input.method,
    headers: logHeaders,
    context: input.context,
  };

  try {
    const response = await fetch(input.url, {
      method: input.method,
      headers: input.isJson
        ? { "Content-Type": "application/json", ...input.headers }
        : input.headers,
      ...(input.method === "GET" || input.method === "DELETE" ? {} : { body: input.body }),
      signal: controller.signal,
    });
    const responseText = (await response.text().catch(() => "")).slice(0, 4000);

    return {
      ok: response.ok,
      status: response.status,
      durationMs: Date.now() - startedAt,
      responseText,
      logRequest,
      error: response.ok ? null : `پاسخ ناموفق با کد ${response.status}`,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      durationMs: Date.now() - startedAt,
      responseText: "",
      logRequest,
      error: error instanceof Error ? error.message : "خطای نامشخص در فراخوانی سرویس بیرونی",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Extracts the value to patch back onto the entity (best-effort). */
export function extractPatchValue(
  result: ExternalApiResult,
  path: string | undefined,
): string | null {
  if (!result.ok || !result.responseText) return null;
  try {
    const parsed = JSON.parse(result.responseText) as unknown;
    if (path && parsed && typeof parsed === "object") {
      const nested = readPath(parsed as Record<string, unknown>, path);
      if (nested !== undefined && nested !== null) return String(nested);
    }
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed).slice(0, 500);
  } catch {
    return result.responseText.slice(0, 500);
  }
}
