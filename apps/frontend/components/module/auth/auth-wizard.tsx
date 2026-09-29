"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, KeyRound, ShieldCheck, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginWithPassword, register } from "@/lib/auth-api";
import { writeAuthSession } from "@/lib/auth-client";
import { validatePassword } from "@/lib/auth-input-utils";
import { useLogout, useSession } from "@/hooks/use-session";
import { AuthLayout } from "./auth-layout";
import { AuthShell } from "./auth-shell";

type Mode = "login" | "register";

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("://")) return "/norocore";
  return value;
}

export function AuthWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = useMemo(() => safeNext(searchParams.get("next")), [searchParams]);

  // A live session no longer force-redirects away from `/auth`; instead we offer
  // an explicit shortcut back to the workspace while keeping the form usable.
  const { user, authenticated, refresh } = useSession();
  const { signOut, pending: signingOut } = useLogout();

  const [mode, setMode] = useState<Mode>(searchParams.get("mode") === "register" ? "register" : "login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  const copy = {
    login: {
      title: "ورود به نوروست",
      description: "ایمیل یا شماره موبایل و رمز عبور خود را وارد کنید.",
    },
    register: {
      title: "ساخت فضای کاری",
      description: "حساب شما به‌همراه یک فضای کاری اختصاصی به‌صورت خودکار ساخته می‌شود.",
    },
  }[mode];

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

  function continueToWorkspace() {
    router.push(next);
    router.refresh();
  }

  /** Clears the session then re-reads `/auth/me` so the signed-in notice disappears. */
  async function switchAccount() {
    await signOut();
    await refresh();
  }

  function handleLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      if (!email.trim()) throw new Error("ایمیل یا شماره موبایل را وارد کنید.");
      if (!password) throw new Error("رمز عبور را وارد کنید.");
      const result = await loginWithPassword({ identifier: email.trim().toLowerCase(), password });
      writeAuthSession(result);
      continueToWorkspace();
    });
  }

  function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      if (!fullName.trim()) throw new Error("نام و نام خانوادگی را وارد کنید.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error("ایمیل معتبر وارد کنید.");
      const passwordError = validatePassword(password);
      if (passwordError) throw new Error(passwordError);
      const result = await register({ email: email.trim().toLowerCase(), password, fullName: fullName.trim() });
      writeAuthSession(result);
      continueToWorkspace();
    });
  }

  return (
    <AuthLayout>
      <AuthShell
        title={copy.title}
        description={copy.description}
        errorMessage={errorMessage}
        footer={
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={loading}
            onClick={() => {
              setErrorMessage(undefined);
              setMode(mode === "login" ? "register" : "login");
            }}
          >
            {mode === "login" ? "حساب ندارید؟ ثبت‌نام" : "حساب دارید؟ ورود"}
          </Button>
        }
      >
        {authenticated ? (
          <div className="flex flex-col gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm leading-6">
            <p>
              شما از قبل وارد شده‌اید
              {user?.fullName ? <> به‌عنوان «{user.fullName}»</> : null}. برای ادامه به فضای کاری
              بروید یا با حساب دیگری وارد شوید.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={signingOut} onClick={continueToWorkspace}>
                ادامه به فضای کاری
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={signingOut}
                onClick={() => void switchAccount()}
              >
                ورود با حساب دیگر
              </Button>
            </div>
          </div>
        ) : null}
        {mode === "login" ? (
          <form className="flex flex-col gap-5" onSubmit={handleLoginSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="login-email">ایمیل یا شماره موبایل</Label>
              <Input
                id="login-email"
                inputMode="email"
                autoComplete="username"
                placeholder="you@example.com"
                dir="ltr"
                className="text-start"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="login-password">رمز عبور</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              ورود
              <KeyRound data-icon="inline-end" className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={loading}
              onClick={() => setMode("register")}
            >
              ساخت حساب جدید
              <UserRound data-icon="inline-end" className="size-4" />
            </Button>
          </form>
        ) : (
          <form className="flex flex-col gap-5" onSubmit={handleRegisterSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="register-name">نام و نام خانوادگی</Label>
              <Input
                id="register-name"
                autoComplete="name"
                placeholder="نام شما"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="register-email">ایمیل</Label>
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                dir="ltr"
                className="text-start"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="register-password">رمز عبور</Label>
              <Input
                id="register-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <p className="text-xs leading-6 text-muted-foreground">حداقل ۱۰ کاراکتر، ترکیبی از حرف و عدد.</p>
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              ساخت حساب و فضای کاری
              <ShieldCheck data-icon="inline-end" className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={loading}
              onClick={() => setMode("login")}
            >
              بازگشت به ورود
              <ArrowLeft data-icon="inline-end" className="size-4 rtl:-scale-x-100" />
            </Button>
          </form>
        )}
      </AuthShell>
    </AuthLayout>
  );
}

