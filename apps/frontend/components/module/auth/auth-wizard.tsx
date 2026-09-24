"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, KeyRound, MessageSquareText, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  completeRegistration,
  loginWithPassword,
  requestPhoneOtp,
  verifyPhoneOtp,
} from "@/lib/auth-api";
import { writeAuthSession } from "@/lib/auth-client";
import {
  identifierForAuthApi,
  maskPhone,
  normalizeLoginIdentifier,
  normalizeOtpInput,
  validatePassword,
} from "@/lib/auth-input-utils";
import { AuthLayout } from "./auth-layout";
import { AuthShell } from "./auth-shell";

type Step = "identifier" | "otp" | "password" | "profile" | "success";

const copy: Record<Step, { title: string; description: string }> = {
  identifier: {
    title: "ورود یا ثبت‌نام",
    description: "شماره موبایل یا شناسه حساب خود را وارد کنید.",
  },
  otp: {
    title: "تأیید شماره موبایل",
    description: "کد تأییدی را که برای شما ارسال شده وارد کنید.",
  },
  password: {
    title: "ورود با رمز عبور",
    description: "شناسه و رمز عبور حساب نوروست خود را وارد کنید.",
  },
  profile: {
    title: "تکمیل حساب کاربری",
    description: "برای ساخت حساب، نام و نام خانوادگی خود را وارد کنید.",
  },
  success: {
    title: "ورود انجام شد",
    description: "اکنون می‌توانید به فضای کاری نوروست ادامه دهید.",
  },
};

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("://")) return "/ac";
  return value;
}

export function AuthWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = useMemo(() => safeNext(searchParams.get("next")), [searchParams]);
  const initialMode = searchParams.get("mode") === "password" ? "password" : "identifier";

  const [step, setStep] = useState<Step>(initialMode);
  const [identifier, setIdentifier] = useState(searchParams.get("phone") ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [registrationToken, setRegistrationToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const normalizedIdentifier = identifierForAuthApi(identifier);
  const maskedIdentifier = maskPhone(normalizedIdentifier);

  async function run(action: () => Promise<void>) {
    setLoading(true);
    setErrorMessage(undefined);
    try {
      await action();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "درخواست با خطا روبه‌رو شد.");
    } finally {
      setLoading(false);
    }
  }

  function continueToNext() {
    setStep("success");
    window.setTimeout(() => router.push(next), 650);
  }

  function handleIdentifierSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const value = identifierForAuthApi(identifier);
      if (!value) throw new Error("شماره موبایل یا شناسه را وارد کنید.");
      await requestPhoneOtp({ identifier: value });
      setIdentifier(value);
      setStep("otp");
    });
  }

  function handleOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      if (code.length < 4) throw new Error("کد تأیید را کامل وارد کنید.");
      const result = await verifyPhoneOtp({ identifier: normalizedIdentifier, code });

      if (result.mode === "login") {
        writeAuthSession(result);
        continueToNext();
        return;
      }

      setRegistrationToken(result.registrationToken);
      setStep("profile");
    });
  }

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const value = identifierForAuthApi(identifier);
      if (!value) throw new Error("شماره موبایل یا شناسه را وارد کنید.");
      if (!password) throw new Error("رمز عبور را وارد کنید.");
      const result = await loginWithPassword({ identifier: value, password });
      writeAuthSession(result);
      continueToNext();
    });
  }

  function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      if (!registrationToken) throw new Error("نشست ثبت‌نام معتبر نیست. دوباره تلاش کنید.");
      if (!firstName.trim() || !lastName.trim()) throw new Error("نام و نام خانوادگی را وارد کنید.");
      const passwordError = password ? validatePassword(password) : null;
      if (passwordError) throw new Error(passwordError);
      const result = await completeRegistration({
        registrationToken,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });
      writeAuthSession(result);
      continueToNext();
    });
  }

  return (
    <AuthLayout>
      <AuthShell
        title={copy[step].title}
        description={
          step === "otp" ? (
            <>
              کد ارسال‌شده به <span dir="ltr">{maskedIdentifier}</span> را وارد کنید.
            </>
          ) : (
            copy[step].description
          )
        }
        errorMessage={errorMessage}
        footer={
          step !== "identifier" && step !== "password" && step !== "success" ? (
            <Button type="button" variant="link" size="sm" disabled={loading} onClick={() => setStep("identifier")}>
              بازگشت
            </Button>
          ) : null
        }
      >
        {step === "identifier" ? (
          <form className="flex flex-col gap-5" onSubmit={handleIdentifierSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="identifier">شماره موبایل یا شناسه</Label>
              <Input
                id="identifier"
                inputMode="tel"
                autoComplete="username"
                placeholder="09123456789"
                dir="ltr"
                value={identifier}
                onChange={(event) => setIdentifier(normalizeLoginIdentifier(event.target.value))}
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              دریافت کد تأیید
              <MessageSquareText data-icon="inline-end" className="size-4" />
            </Button>
            <Button type="button" variant="outline" className="w-full" disabled={loading} onClick={() => setStep("password")}>
              ورود با رمز عبور
              <KeyRound data-icon="inline-end" className="size-4" />
            </Button>
          </form>
        ) : null}

        {step === "otp" ? (
          <form className="flex flex-col gap-5" onSubmit={handleOtpSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="otp">کد تأیید</Label>
              <Input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                dir="ltr"
                value={code}
                onChange={(event) => setCode(normalizeOtpInput(event.target.value))}
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              تأیید و ادامه
              <ArrowLeft data-icon="inline-end" className="size-4" />
            </Button>
          </form>
        ) : null}

        {step === "password" ? (
          <form className="flex flex-col gap-5" onSubmit={handlePasswordSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password-identifier">شماره موبایل یا شناسه</Label>
              <Input
                id="password-identifier"
                autoComplete="username"
                placeholder="09123456789"
                dir="ltr"
                value={identifier}
                onChange={(event) => setIdentifier(normalizeLoginIdentifier(event.target.value))}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">رمز عبور</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              ورود
              <ArrowLeft data-icon="inline-end" className="size-4" />
            </Button>
            <Button type="button" variant="link" size="sm" disabled={loading} onClick={() => setStep("identifier")}>
              ورود با کد پیامکی
            </Button>
          </form>
        ) : null}

        {step === "profile" ? (
          <form className="flex flex-col gap-5" onSubmit={handleProfileSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="firstName">نام</Label>
                <Input id="firstName" autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="lastName">نام خانوادگی</Label>
                <Input id="lastName" autoComplete="family-name" value={lastName} onChange={(event) => setLastName(event.target.value)} />
              </div>
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              ساخت حساب
              <UserRound data-icon="inline-end" className="size-4" />
            </Button>
          </form>
        ) : null}

        {step === "success" ? (
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <span className="grid size-12 place-items-center rounded-md bg-primary/10 text-primary">
              <UserRound className="size-6" aria-hidden="true" />
            </span>
            <Button type="button" className="w-full" onClick={() => router.push(next)}>
              ادامه
              <ArrowLeft data-icon="inline-end" className="size-4" />
            </Button>
          </div>
        ) : null}
      </AuthShell>
    </AuthLayout>
  );
}
