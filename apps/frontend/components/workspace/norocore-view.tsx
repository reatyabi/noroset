"use client";

import { useCallback, useEffect, useState } from "react";
import { LayoutDashboard, Sparkles, Wallet } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { moduleBySlug } from "@/components/workspace/modules";
import { ApiError } from "@/lib/auth-client";
import {
  advisorChat,
  getCreditMembers,
  getCreditWallet,
  type CreditWallet,
  type MemberCredit,
} from "@/lib/norocore-api";

const TIER_LABEL: Record<string, string> = {
  NONE: "غیرفعال",
  GENERAL_ONLY: "فقط عمومی",
  SPECIFIED_AGENTS: "ایجنت‌های مشخص",
};

export function NoroCoreView() {
  const module = moduleBySlug("norocore");
  const [wallet, setWallet] = useState<CreditWallet | null>(null);
  const [members, setMembers] = useState<MemberCredit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState<Array<{ role: "user" | "ai"; text: string }>>([]);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [w, m] = await Promise.all([getCreditWallet(), getCreditMembers()]);
      setWallet(w);
      setMembers(m);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت کیف پول اعتبار.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    const text = message.trim();
    if (!text) return;
    setChat((prev) => [...prev, { role: "user", text }]);
    setMessage("");
    setSending(true);
    setError(null);
    try {
      const r = await advisorChat(text);
      setChat((prev) => [...prev, { role: "ai", text: r.allowed ? (r.reply ?? "") : (r.reason ?? "دسترسی ممکن نیست.") }]);
      await load();
    } catch (e) {
      setChat((prev) => [...prev, { role: "ai", text: e instanceof ApiError ? e.message : "خطا در دریافت پاسخ." }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <MicaWindow module={module}>
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>تلاش دوباره</Button>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-black"><Wallet className="size-4" /> کیف پول اعتبار</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading ? (
                <Skeleton className="h-10 w-full rounded-lg" />
              ) : (
                <>
                  <p className="text-sm leading-7">موجودی مرکزی:</p>
                  <p className="text-2xl font-black tabular-nums text-foreground">{wallet?.wallet.balance ?? 0}</p>
                  <p className="text-xs text-muted-foreground">اعتبار اولیه: <span className="tabular-nums">{wallet?.wallet.starterCredits ?? 0}</span></p>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-black"><Sparkles className="size-4" /> ایجنت‌ها و ضرایب</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading ? (
                <Skeleton className="h-10 w-full rounded-lg" />
              ) : (wallet?.agents ?? []).length === 0 ? (
                <p className="text-sm leading-7 text-muted-foreground">ایجنت فعالی استخدام نشده است.</p>
              ) : (
                (wallet?.agents ?? []).map((a) => (
                  <div key={a.id} className="rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{a.displayName}</p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px]">ضریب <span className="tabular-nums">{a.offering?.creditMultiplier ?? 1}x</span></Badge>
                      <span>حداقل اعتبار: <span className="tabular-nums">{a.offering?.minCreditRequired ?? 0}</span></span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-black"><LayoutDashboard className="size-4" /> سقف اعتبار اعضا</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {loading ? (
                <Skeleton className="h-10 w-full rounded-lg" />
              ) : members.length === 0 ? (
                <p className="text-sm leading-7 text-muted-foreground">عضوی یافت نشد.</p>
              ) : (
                members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{m.displayName}</span>
                    <span className="text-xs text-muted-foreground">{TIER_LABEL[m.aiTierAccess] ?? m.aiTierAccess} · <span className="tabular-nums">{m.creditsUsedThisMonth}/{m.monthlyCreditLimit}</span></span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="text-base font-black">مشاور هوشمند مدیریت استراتژیک و قانون کار</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
              {chat.length === 0 && <p className="text-sm leading-7 text-muted-foreground">پیام خود را بنویسید تا مشاور پاسخ دهد.</p>}
              {chat.map((c, i) => (
                <div key={i} className={c.role === "user" ? "self-end rounded-lg bg-slate-100 px-3 py-2 text-sm text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100" : "self-start rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90"}>
                  {c.text}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="پرسش خود را بنویسید…" />
              <Button loading={sending} onClick={() => void send()}>ارسال</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </MicaWindow>
  );
}
