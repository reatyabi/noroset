"use client";

import { CheckCircle2, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { receiptTimestamp } from "@/lib/noroform-format";
import type { DigitalReceipt } from "@/lib/noroform-api";

/**
 * Printable / copyable Digital Tracking Receipt shown right after a successful
 * submit (both the workspace Studio and the public `n8l` form card reuse it).
 */
export function DigitalReceiptCard({
  receipt,
  onReset,
  readOnlyLinks,
}: {
  receipt: DigitalReceipt;
  onReset?: () => void;
  /** When true (public surface) no workspace shortcuts are rendered. */
  readOnlyLinks?: boolean;
}) {
  const lines = [
    `فرم: ${receipt.formTitle}`,
    `کد رهگیری: ${receipt.trackingCode}`,
    `زمان ثبت: ${receiptTimestamp(receipt.submittedAt)}`,
    `شناسه ثبت: ${receipt.submissionId}`,
  ].join("\n");

  return (
    <div
      className="receipt-printer flex flex-col gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2">
        <CheckCircle2 className="size-5" aria-hidden="true" />
        <h3 className="text-sm font-black">رسید دیجیتال ثبت</h3>
      </div>

      <dl className="grid gap-2 text-xs leading-6 sm:grid-cols-2">
        <div>
          <dt className="text-emerald-800/80 dark:text-emerald-200/80">کد رهگیری</dt>
          <dd className="font-mono font-bold tabular-nums">
            <bdi dir="ltr">{receipt.trackingCode}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-emerald-800/80 dark:text-emerald-200/80">زمان ثبت</dt>
          <dd className="tabular-nums">{receiptTimestamp(receipt.submittedAt)}</dd>
        </div>
        <div>
          <dt className="text-emerald-800/80 dark:text-emerald-200/80">فرم</dt>
          <dd>{receipt.formTitle}</dd>
        </div>
        <div>
          <dt className="text-emerald-800/80 dark:text-emerald-200/80">شناسه ثبت</dt>
          <dd className="truncate font-mono">
            <bdi dir="ltr">{receipt.submissionId.slice(0, 8)}</bdi>
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={lines} label="کپی رسید" size="sm" />
        {!readOnlyLinks && receipt.createdRecordId && (
          <>
            <a
              href="/norofile"
              className="inline-flex min-h-9 items-center rounded-lg border border-emerald-700/40 px-3 text-xs font-semibold hover:bg-emerald-500/10"
            >
              مشاهده در نوروفایل
            </a>
            <a
              href="/norodata"
              className="inline-flex min-h-9 items-center rounded-lg border border-emerald-700/40 px-3 text-xs font-semibold hover:bg-emerald-500/10"
            >
              ویرایش در نورودیتا
            </a>
          </>
        )}
        {onReset && (
          <Button variant="outline" size="sm" onClick={onReset}>
            <RotateCcw className="size-4" />
            ثبت فرم جدید
          </Button>
        )}
      </div>
    </div>
  );
}
