"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QrCode } from "@/components/ui/qr-code";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FieldEditor } from "@/components/noroform/field-editor";
import { ApiError, getApiUrl } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import {
  updateFormSchema,
  type FormField,
  type FormStatus,
  type FormVisibility,
  type NoroFormSchema,
} from "@/lib/noroform-api";

interface MemberOption {
  id: string;
  displayName: string;
  memberType: string;
}

interface FlowOption {
  id: string;
  title: string;
}

/**
 * Tab 2 — visual designer & settings: field editor (add/edit/required/reorder/
 * delete), AI switches, ON_CAPTURE agent binding, workflow linkage, publication
 * controls and the n8l share box with an inline QR code.
 */
export function FormStudioSettings({
  schema,
  tenantSlug,
  onUpdated,
}: {
  schema: NoroFormSchema;
  tenantSlug: string;
  onUpdated: (schema: NoroFormSchema) => void;
}) {
  const [title, setTitle] = useState(schema.title);
  const [fields, setFields] = useState<FormField[]>(schema.fieldsSchema);
  const [description, setDescription] = useState(schema.multimodalConfig.description ?? "");
  const [voiceAiEnabled, setVoiceAiEnabled] = useState(schema.voiceAiEnabled);
  const [visionOcrEnabled, setVisionOcrEnabled] = useState(schema.visionOcrEnabled);
  const [visibility, setVisibility] = useState<FormVisibility>(schema.visibility);
  const [status, setStatus] = useState<FormStatus>(schema.status);
  const [agentId, setAgentId] = useState(schema.multimodalConfig.onCaptureAgentMembershipId ?? "");
  const [flowId, setFlowId] = useState(schema.linkedFlowId ?? "");
  const [agents, setAgents] = useState<MemberOption[]>([]);
  const [flows, setFlows] = useState<FlowOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Sync local editor state whenever the selected schema changes. Performed
  // during render (the "adjust state on prop change" pattern) so no effect
  // triggers a synchronous cascading setState.
  const [syncedSchema, setSyncedSchema] = useState(schema);
  if (syncedSchema !== schema) {
    setSyncedSchema(schema);
    setTitle(schema.title);
    setFields(schema.fieldsSchema);
    setDescription(schema.multimodalConfig.description ?? "");
    setVoiceAiEnabled(schema.voiceAiEnabled);
    setVisionOcrEnabled(schema.visionOcrEnabled);
    setVisibility(schema.visibility);
    setStatus(schema.status);
    setAgentId(schema.multimodalConfig.onCaptureAgentMembershipId ?? "");
    setFlowId(schema.linkedFlowId ?? "");
    setNotice(null);
    setError(null);
  }

  // Hired AI agents + flow definitions feed the ON_CAPTURE / workflow selectors.
  // Both degrade silently to "no options" when those modules are not provisioned.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [members, flowRows] = await Promise.all([
        fetch(`${getApiUrl()}/ai/credits/members`, { credentials: "include" })
          .then((r) => (r.ok ? (r.json() as Promise<MemberOption[]>) : []))
          .catch(() => [] as MemberOption[]),
        fetch(`${getApiUrl()}/noroflow/definitions`, { credentials: "include" })
          .then((r) => (r.ok ? (r.json() as Promise<FlowOption[]>) : []))
          .catch(() => [] as FlowOption[]),
      ]);
      if (cancelled) return;
      setAgents((members ?? []).filter((m) => m.memberType === "AI_AGENT"));
      setFlows(Array.isArray(flowRows) ? flowRows : []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const shareUrl = useMemo(() => (tenantSlug ? `https://${tenantSlug}.n8l.ir` : ""), [tenantSlug]);
  // Slice 11: the derived public-gateway address (`/f/<slug>`) for this form.
  const publicFormLink = useMemo(() => {
    const base = typeof window === "undefined" ? "" : window.location.origin;
    return schema.publicUrl ? `${base}${schema.publicUrl}` : (schema.publicUrl ?? "");
  }, [schema.publicUrl]);

  const update = useCallback((index: number, patch: Partial<FormField>) => {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }, []);

  const move = useCallback((index: number, direction: -1 | 1) => {
    setFields((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((f, i) => ({ ...f, order: i }));
    });
  }, []);

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await updateFormSchema(schema.id, {
        title,
        status,
        fieldsSchema: fields.map((f, i) => ({ ...f, order: i })),
        linkedFlowId: flowId || null,
        multimodalConfig: {
          voiceAiEnabled,
          visionOcrEnabled,
          visibility,
          description,
          onCaptureAgentMembershipId: agentId || null,
        },
      });
      onUpdated(next);
      setNotice("تغییرات ذخیره و جدول .norodata هم‌گام شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیره تغییرات با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div
          className="rounded-lg border-s-4 border-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
        </div>
      )}
      {notice && (
        <div className="rounded-lg border-s-4 border-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
          <p className="text-sm leading-7">{notice}</p>
        </div>
      )}

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-base font-black">اطلاعات پایه</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="studio-title" className="text-xs">
              عنوان فرم
            </Label>
            <Input id="studio-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="studio-description" className="text-xs">
              توضیح فرم (برای صفحه عمومی)
            </Label>
            <Textarea
              id="studio-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-20"
            />
          </div>
        </CardContent>
      </Card>

      <FieldEditor
        fields={fields}
        onChange={update}
        onMove={move}
        onRemove={(index) => setFields((prev) => prev.filter((_, i) => i !== index))}
        onAdd={() =>
          setFields((prev) => [
            ...prev,
            {
              name: `field_${prev.length + 1}`,
              label: "فیلد جدید",
              type: "text",
              required: false,
              order: prev.length,
            },
          ])
        }
      />
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-base font-black">هوش مصنوعی و گردش‌کار</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <SwitchRow
            id="studio-voice"
            label="🎙️ پر کردن با صدا (VOICE_AI) — ۱x"
            checked={voiceAiEnabled}
            onChange={setVoiceAiEnabled}
          />
          <SwitchRow
            id="studio-ocr"
            label="📷 اسکن فاکتور/مدرک (VISION_OCR) — ۱x"
            checked={visionOcrEnabled}
            onChange={setVisionOcrEnabled}
          />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="studio-agent" className="text-xs">
              ایجنت مسئول پردازش هنگام ثبت (ON_CAPTURE)
            </Label>
            <select
              id="studio-agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="">— بدون ایجنت —</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.displayName}
                </option>
              ))}
            </select>
            {agents.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                ایجنتی استخدام نشده است. از مارکت‌پلیس یک ایجنت اضافه کنید.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="studio-flow" className="text-xs">
              گردش‌کار متصل (NoroFlow)
            </Label>
            <select
              id="studio-flow"
              value={flowId}
              onChange={(e) => setFlowId(e.target.value)}
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="">— بدون گردش‌کار —</option>
              {flows.map((flow) => (
                <option key={flow.id} value={flow.id}>
                  {flow.title}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-base font-black">انتشار و اشتراک‌گذاری</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="studio-status" className="text-xs">
                وضعیت
              </Label>
              <select
                id="studio-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as FormStatus)}
                className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="DRAFT">پیش‌نویس</option>
                <option value="PUBLISHED">منتشرشده</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="studio-visibility" className="text-xs">
                سطح دسترسی
              </Label>
              <select
                id="studio-visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as FormVisibility)}
                className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="INTERNAL">داخلی (فقط فضای کاری)</option>
                <option value="EXTERNAL_PUBLIC">عمومی (خارجی)</option>
              </select>
            </div>
          </div>

          {shareUrl && visibility === "EXTERNAL_PUBLIC" && status === "PUBLISHED" && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-zinc-200/70 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950/90">
              <QrCode value={shareUrl} width={96} className="rounded-lg bg-white p-1" />
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold">لینک عمومی لینک‌باکس سازمان</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  <bdi dir="ltr">{shareUrl}</bdi>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  این فرم در صفحه عمومی n8l برای همه بازدیدکنندگان نمایش داده می‌شود.
                </span>
              </div>
            </div>
          )}

          {/* Slice 11: direct external submission link (`/f/<slug>`). */}
          {publicFormLink && visibility === "EXTERNAL_PUBLIC" && status === "PUBLISHED" && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-zinc-200/70 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950/90">
              <QrCode
                value={publicFormLink}
                width={96}
                className="rounded-lg bg-white p-1"
              />
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold">لینک ارسال مستقیم (فرم عمومی)</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  <bdi dir="ltr" className="tabular-nums">
                    {publicFormLink}
                  </bdi>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  این آدرس بدون نیاز به ورود، فقط همین فرم را برای کاربران بیرونی نمایش می‌دهد.
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              loading={busy}
              onClick={() => void save()}
            >
              <Save className="size-4" />
              ذخیره تغییرات
            </Button>
            <Badge variant="secondary" className="tabular-nums">
              {persianNumber(fields.length)} فیلد
            </Badge>
          </div>
        </CardContent>
      </Card>

    </div>
  );
}

/** Instant-effect settings toggle (DS §6 Boolean Toggle → `<Switch />`). */
function SwitchRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-950/90"
    >
      <span className="text-xs font-semibold">{label}</span>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
