"use client";

import { useState } from "react";
import { CheckCircle2, Monitor, Smartphone } from "lucide-react";

import { FormRenderer, type FormValues } from "@/components/noroform/renderer/form-renderer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/auth-client";
import { submitForm, type DigitalReceipt, type NoroFormSchema } from "@/lib/noroform-api";

/**
 * Modal live preview for the NoroForm design surface (`/form/builder/[id]`).
 *
 * Extracted from the former `/form/[id]/preview` route so previewing no longer
 * requires a dedicated page — it opens as a modal over the builder and renders
 * the in-editor draft passed by `FormBuilder.onPreview` (unsaved changes
 * included). The preview body remounts on every open (`key`), so viewport,
 * receipt and error state start fresh each time.
 */
export function FormPreviewDialog({
  schema,
  open,
  onOpenChange,
}: {
  schema: NoroFormSchema | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>پیش‌نمایش فرم</DialogTitle>
          <DialogDescription>
            {schema
              ? `نمای زندهٔ فرم «${schema.title}» با تغییرات ذخیره‌نشده.`
              : "فرمی برای پیش‌نمایش انتخاب نشده است."}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex flex-col gap-4">
          {open && schema ? <PreviewBody key={schema.id} schema={schema} /> : null}
        </DialogPanel>

        <DialogFooter>
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ schema }: { schema: NoroFormSchema }) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(values: FormValues) {
    setSubmitError(null);
    try {
      setReceipt(await submitForm(schema.id, { submissionPayload: values }));
    } catch (e) {
      setSubmitError(e instanceof ApiError ? e.message : "ثبت فرم با خطا روبه‌رو شد.");
    }
  }

  return (
    <>
      <div className="flex items-center justify-end gap-1">
        <Button
          variant={viewport === "desktop" ? "default" : "outline"}
          size="sm"
          aria-pressed={viewport === "desktop"}
          onClick={() => setViewport("desktop")}
        >
          <Monitor className="size-4" aria-hidden="true" />
          دسکتاپ
        </Button>
        <Button
          variant={viewport === "mobile" ? "default" : "outline"}
          size="sm"
          aria-pressed={viewport === "mobile"}
          onClick={() => setViewport("mobile")}
        >
          <Smartphone className="size-4" aria-hidden="true" />
          موبایل
        </Button>
      </div>

      <div className={viewport === "mobile" ? "mx-auto w-full max-w-[390px]" : "w-full"}>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
          <FormRenderer
            formId={schema.id}
            fields={schema.fieldsSchema}
            config={schema.multimodalConfig}
            onSubmit={handleSubmit}
          />
        </div>
      </div>

      {submitError && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{submitError}</p>
        </div>
      )}

      {receipt && (
        <div className="flex flex-col gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-5 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-5" aria-hidden="true" />
            <span className="text-sm font-bold">ثبت شد.</span>
          </div>
          <p className="text-xs leading-6">
            کد رهگیری:{" "}
            <bdi dir="ltr" className="font-mono font-bold tabular-nums">
              {receipt.trackingCode}
            </bdi>
          </p>
        </div>
      )}
    </>
  );
}
