import { Injectable, Logger } from "@nestjs/common";
import { PII_REDACTED_MARKER } from "./pii-redactor.service";

/**
 * Live LLM Gateway (Vertical Slice 9) — an OpenAI-compatible client.
 *
 * Talks to any `/chat/completions` endpoint (vLLM, DeepSeek, OpenAI, or a
 * tenant's on-prem server) using the global `fetch` in Node 20+. It is
 * deliberately DB-free: the caller resolves the endpoint/model/key first (see
 * `LlmConfigService`) and passes them in.
 *
 * The gateway **never throws** into a caller's ACID transaction — every failure
 * is surfaced as `{ ok: false, reason }` so the deterministic engine can serve
 * as the guaranteed fallback.
 */

export type LlmFailureReason =
  | "NO_CONFIG"
  | "TIMEOUT"
  | "RATE_LIMIT"
  | "HTTP_ERROR"
  | "INVALID_JSON"
  | "EMPTY_RESPONSE"
  | "NETWORK_ERROR";

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
}

export type LlmResult<T> =
  | { ok: true; data: T; raw: string; model: string; usage: LlmUsage }
  | { ok: false; reason: LlmFailureReason; detail?: string; status?: number };

export interface LlmEndpointConfig {
  baseURL: string;
  model: string;
  apiKey: string;
}

export interface LlmCallInput<T> extends LlmEndpointConfig {
  system: string;
  user: string;
  /**
   * Redacted payload proven to have passed `PiiRedactorService`. The gateway
   * refuses to call the network unless `__pii === PII_REDACTED_MARKER`, which
   * makes an un-redacted prompt a hard runtime error rather than a leak.
   */
  redacted: { __pii: string };
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  /** Optional validator/parser — defaults to strict JSON object extraction. */
  parse?: (json: unknown) => T | null;
}

const DEFAULT_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 20_000);
const DEFAULT_MAX_RETRIES = Number(process.env.LLM_MAX_RETRIES ?? 2);

interface ChatCompletionResponse {
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  choices?: Array<{ message?: { content?: string } }>;
}

@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger("LlmGateway");

  /** True when the process has any usable platform-wide LLM configuration. */
  hasPlatformConfig(): boolean {
    return Boolean(process.env.GLOBAL_LLM_BASE_URL && process.env.GLOBAL_LLM_API_KEY);
  }


  /**
   * Extracts the first balanced `{ ... }` object from a model reply, tolerating
   * ```json fences, leading prose, and trailing commentary.
   */
  extractJsonObject(raw: string): unknown | null {
    if (typeof raw !== "string") return null;
    const fenced = raw.replace(/```(?:json)?/gi, "").trim();
    const start = fenced.indexOf("{");
    if (start === -1) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < fenced.length; i += 1) {
      const char = fenced[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(fenced.slice(start, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  /** Strict JSON completion with timeout + bounded backoff on 429/5xx. */
  async completeJson<T = Record<string, unknown>>(input: LlmCallInput<T>): Promise<LlmResult<T>> {
    if (!input.baseURL || !input.model || !input.apiKey) {
      return { ok: false, reason: "NO_CONFIG" };
    }
    if (input.redacted?.__pii !== PII_REDACTED_MARKER) {
      this.logger.error("refused an un-redacted LLM call (PII guard)");
      return { ok: false, reason: "NO_CONFIG", detail: "payload not redacted" };
    }

    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxRetries = input.maxRetries ?? DEFAULT_MAX_RETRIES;
    const url = `${input.baseURL.replace(/\/+$/, "")}/chat/completions`;

    let lastReason: LlmFailureReason = "NETWORK_ERROR";
    let lastDetail: string | undefined;
    let lastStatus: number | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${input.apiKey}`,
          },
          body: JSON.stringify({
            model: input.model,
            temperature: input.temperature ?? 0.2,
            max_tokens: input.maxTokens ?? 1500,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: input.system },
              { role: "user", content: input.user },
            ],
          }),
        });

        if (response.status === 429 || response.status >= 500) {
          lastReason = response.status === 429 ? "RATE_LIMIT" : "HTTP_ERROR";
          lastStatus = response.status;
          lastDetail = `upstream ${response.status}`;
          if (attempt < maxRetries) {
            await this.sleep(this.backoffMs(response.headers.get("retry-after"), attempt));
            continue;
          }
          return { ok: false, reason: lastReason, detail: lastDetail, status: lastStatus };
        }

        if (!response.ok) {
          const text = await response.text().catch(() => "");
          return {
            ok: false,
            reason: "HTTP_ERROR",
            status: response.status,
            detail: text.slice(0, 300),
          };
        }

        const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;
        const content = payload?.choices?.[0]?.message?.content ?? "";
        if (!content || typeof content !== "string") {
          return { ok: false, reason: "EMPTY_RESPONSE" };
        }

        const parsedJson = this.extractJsonObject(content);
        if (parsedJson === null) return { ok: false, reason: "INVALID_JSON" };

        let data: T;
        try {
          if (input.parse) {
            const parsed = input.parse(parsedJson);
            if (parsed === null) return { ok: false, reason: "INVALID_JSON", detail: "schema rejected" };
            data = parsed;
          } else {
            data = parsedJson as T;
          }
        } catch (error) {
          return {
            ok: false,
            reason: "INVALID_JSON",
            detail: error instanceof Error ? error.message : "schema validation failed",
          };
        }

        return {
          ok: true,
          data,
          raw: content,
          model: payload?.model ?? input.model,
          usage: {
            promptTokens: payload?.usage?.prompt_tokens ?? 0,
            completionTokens: payload?.usage?.completion_tokens ?? 0,
          },
        };
      } catch (error) {
        const aborted = error instanceof Error && error.name === "AbortError";
        lastReason = aborted ? "TIMEOUT" : "NETWORK_ERROR";
        lastDetail = error instanceof Error ? error.message : "unknown transport error";
        if (aborted || attempt >= maxRetries) {
          return { ok: false, reason: lastReason, detail: lastDetail };
        }
        await this.sleep(this.backoffMs(null, attempt));
      } finally {
        clearTimeout(timer);
      }
    }

    return { ok: false, reason: lastReason, detail: lastDetail, status: lastStatus };
  }

  private backoffMs(retryAfter: string | null, attempt: number): number {
    const header = retryAfter ? Number(retryAfter) : NaN;
    if (Number.isFinite(header) && header > 0) return Math.min(header * 1000, 5000);
    return Math.min(500 * 2 ** attempt, 4000);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

