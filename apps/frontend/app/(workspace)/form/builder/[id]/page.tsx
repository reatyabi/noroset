"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { FormBuilder } from "@/components/noroform/builder/form-builder";
import { FormPreviewDialog } from "@/components/noroform/form-preview-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { ApiError } from "@/lib/auth-client";
import { getFormSchema, type NoroFormSchema } from "@/lib/noroform-api";

/**
 * NoroForm design surface — `/form/builder/[id]`.
 *
 * The live preview is rendered as a modal from this page (`FormPreviewDialog`)
 * instead of a dedicated `/form/[id]/preview` route, so the builder previews
 * the in-editor (unsaved) draft via `FormBuilder`'s `onPreview` callback.
 */
export default function FormBuilderPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [schema, setSchema] = useState<NoroFormSchema | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSchema, setPreviewSchema] = useState<NoroFormSchema | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getFormSchema(id)
      .then((s) => {
        if (!cancelled) setSchema(s);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "خطا در دریافت فرم.");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  function openPreview(draft: NoroFormSchema) {
    setPreviewSchema(draft);
    setPreviewOpen(true);
  }

  return (
    <MicaWindow>
      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => window.location.reload()}>
            تلاش دوباره
          </Button>
        </div>
      )}
      {!schema && !error ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24 w-full rounded-lg" />
          <div className="grid gap-4 lg:grid-cols-[15rem_1fr_18rem]">
            <Skeleton className="h-96 rounded-lg" />
            <Skeleton className="h-96 rounded-lg" />
            <Skeleton className="h-96 rounded-lg" />
          </div>
        </div>
      ) : schema ? (
        <FormBuilder schema={schema} onUpdated={setSchema} onPreview={openPreview} />
      ) : null}

      <FormPreviewDialog
        schema={previewSchema ?? schema}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
      />
    </MicaWindow>
  );
}
