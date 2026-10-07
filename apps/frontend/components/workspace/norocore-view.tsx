"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, Check, LayoutDashboard, Layers, Plus, Sparkles, Store, Wallet } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MicaWindow } from "@/components/workspace/mica-window";
import { MarketplaceCatalog } from "@/components/workspace/marketplace-catalog";
import { TeamStudio } from "@/components/workspace/team-studio";
import { LlmSettingsCard } from "@/components/workspace/llm-settings-card";
import { CreateOrganizationDialog, CreateWorkspaceDialog } from "@/components/workspace/tenant-dialogs";
import { ApiError, writeAuthSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { switchWorkspace } from "@/lib/auth-api";
import {
  addTenantMember,
  advisorChat,
  aiTierLabels,
  canManageTenant,
  getCreditWallet,
  getHierarchy,
  listTenantMembers,
  memberRoleLabels,
  updateCurrentTenant,
  type AiTierAccess,
  type CreditWallet,
  type Hierarchy,

  type MemberRole,
  type TenantMemberView,
} from "@/lib/norocore-api";


const TIER_LABEL: Record<string, string> = {
  NONE: "غیرفعال",
  GENERAL_ONLY: "فقط عمومی",
  SPECIFIED_AGENTS: "ایجنت‌های مشخص",
};

/** Kept for the legacy credit-RBAC read path (`/ai/credits/members`). */
export function tierLabel(tier: string): string {
  return TIER_LABEL[tier] ?? tier;
}


export function NoroCoreView() {
  return (
    <Suspense fallback={<NoroCoreSkeleton />}>
      <NoroCoreInner />
    </Suspense>
  );
}

/** Geometry-matched fallback so the Suspense boundary introduces zero CLS. */
function NoroCoreSkeleton() {
  return (
    <MicaWindow>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-full max-w-md rounded-lg" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </MicaWindow>
  );
}

function NoroCoreInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [studioTab, setStudioTab] = useState<"dashboard" | "catalog">(
    searchParams.get("tab") === "catalog" ? "catalog" : "dashboard",
  );
  const [wallet, setWallet] = useState<CreditWallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState<Array<{ role: "user" | "ai"; text: string }>>([]);
  const [sending, setSending] = useState(false);

  // --- 2-tier hierarchy (`سازمان / کسب‌وکار` → `فضای کاری`) -------------------
  const [hierarchy, setHierarchy] = useState<Hierarchy | null>(null);
  const [tenantMembers, setTenantMembers] = useState<TenantMemberView[]>([]);
  const [form, setForm] = useState({ name: "", slug: "", primaryLight: "", primaryDark: "", bio: "" });
  const [savingTenant, setSavingTenant] = useState(false);
  const [tenantNotice, setTenantNotice] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [memberForm, setMemberForm] = useState({
    email: "",
    fullName: "",
    roleName: "MEMBER" as MemberRole,
    aiTierAccess: "GENERAL_ONLY" as AiTierAccess,
    monthlyCreditLimit: "200",
  });
  const [savingMember, setSavingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [w, h, tm] = await Promise.all([
        getCreditWallet(),
        getHierarchy(),
        listTenantMembers(),
      ]);
      setWallet(w);
      setHierarchy(h);
      setTenantMembers(tm);

      const activeOrg = h.organizations.find((o) => o.id === h.activeOrganizationId) ?? h.organizations[0];
      const active =
        (activeOrg?.workspaces ?? []).find((ws) => ws.id === h.activeWorkspaceId) ??
        (activeOrg?.id === h.activeWorkspaceId ? activeOrg : null) ??
        activeOrg;
      const tokens = (active?.brandingTokens ?? {}) as Record<string, unknown>;
      setForm({
        name: active?.name ?? "",
        slug: active?.slug ?? "",
        primaryLight: typeof tokens.primaryLight === "string" ? tokens.primaryLight : "",
        primaryDark: typeof tokens.primaryDark === "string" ? tokens.primaryDark : "",
        bio: typeof tokens.bio === "string" ? tokens.bio : "",
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت کیف پول اعتبار.");
    } finally {
      setLoading(false);
    }
  }, []);


  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const activeOrg =
    hierarchy?.organizations.find((o) => o.id === hierarchy.activeOrganizationId) ?? hierarchy?.organizations[0] ?? null;
  const activeWorkspace =
    (activeOrg?.workspaces ?? []).find((ws) => ws.id === hierarchy?.activeWorkspaceId) ??
    (activeOrg?.id === hierarchy?.activeWorkspaceId ? activeOrg : null) ??
    activeOrg;
  const isChildWorkspace = Boolean(activeWorkspace && activeOrg && activeWorkspace.id !== activeOrg.id);

  /** URL-synchronized studio tab (`?tab=dashboard|catalog`) — DS §4. */
  function switchStudioTab(next: "dashboard" | "catalog") {
    setStudioTab(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "catalog") {
      params.set("tab", "catalog");
    } else {
      params.delete("tab");
    }
    const qs = params.toString();
    router.replace(qs ? `/core?${qs}` : "/core", { scroll: false });
  }

  async function switchTo(tenantId: string) {
    setSwitching(tenantId);
    setError(null);
    setTenantNotice(null);
    try {
      const session = await switchWorkspace(tenantId);
      writeAuthSession({ user: session.user });
      await load();
      router.refresh();
      setTenantNotice("فضای کاری فعال تغییر کرد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در تغییر فضای کاری.");
    } finally {
      setSwitching(null);
    }
  }

  async function saveTenant() {
    setSavingTenant(true);
    setError(null);
    setTenantNotice(null);
    try {
      await updateCurrentTenant({
        name: form.name.trim(),
        slug: form.slug.trim(),
        brandingTokens: {
          ...(form.primaryLight.trim() ? { primaryLight: form.primaryLight.trim() } : {}),
          ...(form.primaryDark.trim() ? { primaryDark: form.primaryDark.trim() } : {}),
          bio: form.bio,
        },
      });
      await load();
      router.refresh();
      setTenantNotice("اطلاعات کسب‌وکار / فضای کاری ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره اطلاعات.");
    } finally {
      setSavingTenant(false);
    }
  }

  async function submitMember() {
    setSavingMember(true);
    setMemberError(null);
    setMemberNotice(null);
    try {
      const result = await addTenantMember({
        email: memberForm.email.trim(),
        ...(memberForm.fullName.trim() ? { fullName: memberForm.fullName.trim() } : {}),
        roleName: memberForm.roleName,
        aiTierAccess: memberForm.aiTierAccess,
        monthlyCreditLimit: Number(memberForm.monthlyCreditLimit) || 0,
      });
      setMemberForm((prev) => ({ ...prev, email: "", fullName: "" }));
      await load();
      setMemberNotice(
        result.createdUser
          ? `عضو «${result.member.displayName}» افزوده شد و حساب کاربری جدید ساخته شد.`
          : `عضو «${result.member.displayName}» به این فضای کاری افزوده شد.`,
      );
    } catch (e) {
      setMemberError(e instanceof ApiError ? e.message : "خطا در افزودن عضو.");
    } finally {
      setSavingMember(false);
    }
  }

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
    <MicaWindow>
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100" aria-live="assertive">
            <p className="text-sm leading-7">{error}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>تلاش دوباره</Button>
          </div>
        )}

        <nav
          aria-label="بخش‌های نوروکر"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/80 bg-white p-1.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <button
            type="button"
            onClick={() => switchStudioTab("dashboard")}
            aria-pressed={studioTab === "dashboard"}
            className={cn(
              "flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors",
              studioTab === "dashboard"
                ? "bg-[#0b57d0] text-white dark:bg-blue-500 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800",
            )}
          >
            <LayoutDashboard className="size-4" aria-hidden="true" />
            داشبورد
          </button>
          <button
            type="button"
            onClick={() => switchStudioTab("catalog")}
            aria-pressed={studioTab === "catalog"}
            className={cn(
              "flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors",
              studioTab === "catalog"
                ? "bg-[#0b57d0] text-white dark:bg-blue-500 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800",
            )}
          >
            <Store className="size-4" aria-hidden="true" />
            مارکت‌پلیس الگوها
          </button>
        </nav>

        {studioTab === "catalog" ? (
          <MarketplaceCatalog />
        ) : (
          <>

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
              ) : tenantMembers.length === 0 ? (
                <p className="text-sm leading-7 text-muted-foreground">عضوی یافت نشد.</p>
              ) : (
                tenantMembers.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-2 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{m.displayName}</span>
                      {m.email && (
                        <bdi dir="ltr" className="truncate font-mono text-[10px] text-muted-foreground">{m.email}</bdi>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {memberRoleLabels[m.roleName as MemberRole] ?? m.roleName} ·{" "}
                      {aiTierLabels[m.aiTierAccess as AiTierAccess] ?? m.aiTierAccess} ·{" "}
                      <span className="tabular-nums">{m.creditsUsedThisMonth}/{m.monthlyCreditLimit}</span>
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

        </div>
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-black">
              <Plus className="size-4" />
              افزودن عضو انسانی
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">ایمیل عضو</span>
                <Input
                  dir="ltr"
                  className="font-mono"
                  inputMode="email"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="member@example.com"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">نام نمایشی (اختیاری)</span>
                <Input
                  value={memberForm.fullName}
                  onChange={(e) => setMemberForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="مثال: مریم رضایی"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">نقش در این فضای کاری</span>
                <select
                  value={memberForm.roleName}
                  onChange={(e) => setMemberForm((f) => ({ ...f, roleName: e.target.value as MemberRole }))}
                  className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
                >
                  <option value="MEMBER">{memberRoleLabels.MEMBER}</option>
                  <option value="ADMIN">{memberRoleLabels.ADMIN}</option>
                  <option value="OWNER">{memberRoleLabels.OWNER}</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">سطح دسترسی هوش مصنوعی</span>
                <select
                  value={memberForm.aiTierAccess}
                  onChange={(e) => setMemberForm((f) => ({ ...f, aiTierAccess: e.target.value as AiTierAccess }))}
                  className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
                >
                  <option value="NONE">{aiTierLabels.NONE}</option>
                  <option value="GENERAL_ONLY">{aiTierLabels.GENERAL_ONLY}</option>
                  <option value="SPECIFIED_AGENTS">{aiTierLabels.SPECIFIED_AGENTS}</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">سقف اعتبار ماهانه</span>
                <Input
                  inputMode="numeric"
                  className="tabular-nums"
                  value={memberForm.monthlyCreditLimit}
                  onChange={(e) => setMemberForm((f) => ({ ...f, monthlyCreditLimit: e.target.value }))}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                loading={savingMember}
                disabled={!canManageTenant(activeWorkspace?.roleName)}
                onClick={() => void submitMember()}
              >
                <Plus className="size-4" />
                افزودن عضو انسانی
              </Button>
              {!canManageTenant(activeWorkspace?.roleName) && (
                <span className="text-xs text-muted-foreground">
                  فقط مالک یا مدیر می‌تواند عضو اضافه کند.
                </span>
              )}
            </div>

            {memberNotice && (
              <div
                className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
                aria-live="polite"
              >
                <p className="text-sm leading-7">{memberNotice}</p>
              </div>
            )}
            {memberError && (
              <div
                className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
                aria-live="assertive"
              >
                <p className="text-sm leading-7">{memberError}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <TeamStudio canManage={canManageTenant(activeWorkspace?.roleName)} onMutated={() => void load()} />

        <LlmSettingsCard canManage={activeWorkspace?.roleName === "OWNER"} />

        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-black">
              <Building2 className="size-4" />
              مدیریت کسب‌وکار و فضاهای کاری
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {loading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ) : (
              <>
                <div className="grid gap-3 lg:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-zinc-700 dark:text-zinc-300">
                      نام {isChildWorkspace ? "فضای کاری" : "کسب‌وکار"}
                    </span>
                    <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-zinc-700 dark:text-zinc-300">نشانی (slug)</span>
                    <Input
                      dir="ltr"
                      className="font-mono"
                      value={form.slug}
                      onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                    />
                    <span className="text-xs text-muted-foreground">
                      لینک‌باکس عمومی:{" "}
                      <bdi dir="ltr" className="font-mono">
                        https://{form.slug || "your-business"}.n8l.ir
                      </bdi>
                    </span>
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-zinc-700 dark:text-zinc-300">رنگ برند (روشن)</span>
                    <Input
                      dir="ltr"
                      className="font-mono"
                      placeholder="#0b57d0"
                      value={form.primaryLight}
                      onChange={(e) => setForm((f) => ({ ...f, primaryLight: e.target.value }))}
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-zinc-700 dark:text-zinc-300">رنگ برند (تیره)</span>
                    <Input
                      dir="ltr"
                      className="font-mono"
                      placeholder="#3b82f6"
                      value={form.primaryDark}
                      onChange={(e) => setForm((f) => ({ ...f, primaryDark: e.target.value }))}
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm lg:col-span-2">
                    <span className="text-zinc-700 dark:text-zinc-300">توضیح کوتاه (نمایش در لینک‌باکس)</span>
                    <textarea
                      rows={2}
                      value={form.bio}
                      onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
                      className="rounded-lg border border-input bg-transparent px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    loading={savingTenant}
                    disabled={!canManageTenant(activeWorkspace?.roleName)}
                    onClick={() => void saveTenant()}
                  >
                    ذخیره اطلاعات
                  </Button>
                  {!canManageTenant(activeWorkspace?.roleName) && (
                    <span className="text-xs text-muted-foreground">
                      فقط مالک یا مدیر می‌تواند این اطلاعات را ویرایش کند.
                    </span>
                  )}
                </div>

                {tenantNotice && (
                  <div
                    className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
                    aria-live="polite"
                  >
                    <p className="text-sm leading-7">{tenantNotice}</p>
                  </div>
                )}

                <div className="rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    <Layers className="size-4" />
                    فضاهای کاری کسب‌وکار «{activeOrg?.name ?? "—"}»
                  </p>
                  {(activeOrg?.workspaces ?? []).length === 0 ? (
                    <p className="text-sm leading-7 text-muted-foreground">
                      هنوز فضای کاری جداگانه‌ای ساخته نشده است؛ کسب‌وکار خود به‌عنوان «فضای کاری مرکزی» فعال است.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {(activeOrg?.workspaces ?? []).map((ws) => (
                        <li
                          key={ws.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-white p-2 dark:border-zinc-800/80 dark:bg-zinc-900"
                        >
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ws.name}</span>
                            <bdi dir="ltr" className="truncate font-mono text-[10px] tabular-nums text-muted-foreground">
                              {ws.slug}
                            </bdi>
                          </span>
                          {ws.isActive ? (
                            <Badge className="px-1.5 py-0.5 text-[11px]">
                              <Check className="size-3" aria-hidden="true" />
                              فضای کاری فعال
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={switching === ws.id}
                              onClick={() => void switchTo(ws.id)}
                            >
                              سوئیچ به این فضای کاری
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <CreateWorkspaceDialog
                      orgId={activeOrg?.id ?? null}
                      orgSlug={activeOrg?.slug}
                      orgName={activeOrg?.name}
                      onCreated={() => {
                        void load();
                        router.refresh();
                      }}
                    />
                    <CreateOrganizationDialog
                      onCreated={() => {
                        void load();
                        router.refresh();
                      }}
                    />
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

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
          </>
        )}
      </div>
    </MicaWindow>
  );
}
