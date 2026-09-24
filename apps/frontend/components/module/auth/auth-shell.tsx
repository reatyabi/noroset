"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type AuthShellProps = {
  title: string;
  description?: ReactNode;
  errorMessage?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function AuthShell({
  title,
  description,
  errorMessage,
  footer,
  children,
  className,
}: AuthShellProps) {
  return (
    <div className={cn("w-full max-w-md", className)}>
      <Card density="comfortable" className="shadow-[0_28px_80px_rgb(36_36_36/14%)] [--card-spacing:--spacing(6)] hover:translate-y-0 hover:shadow-[0_28px_80px_rgb(36_36_36/14%)]">
        <CardHeader className="items-center text-center">
          <Link href="/" className="mb-2 inline-flex items-center gap-2 text-lg font-black text-foreground">
            <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            نوروست
          </Link>
          <CardTitle className="whitespace-normal text-center text-2xl font-black leading-9">
            <h1>{title}</h1>
          </CardTitle>
          {description ? (
            <CardDescription className="line-clamp-none text-center leading-7">
              {description}
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2.5 text-sm leading-6 text-destructive"
            >
              {errorMessage}
            </div>
          ) : null}
          {children}
        </CardContent>
        <CardFooter className="flex-col gap-3 text-center">
          {footer}
          <p className="text-xs leading-6 text-muted-foreground">
            با ادامه،{" "}
            <Link href="/terms" className="font-medium text-primary underline underline-offset-4">
              قوانین
            </Link>{" "}
            و{" "}
            <Link href="/privacy" className="font-medium text-primary underline underline-offset-4">
              حریم خصوصی
            </Link>{" "}
            نوروست را می‌پذیرید.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
