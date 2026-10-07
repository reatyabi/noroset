"use client";

import { useCallback, useEffect, useState } from "react";
import { Cpu, KeyRound, RefreshCw, Server, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/auth-client";
import {
  getLlmConfig,
  llmSourceLabels,
  testLlmConfig,
  updateLlmConfig,
  type LlmConfigView,
  type LlmTestResult,
} from "@/lib/llm-config-api";

/**
 * OWNER-only Live LLM Gateway settings (Vertical Slice 9).
 *
 * 6-state matrix: `loading` (geometry-matched skeletons, CLS=0), `empty`
 * (platform-fallback notice), `error` (rose alert), `disabled` (non-OWNER sees a
 * locked read-only card), `populated`, and a live `test` result alert.
 *
 * All technical LTR strings (baseURL, model, key preview) are wrapped in
 * `<bdi dir="ltr" className="font-mono">`; every box uses RTL-aware logical
 * utilities. No window titlebar is rendered — the Suite Bar owns module identity.
 */
export function LlmSettingsCard({ canManage }: { canManage: boolean }) {
  const [config, setConfig] = useState<LlmConfigView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({ baseURL: "", model: "", apiKey: "" });
  const [clearApiKey, setClearApiKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<LlmTestResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const view = await getLlmConfig();
      setConfig(view);
      setForm((prev) => ({
        baseURL: view.baseURL ?? "",
        model: view.model ?? "",
        apiKey: prev.apiKey,
      }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت تنظیمات مدل زبانی.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    setTestResult(null);
    try {
      const view = await updateLlmConfig({
        baseURL: form.baseURL.trim(),
        model: form.model.trim(),
        ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
        ...(clearApiKey ? { clearApiKey: true } : {}),
      });
      setConfig(view);
      setForm((prev) => ({ ...prev, apiKey: "" }));
      setClearApiKey(false);
      setNotice("تنظیمات مدل زبانی ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره تنظیمات مدل زبانی.");
    } finally {
      setSaving(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testLlmConfig();
      setTestResult(result);
    } catch (e) {
      setTestResult({
        ok: false,
        configured: true,
        message: e instanceof ApiError ? e.message : "خطا در آزمون اتصال.",
      });
    } finally {
      setTesting(false);
    }
  }


  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
          <Cpu className="size-4" />
          موتور مدل زبانی زنده (LLM Gateway)
          {config && (
            <Badge className="ai-pill-badge px-2.5 py-1 text-xs">
              {llmSourceLabels[config.source]}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-2/3 rounded-lg" />
          </div>
        ) : (
          <>
            {error && (
              <div
                className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
                aria-live="assertive"
              >
                <p className="text-sm leading-7">{error}</p>
              </div>
            )}

            {config && !config.configured && (
              <div className="rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-3 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
                <p className="text-sm leading-7">
                  هیچ کلید مدل زبانی تنظیم نشده است؛ موتورها در حالت قطعی (deterministic) اجرا می‌شوند.
                  برای فعال‌سازی مدل زنده، نشانی و کلید سرویس خود را وارد کنید.
                </p>
              </div>
            )}

            {!canManage && (
              <div className="rounded-lg border border-zinc-200/60 bg-slate-50 p-3 text-sm leading-7 text-muted-foreground dark:border-zinc-800/80 dark:bg-zinc-950/90">
                <p className="flex items-center gap-1.5">
                  <KeyRound className="size-4" />
                  فقط مالک فضای کاری می‌تواند کلید مدل زبانی را ویرایش کند. مقادیر زیر فقط خواندنی هستند.
                </p>
              </div>
            )}

            <div className="grid gap-3 lg:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                  <Server className="size-3.5" /> نشانی سرویس (baseURL)
                </span>
                <Input
                  dir="ltr"
                  className="font-mono"
                  placeholder="https://api.deepseek.com/v1"
                  disabled={!canManage}
                  value={form.baseURL}
                  onChange={(e) => setForm((f) => ({ ...f, baseURL: e.target.value }))}
                />
                <span className="text-xs text-muted-foreground">
                  سازگار با <bdi dir="ltr" className="font-mono">OpenAI/vLLM/DeepSeek</bdi>؛ امن‌سازی با{" "}
                  <bdi dir="ltr" className="font-mono">https</bdi> الزامی است (به‌جز localhost).
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">نام مدل</span>
                <Input
                  dir="ltr"
                  className="font-mono"
                  placeholder="deepseek-chat"
                  disabled={!canManage}
                  value={form.model}
                  onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm lg:col-span-2">
                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                  <KeyRound className="size-3.5" /> کلید API (رمزنگاری‌شده با pgcrypto)
                </span>
                <Input
                  dir="ltr"
                  type="password"
                  className="font-mono"
                  autoComplete="off"
                  placeholder={config?.hasApiKey ? "برای تغییر، کلید جدید را وارد کنید" : "sk-…"}
                  disabled={!canManage || clearApiKey}
                  value={form.apiKey}
                  onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
                />
                {config?.hasApiKey && (
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    کلید فعلی:
                    <bdi dir="ltr" className="font-mono tabular-nums">
                      {config.apiKeyPreview}
                    </bdi>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="size-3.5"
                        disabled={!canManage}
                        checked={clearApiKey}
                        onChange={(e) => setClearApiKey(e.target.checked)}
                      />
                      حذف کلید اختصاصی و بازگشت به کلید سراسری پلتفرم
                    </label>
                  </span>
                )}
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button loading={saving} disabled={!canManage} onClick={() => void save()}>
                <Sparkles className="size-4" />
                ذخیره تنظیمات
              </Button>
              <Button
                variant="outline"
                loading={testing}
                disabled={!canManage || !(config?.configured ?? false)}
                onClick={() => void runTest()}
              >
                <RefreshCw className="size-4" />
                آزمون اتصال
              </Button>
            </div>

            {notice && (
              <div
                className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
                aria-live="polite"
              >
                <p className="text-sm leading-7">{notice}</p>
              </div>
            )}

            {testResult && (
              <div
                className={
                  testResult.ok
                    ? "rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
                    : "rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
                }
                aria-live="polite"
              >
                {testResult.ok ? (
                  <p className="text-sm leading-7">
                    اتصال موفق بود؛ مدل{" "}
                    <bdi dir="ltr" className="font-mono">
                      {testResult.model}
                    </bdi>{" "}
                    در <span className="tabular-nums">{testResult.latencyMs ?? 0}</span> میلی‌ثانیه پاسخ داد.
                  </p>
                ) : (
                  <p className="text-sm leading-7">{testResult.message ?? "آزمون اتصال ناموفق بود."}</p>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

