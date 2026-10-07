"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Save, Trash2, Webhook } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/auth-client";
import { listFormSchemas, type NoroFormSchema } from "@/lib/noroform-api";
import {
  deleteEndpoint,
  deleteWebhook,
  listStudio,
  saveEndpoint,
  saveWebhook,
  type HttpMethod,
  type NoroLinkProtocol,
  type NoroLinkStudio,
} from "@/lib/norolink-studio-api";

const PROTOCOLS: NoroLinkProtocol[] = [
  "REST_API",
  "WEBHOOK",
  "MCP_SERVER",
  "IRAN_ACCOUNTING",
];
const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

interface SecretDraft {
  keyName: string;
  value: string;
  headerName: string;
}

const EMPTY_SECRET: SecretDraft = {
  keyName: "API_TOKEN",
  value: "",
  headerName: "Authorization",
};

/**
 * NoroLink Studio (Vertical Slice 11, Pillar 4).
 *
 * Admin console for outbound REST/accounting endpoints and inbound webhooks.
 * SECRET VALUES ARE WRITE-ONLY: the API returns key NAMES + masked previews
 * (`sk-a…1234`) and this UI never renders a stored value.
 *
 * Implements the DS 6-state matrix: loading (geometry-matched skeleton → CLS 0),
 * empty, error (rose alert with retry), disabled (permission), populated.
 */
export function NoroLinkStudio({ tenantSlug }: { tenantSlug: string }) {
  const [studio, setStudio] = useState<NoroLinkStudio>({ endpoints: [], webhooks: [] });
  const [forms, setForms] = useState<NoroFormSchema[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [epName, setEpName] = useState("");
  const [epProtocol, setEpProtocol] = useState<NoroLinkProtocol>("REST_API");
  const [epUrl, setEpUrl] = useState("");
  const [epMethod, setEpMethod] = useState<HttpMethod>("POST");
  const [epSecrets, setEpSecrets] = useState<SecretDraft[]>([EMPTY_SECRET]);
  const [savingEp, setSavingEp] = useState(false);

  const [hookLabel, setHookLabel] = useState("");
  const [hookFormId, setHookFormId] = useState("");
  const [hookSecret, setHookSecret] = useState("");
  const [savingHook, setSavingHook] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [studioData, formRows] = await Promise.all([
        listStudio(),
        listFormSchemas().catch(() => [] as NoroFormSchema[]),
      ]);
      setStudio(studioData);
      setForms(formRows);
      if (formRows.length > 0) setHookFormId((prev) => prev || formRows[0].id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت تنظیمات اتصالات.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function submitEndpoint() {
    setSavingEp(true);
    setError(null);
    setNotice(null);
    try {
      await saveEndpoint({
        name: epName,
        protocolType: epProtocol,
        baseUrl: epUrl,
        method: epMethod,
        secrets: epSecrets
          .filter((s) => s.keyName.trim() && s.value.trim())
          .map((s) => ({
            keyName: s.keyName.trim(),
            value: s.value,
            headerName: s.headerName.trim() || "Authorization",
          })),
      });
      setEpName("");
      setEpUrl("");
      setEpSecrets([EMPTY_SECRET]);
      setNotice("اتصال ذخیره شد و کلیدها رمزنگاری‌شده نگهداری شدند.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره اتصال.");
    } finally {
      setSavingEp(false);
    }
  }

  async function removeEndpoint(endpointId: string) {
    setError(null);
    try {
      await deleteEndpoint(endpointId);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در حذف اتصال.");
    }
  }

  async function submitWebhook() {
    if (!hookFormId) {
      setError("برای ثبت وبهوک، ابتدا یک فرم مقصد انتخاب کنید.");
      return;
    }
    setSavingHook(true);
    setError(null);
    setNotice(null);
    try {
      await saveWebhook({
        label: hookLabel || "وبهوک ورودی",
        targetFormId: hookFormId,
        methods: ["POST"],
        hmacSecretRef: hookSecret ? "WEBHOOK_HMAC" : null,
        hmacSecretValue: hookSecret || null,
      });
      setHookLabel("");
      setHookSecret("");
      setNotice("وبهوک ثبت شد. آدرس آن در فهرست بالا قابل کپی است.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره وبهوک.");
    } finally {
      setSavingHook(false);
    }
  }

  async function removeWebhook(hookKey: string) {
    setError(null);
    try {
      await deleteWebhook(hookKey);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در حذف وبهوک.");
    }
  }

  /** Public webhook URL: `<origin>/api/public/hooks/<tenantSlug>/<hookKey>`. */
  function webhookUrl(hookKey: string) {
    const path = `/api/public/hooks/${tenantSlug}/${hookKey}`;
    return typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  }

  if (loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
        <Skeleton className="h-64 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-col gap-2 rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
        >
          <p className="text-sm leading-7">{error}</p>
          <Button variant="outline" size="sm" className="self-start" onClick={() => void load()}>
            تلاش دوباره
          </Button>
        </div>
      )}
      {notice && (
        <div
          className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-4 text-sm text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
          aria-live="polite"
        >
          {notice}
        </div>
      )}

      <EndpointSection />
      <WebhookSection />
    </div>
  );

  function EndpointSection() {
    return (
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <KeyRound className="size-4" aria-hidden="true" />
            سرویس‌های بیرونی (خروجی)
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {studio.endpoints.length === 0 ? (
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز سرویس بیرونی ثبت نشده است. یک اتصال بسازید تا مراحل «فراخوانی API» در گردش‌کار
              قابل استفاده شوند.
            </p>
          ) : (
            studio.endpoints.map((ep) => (
              <div
                key={ep.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-semibold">{ep.name}</span>
                  <bdi dir="ltr" className="truncate font-mono text-xs text-muted-foreground">
                    {ep.method} {ep.baseUrl}
                  </bdi>
                  {ep.secrets.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {ep.secrets.map((secret) => (
                        <Badge
                          key={secret.keyName}
                          variant="secondary"
                          className="px-1.5 py-0.5 text-[11px]"
                        >
                          {secret.keyName}:{" "}
                          <bdi dir="ltr" className="font-mono tabular-nums">
                            {secret.preview || "—"}
                          </bdi>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`حذف اتصال ${ep.name}`}
                  onClick={() => void removeEndpoint(ep.id)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))
          )}

          <EndpointForm />
        </CardContent>
      </Card>
    );
  }


  function EndpointForm() {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/60 p-3 dark:border-zinc-800/80">
        <div className="flex flex-wrap gap-2">
          <Input
            value={epName}
            onChange={(e) => setEpName(e.target.value)}
            placeholder="نام سرویس (مثلاً پنل پیامک)"
            aria-label="نام سرویس"
            className="min-w-40 flex-1"
          />
          <select
            aria-label="نوع پروتکل"
            value={epProtocol}
            onChange={(e) => setEpProtocol(e.target.value as NoroLinkProtocol)}
            className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
          >
            {PROTOCOLS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            aria-label="متد HTTP"
            value={epMethod}
            onChange={(e) => setEpMethod(e.target.value as HttpMethod)}
            className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <Input
          value={epUrl}
          onChange={(e) => setEpUrl(e.target.value)}
          placeholder="https://api.example.com/send"
          aria-label="آدرس سرویس"
          className="font-mono"
          dir="ltr"
        />
        <p className="text-[11px] text-muted-foreground">
          می‌توانید از متغیرهای{" "}
          <bdi dir="ltr" className="font-mono">
            {"{{record.mobile}}"}
          </bdi>{" "}
          در آدرس و بدنه استفاده کنید.
        </p>

        {epSecrets.map((secret, index) => (
          <div key={index} className="flex flex-wrap gap-2">
            <Input
              value={secret.keyName}
              onChange={(e) =>
                setEpSecrets((prev) =>
                  prev.map((s, i) => (i === index ? { ...s, keyName: e.target.value } : s)),
                )
              }
              placeholder="نام کلید"
              aria-label="نام کلید"
              className="min-w-32 flex-1 font-mono"
              dir="ltr"
            />
            <Input
              type="password"
              value={secret.value}
              autoComplete="new-password"
              onChange={(e) =>
                setEpSecrets((prev) =>
                  prev.map((s, i) => (i === index ? { ...s, value: e.target.value } : s)),
                )
              }
              placeholder="مقدار کلید (ذخیره رمزنگاری‌شده)"
              aria-label="مقدار کلید"
              className="min-w-40 flex-1 font-mono"
              dir="ltr"
            />
            <Input
              value={secret.headerName}
              onChange={(e) =>
                setEpSecrets((prev) =>
                  prev.map((s, i) => (i === index ? { ...s, headerName: e.target.value } : s)),
                )
              }
              placeholder="Authorization"
              aria-label="نام هدر"
              className="min-w-32 flex-1 font-mono"
              dir="ltr"
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEpSecrets((prev) => [...prev, EMPTY_SECRET])}>
            <Plus className="size-4" aria-hidden="true" />
            افزودن کلید
          </Button>
          <Button
            loading={savingEp}
            className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
            onClick={() => void submitEndpoint()}
          >
            <Save className="size-4" aria-hidden="true" />
            ذخیره سرویس
          </Button>
        </div>
      </div>
    );
  }

  function WebhookSection() {
    return (
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <Webhook className="size-4" aria-hidden="true" />
            وبهوک‌های ورودی
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {studio.webhooks.length === 0 ? (
            <p className="text-sm leading-7 text-muted-foreground">
              هنوز وبهوکی ثبت نشده است. سامانه‌های بیرونی می‌توانند داده را به این آدرس‌ها ارسال
              کنند.
            </p>
          ) : (
            studio.webhooks.map((hook) => (
              <div
                key={hook.hookKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-semibold">{hook.label}</span>
                  <bdi dir="ltr" className="truncate font-mono text-xs text-muted-foreground">
                    {webhookUrl(hook.hookKey)}
                  </bdi>
                  <Badge variant="secondary" className="w-fit px-1.5 py-0.5 text-[11px]">
                    <bdi dir="ltr">{hook.methods.join(", ")}</bdi>
                    {hook.hmacSecretRef && <span className="ms-1 tabular-nums">· HMAC</span>}
                  </Badge>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`حذف وبهوک ${hook.label}`}
                  onClick={() => void removeWebhook(hook.hookKey)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))
          )}

          <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/60 p-3 dark:border-zinc-800/80">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hook-label" className="text-xs">
                عنوان وبهوک
              </Label>
              <Input
                id="hook-label"
                value={hookLabel}
                onChange={(e) => setHookLabel(e.target.value)}
                placeholder="مثلاً سفارش‌های فروشگاه"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hook-form" className="text-xs">
                فرم مقصد (اعتبارسنجی با اسکیمای این فرم)
              </Label>
              <select
                id="hook-form"
                value={hookFormId}
                onChange={(e) => setHookFormId(e.target.value)}
                className="min-h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
              >
                {forms.length === 0 && <option value="">فرمی موجود نیست</option>}
                {forms.map((form) => (
                  <option key={form.id} value={form.id}>
                    {form.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hook-secret" className="text-xs">
                کلید امضای HMAC (اختیاری، رمزنگاری‌شده)
              </Label>
              <Input
                id="hook-secret"
                type="password"
                value={hookSecret}
                autoComplete="new-password"
                onChange={(e) => setHookSecret(e.target.value)}
                className="font-mono"
                dir="ltr"
                placeholder="در صورت خالی‌بودن، امضا بررسی نمی‌شود"
              />
            </div>
            <Button
              loading={savingHook}
              className="self-start bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              onClick={() => void submitWebhook()}
            >
              <Plus className="size-4" aria-hidden="true" />
              ثبت وبهوک
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }
}

