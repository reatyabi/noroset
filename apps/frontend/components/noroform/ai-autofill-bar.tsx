"use client";

import { useState } from "react";
import { Mic, ScanLine, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/auth-client";
import { persianNumber } from "@/lib/noroform-format";
import { autofillForm, type NoroFormSchema } from "@/lib/noroform-api";

/**
 * Top-docked multimodal intake bar (DS §6): «🎙️ پر کردن با صدا» and
 * «📷 اسکن فاکتور/مدرک», each charged at `1x`. Values are only proposed to the
 * caller — the human always reviews and submits.
 */
export function AiAutofillBar({
  schema,
  onExtracted,
}: {
  schema: NoroFormSchema;
  onExtracted: (values: Record<string, string>) => void;
}) {
  const [mode, setMode] = useState<"VOICE_AI" | "VISION_OCR" | null>(null);
  const [inputText, setInputText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!schema.voiceAiEnabled && !schema.visionOcrEnabled) return null;

  async function run() {
    if (!mode) return;
    setBusy(true);
    setError(null);
    try {
      const result = await autofillForm(schema.id, mode, inputText);
      onExtracted(result.values);
      setNotice(
        `${persianNumber(Object.keys(result.values).length)} فیلد استخراج شد (${persianNumber(result.charged)} اعتبار ۱x).`,
      );
      setMode(null);
      setInputText("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "استخراج اطلاعات با خطا روبه‌رو شد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-pill-badge flex flex-col gap-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold">
          <Sparkles className="size-3.5" aria-hidden="true" />
          پر کردن هوشمند فرم
        </span>
        {schema.voiceAiEnabled && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null);
              setMode("VOICE_AI");
            }}
          >
            <Mic className="size-4" />
            🎙️ پر کردن با صدا ۱x
          </Button>
        )}
        {schema.visionOcrEnabled && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null);
              setMode("VISION_OCR");
            }}
          >
            <ScanLine className="size-4" />
            📷 اسکن فاکتور/مدرک ۱x
          </Button>
        )}
      </div>
      {notice && <p className="text-[11px] leading-5 font-semibold">{notice}</p>}

      <Dialog
        open={mode !== null}
        onOpenChange={(open) => {
          if (!open) setMode(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {mode === "VOICE_AI" ? "پر کردن فرم از متن صوتی" : "استخراج اطلاعات از فاکتور / مدرک"}
            </DialogTitle>
            <DialogDescription>
              متن گفتار یا متن استخراج‌شده از تصویر را وارد کنید؛ فیلدهای قابل تشخیص به‌صورت پیشنهادی
              پر می‌شوند و پیش از ثبت قابل ویرایش هستند.
            </DialogDescription>
          </DialogHeader>

          <Textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            className="min-h-32"
            placeholder={
              mode === "VOICE_AI"
                ? "نام و نام خانوادگی: علی رضایی، موبایل ۰۹۱۲۱۲۳۴۵۶۷، کد ملی ۰۴۹۹۳۷۰۸۹۹، مبلغ ۲۵۰۰۰۰۰ تومان"
                : "بانک ملت — شبا IR120570000000000000000001 — مبلغ ۱۲٬۵۰۰٬۰۰۰ ریال — تاریخ 1405/02/18"
            }
          />

          {error && (
            <p className="text-xs leading-6 text-rose-600 dark:text-rose-300" aria-live="assertive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)}>
              انصراف
            </Button>
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              loading={busy}
              onClick={() => void run()}
            >
              استخراج و پر کردن (۱x)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
