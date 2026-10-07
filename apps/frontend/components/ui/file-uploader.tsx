"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  deleteRemoteFile,
  requestPresign,
  uploadToS3,
  type FileMetadata,
  type PresignPutResponse,
} from "@/lib/files-api";

/** Formats a byte count for display (e.g. `2.4 MB`, `512 KB`) — `tabular-nums`. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const digits = value >= 100 || index === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[index]}`;
}

/** Parses a JSON-encoded `FileMetadata` value back into an object (or null). */
export function parseFileMetadata(value?: string): FileMetadata | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<FileMetadata>;
    if (parsed && typeof parsed === "object" && typeof parsed.key === "string" && parsed.key) {
      return {
        key: parsed.key,
        url: typeof parsed.url === "string" ? parsed.url : "",
        name: typeof parsed.name === "string" ? parsed.name : "",
        size: typeof parsed.size === "number" ? parsed.size : 0,
        mimeType: typeof parsed.mimeType === "string" ? parsed.mimeType : "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export type FileUploaderProps = {
  /** JSON-encoded `FileMetadata` (round-trips through `FormFieldRenderer`). */
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  accept?: string;
  maxSizeBytes?: number;
  label?: string;
  required?: boolean;
  id?: string;
};

type UploadState = "idle" | "uploading" | "done" | "error";

/**
 * Direct-to-S3 drag-and-drop file uploader (NoroFile, Vertical Slice 14).
 *
 * Flow: user drops/picks a file → `POST /files/presign` (PUT) → uploads
 * straight to the private bucket with a live progress bar → persists only the
 * lightweight `{ key, url, name, size, mimeType }` metadata via `onChange`.
 * A remove button issues a DELETE pre-sign to prevent orphaned objects.
 */
export function FileUploader({
  value,
  onChange,
  disabled,
  accept,
  maxSizeBytes,
  label,
  required,
  id,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [progress, setProgress] = useState(0);
  const [state, setState] = useState<UploadState>("idle");
  const [error, setError] = useState<string | null>(null);

  const metadata = parseFileMetadata(value);

  const openPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleFiles = async (files: FileList | File[] | null) => {
    if (disabled) return;
    const file = files?.[0];
    if (!file) return;

    if (maxSizeBytes && file.size > maxSizeBytes) {
      setError(`اندازه فایل بیشتر از حد مجاز (${formatFileSize(maxSizeBytes)}) است.`);
      setState("error");
      return;
    }

    setState("uploading");
    setProgress(0);
    setError(null);

    try {
      const response = await requestPresign({
        action: "PUT",
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
      });
      if (response.action !== "PUT") throw new Error("پاسخ سرور معتبر نیست.");

      await uploadToS3(response.uploadUrl, file, response.contentType, (percent) =>
        setProgress(percent),
      );

      const meta = (response as PresignPutResponse).metadata;
      onChange?.(JSON.stringify(meta));
      setState("done");
      setProgress(100);
    } catch (err) {
      setError(err instanceof Error ? err.message : "بارگذاری فایل ناموفق بود.");
      setState("error");
    }
  };

  const metadataKey = metadata?.key;

  const remove = async () => {
    if (disabled) return;
    if (metadataKey) {
      void deleteRemoteFile(metadataKey);
    }
    onChange?.("");
    setState("idle");
    setProgress(0);
    setError(null);
  };

  if (!metadata) {
    return (
      <div className="flex flex-col gap-1.5">
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={openPicker}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              openPicker();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            void handleFiles(event.dataTransfer.files);
          }}
          className={cn(
            "win11-card flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors",
            dragActive
              ? "border-[#0b57d0] bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30"
              : "border-zinc-300 hover:border-[#0b57d0]/60 dark:border-zinc-700 dark:hover:border-blue-500/60",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={accept}
            disabled={disabled}
            className="hidden"
            onChange={(event) => {
              void handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <span className="text-2xl" aria-hidden>
            📎
          </span>
          <span className="text-sm font-medium">
            {label ?? "فایل را اینجا رها کنید یا برای انتخاب کلیک کنید"}
          </span>
          {maxSizeBytes ? (
            <span className="text-xs text-muted-foreground tabular-nums">
              حداکثر {formatFileSize(maxSizeBytes)}
            </span>
          ) : null}
          {state === "error" && error ? (
            <p className="text-xs text-rose-600 dark:text-rose-400" aria-live="assertive">
              {error}
            </p>
          ) : null}
        </div>
        {required ? <span className="sr-only">الزامی</span> : null}
      </div>
    );
  }

  return (
    <div className="win11-card flex flex-col gap-2 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-xl" aria-hidden>
            📄
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{metadata.name}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatFileSize(metadata.size)}
              {metadata.mimeType ? ` · ${metadata.mimeType}` : ""}
            </p>
          </div>
        </div>
        {!disabled && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void remove()}
            aria-label="حذف فایل"
            className="shrink-0 text-rose-600 hover:text-rose-700 dark:text-rose-400"
          >
            حذف
          </Button>
        )}
      </div>

      {state === "uploading" && (
        <Progress value={progress} className="h-1.5" aria-label="پیشرفت بارگذاری" />
      )}
      {state === "error" && error && (
        <p className="text-xs text-rose-600 dark:text-rose-400" aria-live="assertive">
          {error}
        </p>
      )}
    </div>
  );
}

