"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Bell,
  Bot,
  Cpu,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  LogIn,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, writeAuthSession } from "@/lib/auth-client";
import {
  GLOBAL_AGENT_FALLBACK_AVATAR,
  announcementSeverityLabels,
  createGlobalAgent,
  createMarketplaceTemplate,
  deleteGlobalAgent,
  deleteMarketplaceTemplate,
  getBillingLedger,
  getGlobalAgentModelOptions,
  getLlmRouter,
  getPlansAndFlags,
  getPlatformOverview,
  globalAgentStatusLabels,
  impersonateTenant,
  listAnnouncements,
  listGlobalAgents,
  listGlobalUsers,
  listMarketplaceTemplates,
  listPlatformTenants,
  marketplaceTemplateStatusLabels,
  platformStatusLabels,
  saveAnnouncements,
  saveLlmRouter,
  savePlansAndFlags,
  setTenantStatus,
  setUserActive,
  testLlmRouter,
  topUpTenant,
  updateGlobalAgent,
  updateMarketplaceTemplate,
  type AnnouncementView,
  type GlobalAgentInput,
  type GlobalAgentView,
  type GlobalUserView,
  type LlmRouterTestResult,
  type LlmRouterView,
  type MarketplaceTemplateInput,
  type MarketplaceTemplateStatus,
  type MarketplaceTemplateView,
  type OverviewPayload,
  type PlatformFlagsView,
  type PlatformPlanView,
  type TenantAdminView,
  type TenantTopUpEntry,
} from "@/lib/platform-api";
import { cn } from "@/lib/utils";

type StudioTab = "overview" | "tenants" | "users" | "plans" | "router" | "agents" | "templates" | "announcements";

const TABS: Array<{ key: StudioTab; label: string }> = [
  { key: "overview", label: "نمای کلی و سخت‌افزار" },
  { key: "tenants", label: "فضاهای کاری و صورتحساب" },
  { key: "users", label: "کاربران سراسری" },
  { key: "plans", label: "پلن‌ها و ماژول‌ها" },
  { key: "router", label: "مسیریاب مدل زبانی" },
  { key: "agents", label: "مدیریت ایجنت‌ها" },
  { key: "templates", label: "مارکت‌پلیس" },
  { key: "announcements", label: "اطلاعیه‌های سراسری" },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

/**
 * "NoroSet OS" — SuperAdmin platform studio (Vertical Slice 10).
 *
 * Lives at the independent top-level `/platform` route (NOT under
 * `(workspace)`), so it is physically separated from workspace components and
 * owns no workspace chrome. Six tabs over the frozen 27-table schema, all global
 * state stored on the reserved system tenant (`sys_noroset`). Gated server-side
 * to `SUPER_ADMIN`; this component also renders a locked state for any other role.
 */
export function PlatformStudio({ canAccess }: { canAccess: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<StudioTab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [tenants, setTenants] = useState<TenantAdminView[]>([]);
  const [ledger, setLedger] = useState<TenantTopUpEntry[]>([]);
  const [users, setUsers] = useState<GlobalUserView[]>([]);
  const [plans, setPlans] = useState<PlatformPlanView[]>([]);
  const [flags, setFlags] = useState<PlatformFlagsView | null>(null);
  const [routerCfg, setRouterCfg] = useState<LlmRouterView | null>(null);
  const [routerTest, setRouterTest] = useState<LlmRouterTestResult | null>(null);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [announcements, setAnnouncements] = useState<AnnouncementView[]>([]);
  const [agents, setAgents] = useState<GlobalAgentView[]>([]);
  const [agentModels, setAgentModels] = useState<string[]>([]);
  const [templates, setTemplates] = useState<MarketplaceTemplateView[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!canAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, ts, lg, us, pf, rt, an, ag, am, tpl] = await Promise.all([
        getPlatformOverview(),
        listPlatformTenants(),
        getBillingLedger(),
        listGlobalUsers(),
        getPlansAndFlags(),
        getLlmRouter(),
        listAnnouncements(),
        listGlobalAgents(),
        getGlobalAgentModelOptions(),
        listMarketplaceTemplates(),
      ]);
      setOverview(ov);
      setTenants(ts);
      setLedger(lg);
      setUsers(us);
      setPlans(pf.plans);
      setFlags(pf.flags);
      setRouterCfg(rt);
      setAnnouncements(an);
      setAgents(ag);
      setAgentModels(am.models);
      setTemplates(tpl);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت داده‌های پلتفرم.");
    } finally {
      setLoading(false);
    }
  }, [canAccess]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);


  async function handleTopUp(id: string, amount: number, note: string) {
    setError(null);
    setNotice(null);
    try {
      const result = await topUpTenant(id, amount, note);
      setTenants((prev) => prev.map((t) => (t.id === id ? { ...t, balance: result.balance } : t)));
      setLedger((prev) => [result.entry, ...prev]);
      setNotice(`شارژ انجام شد؛ موجودی جدید: ${result.balance.toLocaleString("fa-IR")} اعتبار.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در شارژ اعتبار.");
    }
  }

  async function handleTenantStatus(id: string, status: "ACTIVE" | "SUSPENDED" | "TRIAL") {
    setError(null);
    setNotice(null);
    try {
      await setTenantStatus(id, status);
      setTenants((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
      setNotice("وضعیت فضای کاری به‌روزرسانی شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در تغییر وضعیت.");
    }
  }

  async function handleImpersonate(tenant: TenantAdminView) {
    setError(null);
    setNotice(null);
    try {
      const result = await impersonateTenant(tenant.id);
      writeAuthSession({
        user: {
          userId: result.user.userId,
          email: result.user.email,
          phone: null,
          fullName: result.user.fullName,
          tenantId: result.user.tenantId,
          tenantSlug: result.user.tenantSlug,
          membershipId: result.user.membershipId,
          roleName: result.user.roleName,
          permissions: result.user.permissions,
          activeModules: result.user.activeModules,
          shadowModules: result.user.shadowModules,
        },
      });
      setNotice(`ورود به فضای کاری «${tenant.name}» انجام شد.`);
      router.push("/core");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ورود به فضای کاری.");
    }
  }

  async function handleUserActive(id: string, isActive: boolean) {
    setError(null);
    try {
      await setUserActive(id, isActive);
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, isActive } : u)));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در تغییر وضعیت کاربر.");
    }
  }

  async function handleSavePlans() {
    if (!flags) return;
    setError(null);
    setNotice(null);
    try {
      const saved = await savePlansAndFlags(plans, flags);
      setPlans(saved.plans);
      setFlags(saved.flags);
      setNotice("پلن‌ها و پرچم‌های سراسری ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره پلن‌ها.");
    }
  }

  async function handleSaveRouter() {
    if (!routerCfg) return;
    setError(null);
    setNotice(null);
    try {
      const saved = await saveLlmRouter({
        providers: routerCfg.providers.map((p) => ({
          id: p.id,
          label: p.label,
          baseURL: p.baseURL,
          models: p.models,
          creditMultiplier: p.creditMultiplier,
          minCreditRequired: p.minCreditRequired,
          enabled: p.enabled,
          priority: p.priority,
          ...(keyDrafts[p.id]?.trim() ? { apiKey: keyDrafts[p.id].trim() } : {}),
        })),
        fallbackProviderId: routerCfg.fallbackProviderId,
      });
      setRouterCfg(saved);
      setKeyDrafts({});
      setNotice("مسیریاب مدل زبانی ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره مسیریاب.");
    }
  }

  async function handleTestRouter() {
    setError(null);
    setNotice(null);
    try {
      setRouterTest(await testLlmRouter());
    } catch (e) {
      setRouterTest({ ok: false, message: e instanceof ApiError ? e.message : "خطا در آزمون اتصال." });
    }
  }

  async function handleSaveAnnouncements() {
    setError(null);
    setNotice(null);
    try {
      await saveAnnouncements(announcements);
      setNotice("اطلاعیه‌های سراسری ذخیره شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره اطلاعیه‌ها.");
    }
  }

  async function handleSaveAgent(input: GlobalAgentInput, existingId: string | null) {
    setError(null);
    setNotice(null);
    try {
      if (existingId) {
        const saved = await updateGlobalAgent(existingId, input);
        setAgents((prev) => prev.map((agent) => (agent.id === existingId ? saved : agent)));
        setNotice(`ایجنت «${saved.name}» به‌روزرسانی شد.`);
      } else {
        const saved = await createGlobalAgent(input);
        setAgents((prev) => [saved, ...prev]);
        setNotice(`ایجنت «${saved.name}» ساخته شد.`);
      }
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره ایجنت سراسری.");
      return false;
    }
  }

  async function handleDeleteAgent(id: string) {
    setError(null);
    setNotice(null);
    try {
      await deleteGlobalAgent(id);
      setAgents((prev) => prev.filter((agent) => agent.id !== id));
      setNotice("ایجنت سراسری حذف شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در حذف ایجنت.");
    }
  }

  async function handleSaveTemplate(input: MarketplaceTemplateInput, existingId: string | null) {
    setError(null);
    setNotice(null);
    try {
      if (existingId) {
        const saved = await updateMarketplaceTemplate(existingId, input);
        setTemplates((prev) => prev.map((tpl) => (tpl.id === existingId ? saved : tpl)));
        setNotice(`الگوی «${saved.title}» به‌روزرسانی شد.`);
      } else {
        const saved = await createMarketplaceTemplate(input);
        setTemplates((prev) => [saved, ...prev]);
        setNotice(`الگوی «${saved.title}» ساخته شد.`);
      }
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در ذخیره الگوی مارکت‌پلیس.");
      return false;
    }
  }

  async function handleDeleteTemplate(id: string) {
    setError(null);
    setNotice(null);
    try {
      await deleteMarketplaceTemplate(id);
      setTemplates((prev) => prev.filter((tpl) => tpl.id !== id));
      setNotice("الگوی مارکت‌پلیس حذف شد.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در حذف الگو.");
    }
  }


  if (!canAccess) {
    return (
      <div className="flex w-full flex-col gap-5">
        <div
          className="rounded-lg border-s-4 border-s-amber-500 bg-amber-500/15 p-4 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100"
          role="alert"
        >
          <p className="flex items-center gap-2 text-sm leading-7 font-bold">
            <ShieldCheck className="size-4" /> دسترسی محدود
          </p>
          <p className="text-sm leading-7">
            استودیوی «نوروست او اس» تنها برای مدیران ارشد پلتفرم (SuperAdmin) قابل دسترسی است.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-lg font-black">
            <ShieldCheck className="size-5 text-[#0b57d0] dark:text-blue-400" />
            NoroSet OS — استودیوی مدیریت پلتفرم
          </h2>
          <p className="text-xs text-muted-foreground">
            لایه ذخیره‌سازی سراسری؛ مستأجر سیستمی{" "}
            <bdi dir="ltr" className="font-mono tabular-nums">
              {overview?.platform.systemTenantSlug ?? "sys_noroset"}
            </bdi>
          </p>
        </div>
        <Button variant="outline" size="sm" loading={loading} onClick={() => void load()}>
          <RefreshCw className="size-4" />
          بازخوانی
        </Button>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="بخش‌های استودیوی پلتفرم">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            onClick={() => setTab(entry.key)}
            aria-current={tab === entry.key ? "page" : undefined}
            className={cn(
              "flex min-h-10 items-center gap-2 rounded-lg border px-3.5 text-sm transition-colors",
              tab === entry.key
                ? "border-transparent bg-[#0b57d0] text-white dark:bg-blue-500 dark:text-zinc-950"
                : "border-zinc-200/80 bg-white text-zinc-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
            )}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
        </div>
      )}
      {notice && (
        <div
          className="rounded-lg border-s-4 border-s-emerald-600 bg-emerald-500/15 p-3 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
          aria-live="polite"
        >
          <p className="text-sm leading-7">{notice}</p>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      ) : (
        <>
          {tab === "overview" && <OverviewTab data={overview} />}
          {tab === "tenants" && (
            <TenantsTab
              tenants={tenants}
              ledger={ledger}
              onTopUp={handleTopUp}
              onStatus={handleTenantStatus}
              onImpersonate={handleImpersonate}
            />
          )}
          {tab === "users" && <UsersTab users={users} onToggle={handleUserActive} />}
          {tab === "plans" && (
            <PlansTab plans={plans} flags={flags} onPlans={setPlans} onFlags={setFlags} onSave={handleSavePlans} />
          )}
          {tab === "router" && (
            <RouterTab
              config={routerCfg}
              testResult={routerTest}
              keyDrafts={keyDrafts}
              onKeyDraft={setKeyDrafts}
              onConfig={setRouterCfg}
              onSave={handleSaveRouter}
              onTest={handleTestRouter}
            />
          )}
          {tab === "agents" && (
            <AgentsTab
              agents={agents}
              modelOptions={agentModels}
              onSave={handleSaveAgent}
              onDelete={handleDeleteAgent}
            />
          )}
          {tab === "templates" && (
            <TemplatesTab
              templates={templates}
              onSave={handleSaveTemplate}
              onDelete={handleDeleteTemplate}
            />
          )}
          {tab === "announcements" && (
            <AnnouncementsTab announcements={announcements} onChange={setAnnouncements} onSave={handleSaveAnnouncements} />
          )}
        </>
      )}
    </div>
  );
}


/** Tab 1 — Overview & live hardware telemetry (`node:os` / `process`). */
function OverviewTab({ data }: { data: OverviewPayload | null }) {
  if (!data) {
    return <p className="text-sm text-muted-foreground">داده‌ای برای نمایش وجود ندارد.</p>;
  }
  const { runtime, hardware, platform: plat } = data;

  const kpis: Array<{ label: string; value: string }> = [
    { label: "کل فضاهای کاری", value: plat.totalTenants.toLocaleString("fa-IR") },
    { label: "فعال", value: plat.activeTenants.toLocaleString("fa-IR") },
    { label: "معلق", value: plat.suspendedTenants.toLocaleString("fa-IR") },
    { label: "کاربران سراسری", value: plat.totalUsers.toLocaleString("fa-IR") },
    { label: "ایجنت‌های هوشمند", value: plat.aiAgents.toLocaleString("fa-IR") },
    { label: "مجموع اعتبار پلتفرم", value: plat.totalCreditBalance.toLocaleString("fa-IR") },
    { label: "ثبت فرم‌ها", value: plat.totalSubmissions.toLocaleString("fa-IR") },
    { label: "رکوردهای داده", value: plat.totalRecords.toLocaleString("fa-IR") },
    { label: "وظایف در جریان", value: plat.pendingTasks.toLocaleString("fa-IR") },
    { label: "اهداف استراتژیک", value: plat.strategicGoals.toLocaleString("fa-IR") },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-black">
              <Server className="size-4" /> سخت‌افزار سرور
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <Row label="پردازنده" value={hardware.cpuModel} />
            <Row label="تعداد هسته" value={hardware.cpuCount.toLocaleString("fa-IR")} mono={false} />
            <Row label="میانگین بار (۱/۵/۱۵)" value={hardware.loadAvg.map((n) => n.toFixed(2)).join(" / ")} />
            <Row label="حافظه کل" value={formatBytes(hardware.totalMemoryBytes)} mono={false} />
            <Row label="حافظه آزاد" value={formatBytes(hardware.freeMemoryBytes)} mono={false} />
            <Row label="مصرف حافظه" value={`${hardware.memoryUsageRatio.toLocaleString("fa-IR")}٪`} mono={false} />
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-[#0b57d0] dark:bg-blue-500"
                style={{ inlineSize: `${Math.min(100, hardware.memoryUsageRatio)}%` }}
                aria-hidden="true"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-black">
              <HardDrive className="size-4" /> فرآیند Node.js
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <Row label="نسخه Node" value={runtime.nodeVersion} />
            <Row label="سیستم‌عامل" value={`${runtime.platform} ${runtime.release}`} mono={false} />
            <Row label="میزبان" value={runtime.hostname} />
            <Row label="شناسه فرآیند" value={String(runtime.pid)} mono={false} />
            <Row
              label="زمان فعالیت"
              value={`${Math.floor(runtime.uptimeSeconds / 3600).toLocaleString("fa-IR")} ساعت`}
              mono={false}
            />
            <Row label="محیط اجرا" value={runtime.env} />
            <Row label="حافظه فرآیند (RSS)" value={formatBytes(hardware.processRssBytes)} mono={false} />
            <Row
              label="Heap مصرف‌شده"
              value={`${formatBytes(hardware.heapUsedBytes)} / ${formatBytes(hardware.heapTotalBytes)}`}
              mono={false}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <Card
            key={kpi.label}
            className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <CardContent className="flex flex-col gap-1 p-3.5">
              <span className="text-xs text-muted-foreground">{kpi.label}</span>
              <span className="text-xl font-black tabular-nums">{kpi.value}</span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

/** `label: value` row with LTR-isolated technical values. */
function Row({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-zinc-200/70 pb-1.5 last:border-0 dark:border-zinc-800/70">
      <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
      <bdi dir="ltr" className={cn("tabular-nums", mono ? "font-mono" : "")}>
        {value}
      </bdi>
    </div>
  );
}


/** Tab 2 — Workspaces, manual credit top-up ledger, and impersonation. */
function TenantsTab({
  tenants,
  ledger,
  onTopUp,
  onStatus,
  onImpersonate,
}: {
  tenants: TenantAdminView[];
  ledger: TenantTopUpEntry[];
  onTopUp: (id: string, amount: number, note: string) => Promise<void>;
  onStatus: (id: string, status: "ACTIVE" | "SUSPENDED" | "TRIAL") => Promise<void>;
  onImpersonate: (tenant: TenantAdminView) => Promise<void>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [amount, setAmount] = useState("1000");
  const [note, setNote] = useState("شارژ دستی توسط مدیر پلتفرم");
  const [busy, setBusy] = useState<string | null>(null);

  if (tenants.length === 0) {
    return <p className="text-sm text-muted-foreground">هیچ فضای کاری‌ای ثبت نشده است.</p>;
  }

  async function submit(id: string) {
    setBusy(id);
    await onTopUp(id, Number(amount) || 0, note.trim() || "شارژ دستی");
    setBusy(null);
    setOpenId(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3">
        {tenants.map((tenant) => (
          <Card
            key={tenant.id}
            className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-bold">
                    {tenant.name}
                    {tenant.isSystem && (
                      <Badge className="ai-pill-badge px-2 py-0.5 text-[11px]">
                        <Sparkles className="size-3" /> مستأجر سیستمی
                      </Badge>
                    )}
                    <Badge className="px-2 py-0.5 text-[11px]">
                      {platformStatusLabels[tenant.status] ?? tenant.status}
                    </Badge>
                  </span>
                  <bdi dir="ltr" className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                    {tenant.slug} · {tenant.id}
                  </bdi>
                </div>

                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-zinc-800">
                    <Wallet className="size-3.5" />
                    <span className="tabular-nums">{tenant.balance.toLocaleString("fa-IR")}</span>
                  </span>
                  <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-zinc-800">
                    <Users className="size-3.5" />
                    <span className="tabular-nums">{tenant.members.toLocaleString("fa-IR")}</span>
                  </span>
                </div>
              </div>

              <span className="text-xs text-muted-foreground">
                ماژول‌های فعال:{" "}
                <bdi dir="ltr" className="font-mono">
                  {tenant.activeModules.join(", ") || "—"}
                </bdi>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOpenId(openId === tenant.id ? null : tenant.id);
                    setAmount("1000");
                  }}
                >
                  <Plus className="size-4" /> شارژ دستی اعتبار
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={tenant.isSystem}
                  onClick={() => void onStatus(tenant.id, tenant.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED")}
                >
                  {tenant.status === "SUSPENDED" ? "فعال‌سازی" : "تعلیق"}
                </Button>
                <Button size="sm" variant="outline" disabled={tenant.isSystem} onClick={() => void onImpersonate(tenant)}>
                  <LogIn className="size-4" /> ورود به این فضای کاری
                </Button>
              </div>

              {openId === tenant.id && (
                <div className="flex flex-col gap-3 rounded-lg border border-zinc-200/70 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1.5 text-sm">
                      <span className="text-zinc-700 dark:text-zinc-300">مبلغ (اعتبار)</span>
                      <Input
                        inputMode="numeric"
                        dir="ltr"
                        className="tabular-nums"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-sm">
                      <span className="text-zinc-700 dark:text-zinc-300">یادداشت صورتحساب</span>
                      <Input value={note} onChange={(e) => setNote(e.target.value)} />
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" loading={busy === tenant.id} onClick={() => void submit(tenant.id)}>
                      <Save className="size-4" /> ثبت شارژ
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setOpenId(null)}>
                      انصراف
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <Wallet className="size-4" /> دفتر شارژ دستی (Ledger)
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {ledger.length === 0 ? (
            <p className="text-sm text-muted-foreground">هیچ تراکنش شارژ دستی ثبت نشده است.</p>
          ) : (
            ledger.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="win11-nested flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-2.5 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{entry.note}</span>
                  <bdi dir="ltr" className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {entry.tenantId ?? "—"}
                  </bdi>
                </span>
                <span className="flex items-center gap-3">
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      entry.amount >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400",
                    )}
                  >
                    {entry.amount >= 0 ? "+" : "−"}
                    {Math.abs(entry.amount).toLocaleString("fa-IR")}
                  </span>
                  <bdi dir="ltr" className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {entry.at.slice(0, 19).replace("T", " ")}
                  </bdi>
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}


/** Tab 3 — Global user registry (`platform_users`). */
function UsersTab({
  users,
  onToggle,
}: {
  users: GlobalUserView[];
  onToggle: (id: string, isActive: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  if (users.length === 0) {
    return <p className="text-sm text-muted-foreground">کاربری ثبت نشده است.</p>;
  }

  async function toggle(user: GlobalUserView) {
    setBusy(user.id);
    await onToggle(user.id, !user.isActive);
    setBusy(null);
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-black">
          <Globe className="size-4" /> کاربران سراسری پلتفرم
          <span className="tabular-nums text-xs text-muted-foreground">
            ({users.length.toLocaleString("fa-IR")})
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {users.slice(0, 100).map((user) => (
          <div
            key={user.id}
            className="win11-nested flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-2.5 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{user.fullName}</span>
              <bdi dir="ltr" className="truncate font-mono text-[10px] text-muted-foreground">
                {user.email ?? user.phone ?? "—"}
              </bdi>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-xs dark:bg-zinc-800">
                <Users className="size-3" />
                <span className="tabular-nums">{user.memberships.toLocaleString("fa-IR")}</span>
              </span>
              <Badge className="px-2 py-0.5 text-[11px]">{user.isActive ? "فعال" : "غیرفعال"}</Badge>
              <Button size="sm" variant="outline" loading={busy === user.id} onClick={() => void toggle(user)}>
                {user.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
              </Button>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}


/** Tab 4 — SaaS plans & global feature flags. */
function PlansTab({
  plans,
  flags,
  onPlans,
  onFlags,
  onSave,
}: {
  plans: PlatformPlanView[];
  flags: PlatformFlagsView | null;
  onPlans: (plans: PlatformPlanView[]) => void;
  onFlags: (flags: PlatformFlagsView) => void;
  onSave: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  const flagRows: Array<{ key: keyof PlatformFlagsView; label: string }> = [
    { key: "signupEnabled", label: "ثبت‌نام عمومی فعال باشد" },
    { key: "marketplaceEnabled", label: "مارکت‌پلیس ایجنت فعال باشد" },
    { key: "maintenanceMode", label: "حالت تعمیر و نگهداری" },
    { key: "aiRouterEnabled", label: "مسیریاب مدل زبانی فعال باشد" },
  ];

  async function save() {
    setSaving(true);
    await onSave();
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <Layers className="size-4" /> پلن‌های SaaS
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {plans.map((plan, index) => (
            <div
              key={plan.key}
              className="win11-nested grid gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90 lg:grid-cols-[1fr_1fr_1fr_auto]"
            >
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">عنوان پلن</span>
                <Input
                  value={plan.title}
                  onChange={(e) => onPlans(plans.map((p, i) => (i === index ? { ...p, title: e.target.value } : p)))}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">قیمت ماهانه (تومان)</span>
                <Input
                  inputMode="numeric"
                  dir="ltr"
                  className="tabular-nums"
                  value={String(plan.priceMonthlyToman)}
                  onChange={(e) =>
                    onPlans(
                      plans.map((p, i) =>
                        i === index ? { ...p, priceMonthlyToman: Number(e.target.value) || 0 } : p,
                      ),
                    )
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">اعتبار همراه (ماهانه)</span>
                <Input
                  inputMode="numeric"
                  dir="ltr"
                  className="tabular-nums"
                  value={String(plan.creditGrant)}
                  onChange={(e) =>
                    onPlans(
                      plans.map((p, i) => (i === index ? { ...p, creditGrant: Number(e.target.value) || 0 } : p)),
                    )
                  }
                />
              </label>
              <label className="flex items-end gap-2 pb-1 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={plan.enabled}
                  onChange={(e) => onPlans(plans.map((p, i) => (i === index ? { ...p, enabled: e.target.checked } : p)))}
                />
                <span className="text-zinc-700 dark:text-zinc-300">فعال</span>
              </label>
              <bdi dir="ltr" className="font-mono text-[10px] tabular-nums text-muted-foreground lg:col-span-4">
                {plan.key} · modules: {plan.includedModules.join(",") || "—"} · byok:{" "}
                {plan.byokAllowed ? "yes" : "no"}
              </bdi>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <ShieldCheck className="size-4" /> پرچم‌های سراسری پلتفرم
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {flags &&
            flagRows.map((row) => (
              <label
                key={row.key}
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 px-3 text-sm dark:border-zinc-800/80 dark:bg-zinc-950/90"
              >
                <span className="text-zinc-700 dark:text-zinc-300">{row.label}</span>
                <input
                  type="checkbox"
                  className="size-4"
                  checked={Boolean(flags[row.key])}
                  onChange={(e) => onFlags({ ...flags, [row.key]: e.target.checked })}
                />
              </label>
            ))}
          {flags && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">اعتبار پیش‌فرض ثبت‌نام (هر کسب‌وکار)</span>
              <Input
                inputMode="numeric"
                dir="ltr"
                className="tabular-nums"
                value={String(flags.defaultCreditGrant)}
                onChange={(e) => onFlags({ ...flags, defaultCreditGrant: Number(e.target.value) || 0 })}
              />
            </label>
          )}
          <div className="flex items-center gap-2">
            <Button loading={saving} onClick={() => void save()}>
              <Save className="size-4" /> ذخیره پلن‌ها و پرچم‌ها
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


/** Tab 5 — LLM Router: multi-provider registry, fallbacks, and live probe. */
function RouterTab({
  config,
  testResult,
  keyDrafts,
  onKeyDraft,
  onConfig,
  onSave,
  onTest,
}: {
  config: LlmRouterView | null;
  testResult: LlmRouterTestResult | null;
  keyDrafts: Record<string, string>;
  onKeyDraft: (drafts: Record<string, string>) => void;
  onConfig: (config: LlmRouterView) => void;
  onSave: () => Promise<void>;
  onTest: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  if (!config) {
    return <p className="text-sm text-muted-foreground">مسیریاب پیکربندی نشده است.</p>;
  }
  const cfg = config;

  function updateProvider(index: number, patch: Partial<LlmRouterView["providers"][number]>) {
    onConfig({
      ...cfg,
      providers: cfg.providers.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    });
  }

  function addProvider() {
    const n = cfg.providers.length + 1;
    onConfig({
      ...cfg,
      providers: [
        ...cfg.providers,
        {
          id: `provider_${n}`,
          label: `ارائه‌دهنده ${n}`,
          baseURL: "https://api.deepseek.com/v1",
          models: ["deepseek-chat"],
          creditMultiplier: 1,
          minCreditRequired: 0,
          enabled: true,
          priority: n,
          hasApiKey: false,
          apiKeyPreview: null,
        },
      ],
    });
  }

  function removeProvider(index: number) {
    const removed = cfg.providers[index];
    onConfig({
      ...cfg,
      providers: cfg.providers.filter((_, i) => i !== index),
      fallbackProviderId: cfg.fallbackProviderId === removed.id ? null : cfg.fallbackProviderId,
    });
  }

  async function save() {
    setSaving(true);
    await onSave();
    setSaving(false);
  }

  async function test() {
    setTesting(true);
    await onTest();
    setTesting(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base font-black">
            <Cpu className="size-4" /> ارائه‌دهندگان مدل زبانی
            <Badge className="ai-pill-badge px-2 py-0.5 text-[11px]">
              مستأجر سیستمی{" "}
              <bdi dir="ltr" className="font-mono">
                {cfg.systemTenantSlug}
              </bdi>
            </Badge>
            {cfg.platformFallbackAvailable && (
              <Badge className="px-2 py-0.5 text-[11px]">
                <KeyRound className="size-3" /> کلید سراسری محیطی در دسترس
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {cfg.providers.length === 0 && (
            <p className="text-sm text-muted-foreground">هیچ ارائه‌دهنده‌ای ثبت نشده است.</p>
          )}
          {cfg.providers.map((provider, index) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              isFallback={cfg.fallbackProviderId === provider.id}
              draftKey={keyDrafts[provider.id] ?? ""}
              onDraft={(value) => onKeyDraft({ ...keyDrafts, [provider.id]: value })}
              onPatch={(patch) => updateProvider(index, patch)}
              onFallback={() => onConfig({ ...cfg, fallbackProviderId: provider.id })}
              onRemove={() => removeProvider(index)}
            />
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={addProvider}>
              <Plus className="size-4" /> افزودن ارائه‌دهنده
            </Button>
            <Button loading={saving} onClick={() => void save()}>
              <Save className="size-4" /> ذخیره مسیریاب
            </Button>
            <Button
              variant="outline"
              loading={testing}
              onClick={() => void test()}
              disabled={cfg.providers.length === 0}
            >
              <Bell className="size-4" /> آزمون اتصال
            </Button>
          </div>

          {testResult && (
            <div
              className={cn(
                "rounded-lg border-s-4 p-3 text-sm leading-7",
                testResult.ok
                  ? "border-s-emerald-600 bg-emerald-500/15 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100"
                  : "border-s-rose-600 bg-rose-500/15 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100",
              )}
              aria-live="polite"
            >
              {testResult.ok ? (
                <span>
                  اتصال موفق بود؛ مدل{" "}
                  <bdi dir="ltr" className="font-mono">
                    {testResult.model}
                  </bdi>{" "}
                  در <span className="tabular-nums">{testResult.latencyMs ?? 0}</span> میلی‌ثانیه پاسخ داد.
                </span>
              ) : (
                <span>
                  {testResult.message ?? "آزمون اتصال ناموفق بود."}{" "}
                  {testResult.reason && (
                    <bdi dir="ltr" className="font-mono text-xs">
                      ({testResult.reason})
                    </bdi>
                  )}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}


/** One provider editor row (keeps `RouterTab`'s render tree flat). */
function ProviderRow({
  provider,
  isFallback,
  draftKey,
  onDraft,
  onPatch,
  onFallback,
  onRemove,
}: {
  provider: LlmRouterView["providers"][number];
  isFallback: boolean;
  draftKey: string;
  onDraft: (value: string) => void;
  onPatch: (patch: Partial<LlmRouterView["providers"][number]>) => void;
  onFallback: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="win11-nested flex flex-col gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <div className="grid gap-3 lg:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-zinc-700 dark:text-zinc-300">عنوان</span>
          <Input value={provider.label} onChange={(e) => onPatch({ label: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm lg:col-span-2">
          <span className="text-zinc-700 dark:text-zinc-300">نشانی سرویس (baseURL)</span>
          <Input
            dir="ltr"
            className="font-mono"
            value={provider.baseURL}
            onChange={(e) => onPatch({ baseURL: e.target.value })}
          />
        </label>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm lg:col-span-2">
          <span className="text-zinc-700 dark:text-zinc-300">مدل‌ها (با کاما جدا کنید)</span>
          <Input
            dir="ltr"
            className="font-mono"
            value={provider.models.join(", ")}
            onChange={(e) => onPatch({ models: e.target.value.split(",").map((m) => m.trim()).filter(Boolean) })}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-zinc-700 dark:text-zinc-300">ضریب اعتبار (۱x تا ۵x)</span>
          <Input
            inputMode="decimal"
            dir="ltr"
            className="tabular-nums"
            value={String(provider.creditMultiplier)}
            onChange={(e) => onPatch({ creditMultiplier: Number(e.target.value) || 1 })}
          />
        </label>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-zinc-700 dark:text-zinc-300">حداقل اعتبار موردنیاز</span>
          <Input
            inputMode="numeric"
            dir="ltr"
            className="tabular-nums"
            value={String(provider.minCreditRequired)}
            onChange={(e) => onPatch({ minCreditRequired: Number(e.target.value) || 0 })}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-zinc-700 dark:text-zinc-300">اولویت (کمتر = بالاتر)</span>
          <Input
            inputMode="numeric"
            dir="ltr"
            className="tabular-nums"
            value={String(provider.priority)}
            onChange={(e) => onPatch({ priority: Number(e.target.value) || 1 })}
          />
        </label>
        <label className="flex items-end gap-2 pb-1 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={provider.enabled}
            onChange={(e) => onPatch({ enabled: e.target.checked })}
          />
          <span className="text-zinc-700 dark:text-zinc-300">فعال</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          dir="ltr"
          type="password"
          className="min-w-0 flex-1 font-mono"
          autoComplete="off"
          placeholder={provider.hasApiKey ? "کلید ثبت‌شده — برای تغییر مقدار جدید وارد کنید" : "sk-…"}
          value={draftKey}
          onChange={(e) => onDraft(e.target.value)}
        />
        {provider.hasApiKey && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            کلید فعلی:
            <bdi dir="ltr" className="font-mono tabular-nums">
              {provider.apiKeyPreview}
            </bdi>
          </span>
        )}
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="radio"
            name="fallback-provider"
            className="size-3.5"
            checked={isFallback}
            onChange={onFallback}
          />
          ارائه‌دهنده جایگزین (Fallback)
        </label>
        <Button size="sm" variant="outline" onClick={onRemove}>
          حذف
        </Button>
      </div>
    </div>
  );
}


/** Tab 6 — Global announcement banner control. */
function AnnouncementsTab({
  announcements,
  onChange,
  onSave,
}: {
  announcements: AnnouncementView[];
  onChange: (list: AnnouncementView[]) => void;
  onSave: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  function add() {
    onChange([
      {
        id: `ann_${Date.now()}`,
        title: "",
        body: "",
        severity: "INFO",
        active: true,
        createdAt: new Date().toISOString(),
      },
      ...announcements,
    ]);
  }

  async function save() {
    setSaving(true);
    await onSave();
    setSaving(false);
  }

  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-black">
          <Megaphone className="size-4" /> اطلاعیه‌های سراسری پلتفرم
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {announcements.length === 0 && (
          <p className="text-sm text-muted-foreground">هیچ اطلاعیه‌ای ثبت نشده است.</p>
        )}
        {announcements.map((entry, index) => (
          <div
            key={entry.id}
            className="win11-nested flex flex-col gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90"
          >
            <div className="grid gap-3 lg:grid-cols-[2fr_1fr_auto]">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">عنوان</span>
                <Input
                  value={entry.title}
                  onChange={(e) =>
                    onChange(announcements.map((a, i) => (i === index ? { ...a, title: e.target.value } : a)))
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">شدت</span>
                <select
                  value={entry.severity}
                  onChange={(e) =>
                    onChange(
                      announcements.map((a, i) =>
                        i === index ? { ...a, severity: e.target.value as AnnouncementView["severity"] } : a,
                      ),
                    )
                  }
                  className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
                >
                  <option value="INFO">{announcementSeverityLabels.INFO}</option>
                  <option value="WARNING">{announcementSeverityLabels.WARNING}</option>
                  <option value="CRITICAL">{announcementSeverityLabels.CRITICAL}</option>
                </select>
              </label>
              <label className="flex items-end gap-2 pb-1 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={entry.active}
                  onChange={(e) =>
                    onChange(announcements.map((a, i) => (i === index ? { ...a, active: e.target.checked } : a)))
                  }
                />
                <span className="text-zinc-700 dark:text-zinc-300">فعال</span>
              </label>
            </div>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">متن اطلاعیه</span>
              <textarea
                rows={2}
                value={entry.body}
                onChange={(e) =>
                  onChange(announcements.map((a, i) => (i === index ? { ...a, body: e.target.value } : a)))
                }
                className="rounded-lg border border-input bg-transparent px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </label>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => onChange(announcements.filter((_, i) => i !== index))}
              >
                حذف اطلاعیه
              </Button>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={add}>
            <Plus className="size-4" /> اطلاعیه جدید
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            <Save className="size-4" /> ذخیره اطلاعیه‌ها
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Tab 7 — Global AI Agent Studio (Agent Personas).
 *
 * SuperAdmin-only directory of platform-level AI personas (identity + core
 * `systemPrompt` + `defaultModel` sourced live from the LLM Router). All state is
 * the `sys_noroset.branding_tokens.globalAgents` JSONB array — zero new tables.
 * Implements the 6-state matrix: loading / empty / error (host-managed) /
 * disabled (status badge) / populated. The `ai-review` state is N/A here as the
 * studio authors personas rather than reviewing AI output.
 */
function AgentsTab({
  agents,
  modelOptions,
  onSave,
  onDelete,
}: {
  agents: GlobalAgentView[];
  modelOptions: string[];
  onSave: (input: GlobalAgentInput, existingId: string | null) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<GlobalAgentView | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <Bot className="size-4" /> استودیوی ایجنت‌های سراسری پلتفرم
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm leading-7 text-muted-foreground">
            پرسوناهای سراسری ایجنت‌ها (هویت، دستور سیستمی و مدل پیش‌فرض) را تعریف کنید. مدل پیش‌فرض مستقیماً از
            ارائه‌دهنده‌های فعال «مسیریاب مدل زبانی» خوانده می‌شود تا یکپارچگی پلتفرم تضمین شود.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              onClick={() => setCreating(true)}
            >
              <Sparkles className="size-4" /> ایجاد ایجنت سراسری
            </Button>
            <Badge variant="secondary" className="tabular-nums">
              {agents.length.toLocaleString("fa-IR")} ایجنت
            </Badge>
          </div>

          {agents.length === 0 ? (
            <div className="win11-nested flex flex-col items-start gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
              <p className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-zinc-200">
                <Bot className="size-4" /> هنوز هیچ ایجنت سراسری‌ای ساخته نشده است.
              </p>
              <p className="text-xs leading-6 text-muted-foreground">
                برای شروع، یک ایجنت بسازید و دستور سیستمی و مدل پیش‌فرض آن را تعیین کنید.
              </p>
              <Button
                size="sm"
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                onClick={() => setCreating(true)}
              >
                <Plus className="size-4" /> ایجاد دستی ایجنت
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {agents.map((entry) => (
                <AgentCard
                  key={entry.id}
                  agent={entry}
                  onEdit={() => setEditing(entry)}
                  onDelete={() => void onDelete(entry.id)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {(creating || editing) && (
        <AgentEditorDialog
          agent={editing}
          modelOptions={modelOptions}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={onSave}
        />
      )}
    </div>
  );
}

/** A single persona tile — bounded entity, hence a Layer 2 `win11-card`. */
function AgentCard({
  agent,
  onEdit,
  onDelete,
}: {
  agent: GlobalAgentView;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [src, setSrc] = useState(agent.avatarUrl || GLOBAL_AGENT_FALLBACK_AVATAR);
  const isActive = agent.status === "ACTIVE";

  return (
    <div className="win11-card flex flex-col gap-3 rounded-lg border border-zinc-200/80 bg-white p-4 text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="flex items-start gap-3">
        {/* Fixed 56×56 frame keeps geometry identical for any source → CLS = 0. */}
        <span className="relative size-14 shrink-0 overflow-hidden rounded-full border border-zinc-200/80 bg-slate-100 dark:border-zinc-800 dark:bg-zinc-950">
          <Image
            src={src}
            alt={`تصویر ایجنت ${agent.name}`}
            fill
            sizes="56px"
            className="object-cover"
            onError={() => setSrc(GLOBAL_AGENT_FALLBACK_AVATAR)}
          />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-start">
          <span className="truncate text-sm font-black">{agent.name}</span>
          <span className="truncate text-xs text-muted-foreground">{agent.roleTitle}</span>
          <Badge
            variant={isActive ? "default" : "secondary"}
            className={cn(
              "w-fit px-1.5 py-0.5 text-[11px]",
              isActive
                ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950"
                : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
            )}
          >
            {globalAgentStatusLabels[agent.status]}
          </Badge>
        </div>
      </div>

      {agent.defaultModel && (
        <div className="win11-nested flex items-center gap-2 rounded-md border border-zinc-200/60 bg-slate-50 px-2.5 py-1.5 text-[11px] text-zinc-600 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-300">
          <span className="shrink-0">مدل پیش‌فرض</span>
          <bdi dir="ltr" className="truncate font-mono">
            {agent.defaultModel}
          </bdi>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-3.5" /> ویرایش
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" /> حذف
        </Button>
        <bdi dir="ltr" className="ms-auto truncate font-mono text-[10px] tabular-nums text-muted-foreground">
          {agent.id.slice(0, 8)}
        </bdi>
      </div>
    </div>
  );
}

/** Create / edit dialog for one persona (`win11-nested` body, RTL-safe). */
function AgentEditorDialog({
  agent,
  modelOptions,
  onClose,
  onSave,
}: {
  agent: GlobalAgentView | null;
  modelOptions: string[];
  onClose: () => void;
  onSave: (input: GlobalAgentInput, existingId: string | null) => Promise<boolean>;
}) {
  const [name, setName] = useState(agent?.name ?? "");
  const [roleTitle, setRoleTitle] = useState(agent?.roleTitle ?? "");
  const [systemPrompt, setSystemPrompt] = useState(agent?.systemPrompt ?? "");
  const [avatarUrl, setAvatarUrl] = useState(agent?.avatarUrl ?? "/assets/agents/falcon.svg");
  const [status, setStatus] = useState<GlobalAgentView["status"]>(agent?.status ?? "ACTIVE");
  const [defaultModel, setDefaultModel] = useState(agent?.defaultModel ?? modelOptions[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const canSubmit = Boolean(
    name.trim() && roleTitle.trim() && systemPrompt.trim() && defaultModel.trim(),
  );

  async function submit() {
    if (!canSubmit) {
      setLocalError("نام، عنوان نقش، دستور سیستمی و مدل پیش‌فرض الزامی است.");
      return;
    }
    setBusy(true);
    setLocalError(null);
    const ok = await onSave(
      {
        name: name.trim(),
        roleTitle: roleTitle.trim(),
        systemPrompt: systemPrompt.trim(),
        defaultModel,
        avatarUrl: avatarUrl.trim(),
        status,
      },
      agent?.id ?? null,
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-start">
            {agent ? "ویرایش ایجنت سراسری" : "ایجاد ایجنت سراسری"}
          </DialogTitle>
          <DialogDescription className="text-start leading-7">
            هویت، دستور سیستمی، مدل پیش‌فرض (از مسیریاب مدل) و تصویر ایجنت را تنظیم کنید.
          </DialogDescription>
        </DialogHeader>
        {localError && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{localError}</p>
          </div>
        )}

        <div className="win11-nested flex flex-col gap-4 rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">نام ایجنت</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: تحلیلگر مالی" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">عنوان نقش</span>
              <Input
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="مثال: کارشناس ارزیابی اعتباری"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">دستور سیستمی (System Prompt)</span>
            <Textarea
              rows={6}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="شخصیت، دامنه دانش، لحن و قواعد پاسخ‌دهی ایجنت را اینجا بنویسید."
              className="font-mono text-xs leading-6"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">مدل پیش‌فرض</span>
              {modelOptions.length === 0 ? (
                <span className="rounded-lg border border-s-4 border-amber-500/40 border-s-amber-500 bg-amber-500/15 px-3 py-2 text-xs leading-6 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
                  هیچ مدل فعالی در مسیریاب مدل زبانی پیکربندی نشده است. ابتدا در تب «مسیریاب مدل زبانی» یک
                  ارائه‌دهنده فعال کنید.
                </span>
              ) : (
                <select
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  className="h-10 rounded-lg border border-input bg-white px-3 text-sm dark:bg-zinc-900"
                >
                  {modelOptions.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              )}
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">نشانی تصویر ایجنت</span>
              <Input
                dir="ltr"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="/assets/agents/falcon.svg"
                className="font-mono text-xs"
              />
              <span className="text-[11px] leading-5 text-muted-foreground">
                مسیر محلی مانند <bdi dir="ltr" className="font-mono">/assets/agents/…</bdi> یا یک URL کامل.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200/60 bg-white px-3 py-2 dark:border-zinc-800/80 dark:bg-zinc-900">
            <span className="text-sm text-zinc-700 dark:text-zinc-300">وضعیت ایجنت: فعال</span>
            <Switch
              checked={status === "ACTIVE"}
              onCheckedChange={(checked) => setStatus(checked ? "ACTIVE" : "PAUSED")}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" type="button" onClick={onClose}>
            انصراف
          </Button>
          <Button
            type="button"
            loading={busy}
            disabled={!canSubmit}
            className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
            onClick={() => void submit()}
          >
            <Save className="size-4" /> {agent ? "ذخیره تغییرات" : "ساخت ایجنت"}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}

/**
 * Tab 8 — Marketplace & 1-Click Templates (Vertical Slice 13).
 *
 * SuperAdmins author the global template library here. Each template carries a
 * JSON `payload` (dataTables → forms → flows with symbolic `tpl_*` ids) that the
 * workspace Deployment Engine resolves into real rows. ACTIVE templates appear in
 * the tenant workspace catalog; DRAFT templates stay hidden.
 */
function TemplatesTab({
  templates,
  onSave,
  onDelete,
}: {
  templates: MarketplaceTemplateView[];
  onSave: (input: MarketplaceTemplateInput, existingId: string | null) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<MarketplaceTemplateView | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-black">
            <Layers className="size-4" /> کتابخانه الگوهای مارکت‌پلیس
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm leading-7 text-muted-foreground">
            الگوهای آماده سازمانی (جداول، فرم‌ها و گردش‌کارهای متصل) را تعریف کنید. نصب هر الگو در فضای کاری با یک
            تراکنش ACID و نگاشت شناسه‌های نمادین («tpl_table_1») به UUID واقعی انجام می‌شود. فقط الگوهای «فعال» در
            کاتالوگ فضای کاری نمایش داده می‌شوند.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              onClick={() => setCreating(true)}
            >
              <Plus className="size-4" /> ایجاد الگو
            </Button>
            <Badge variant="secondary" className="tabular-nums">
              {templates.length.toLocaleString("fa-IR")} الگو
            </Badge>
          </div>

          {templates.length === 0 ? (
            <div className="win11-nested flex flex-col items-start gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
              <p className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-zinc-200">
                <Layers className="size-4" /> هنوز هیچ الگویی ساخته نشده است.
              </p>
              <p className="text-xs leading-6 text-muted-foreground">
                برای شروع، یک الگو بسازید و بار داده (JSON) شامل جداول، فرم‌ها و گردش‌کارها را جای‌گذاری کنید.
              </p>
              <Button
                size="sm"
                className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
                onClick={() => setCreating(true)}
              >
                <Plus className="size-4" /> ایجاد الگو
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {templates.map((entry) => (
                <TemplateCard
                  key={entry.id}
                  template={entry}
                  onEdit={() => setEditing(entry)}
                  onDelete={() => void onDelete(entry.id)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {(creating || editing) && (
        <TemplateEditorDialog
          template={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={onSave}
        />
      )}
    </div>
  );
}

/** A single marketplace template tile — bounded entity, hence a Layer 2 card. */
function TemplateCard({
  template,
  onEdit,
  onDelete,
}: {
  template: MarketplaceTemplateView;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const isActive = template.status === "ACTIVE";
  return (
    <div className="win11-nested flex flex-col gap-3 rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="text-lg" aria-hidden="true">{template.icon}</span>
          <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{template.title}</span>
        </span>
        <Badge variant={isActive ? "default" : "secondary"} className="px-1.5 py-0.5 text-[11px]">
          {marketplaceTemplateStatusLabels[template.status]}
        </Badge>
      </div>
      <p className="line-clamp-3 text-xs leading-6 text-muted-foreground">{template.description || "—"}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="px-1.5 py-0.5 text-[11px]">{template.category}</Badge>
        <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
          {template.payload.dataTables.length} جدول
        </Badge>
        <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
          {template.payload.forms.length} فرم
        </Badge>
        <Badge variant="secondary" className="px-1.5 py-0.5 text-[11px] tabular-nums">
          {template.payload.flows.length} گردش‌کار
        </Badge>
      </div>
      <bdi dir="ltr" className="truncate font-mono text-[10px] tabular-nums text-muted-foreground">
        {template.id}
      </bdi>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-3.5" /> ویرایش
        </Button>
        <Button size="sm" variant="outline" onClick={onDelete}>
          <Trash2 className="size-3.5" /> حذف
        </Button>
      </div>
    </div>
  );
}

/**
 * Create/edit dialog for a marketplace template. The JSON `payload` is pasted in
 * a `<Textarea />` and validated client-side before it is sent, so malformed
 * `tpl_*` references surface inline immediately.
 */
function TemplateEditorDialog({
  template,
  onClose,
  onSave,
}: {
  template: MarketplaceTemplateView | null;
  onClose: () => void;
  onSave: (input: MarketplaceTemplateInput, existingId: string | null) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(template?.title ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [category, setCategory] = useState(template?.category ?? "HR");
  const [icon, setIcon] = useState(template?.icon ?? "✨");
  const [status, setStatus] = useState<MarketplaceTemplateStatus>(template?.status ?? "DRAFT");
  const [payloadText, setPayloadText] = useState(() =>
    template
      ? JSON.stringify(template.payload, null, 2)
      : JSON.stringify({ dataTables: [], forms: [], flows: [] }, null, 2),
  );
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const canSubmit = Boolean(title.trim() && category.trim());

  async function submit() {
    setLocalError(null);
    if (!canSubmit) {
      setLocalError("عنوان و دسته‌بندی الگو الزامی است.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadText);
    } catch {
      setLocalError("بار داده (JSON) معتبر نیست؛ لطفاً ساختار را اصلاح کنید.");
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setLocalError("بار داده باید یک شیء JSON با کلیدهای dataTables، forms و flows باشد.");
      return;
    }
    const obj = parsed as Record<string, unknown>;
    const payload: MarketplaceTemplateInput["payload"] = {
      dataTables: Array.isArray(obj.dataTables)
        ? (obj.dataTables as MarketplaceTemplateInput["payload"]["dataTables"])
        : [],
      forms: Array.isArray(obj.forms) ? (obj.forms as MarketplaceTemplateInput["payload"]["forms"]) : [],
      flows: Array.isArray(obj.flows) ? (obj.flows as MarketplaceTemplateInput["payload"]["flows"]) : [],
    };

    setBusy(true);
    const ok = await onSave(
      {
        title: title.trim(),
        description: description.trim(),
        category: category.trim(),
        icon: icon.trim() || "✨",
        status,
        payload,
      },
      template?.id ?? null,
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-start">
            {template ? "ویرایش الگوی مارکت‌پلیس" : "ایجاد الگوی مارکت‌پلیس"}
          </DialogTitle>
          <DialogDescription className="text-start leading-7">
            عنوان، دسته‌بندی و بار داده (JSON) شامل جداول، فرم‌ها و گردش‌کارها را تعریف کنید. شناسه‌های نمادین مانند
            «tpl_table_1» هنگام نصب به UUID واقعی نگاشت می‌شوند.
          </DialogDescription>
        </DialogHeader>
        {localError && (
          <div
            className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-3 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
            aria-live="assertive"
          >
            <p className="text-sm leading-7">{localError}</p>
          </div>
        )}

        <div className="win11-nested flex flex-col gap-4 rounded-lg border border-zinc-200/60 bg-slate-50 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/90">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">عنوان الگو</span>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: مدیریت مرخصی پرسنل" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">دسته‌بندی</span>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="مثال: HR یا Finance" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">نماد (ایموجی)</span>
              <Input value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="✨" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-zinc-700 dark:text-zinc-300">وضعیت</span>
              <select
                className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                value={status}
                onChange={(e) => setStatus(e.target.value as MarketplaceTemplateStatus)}
              >
                <option value="ACTIVE">{marketplaceTemplateStatusLabels.ACTIVE}</option>
                <option value="DRAFT">{marketplaceTemplateStatusLabels.DRAFT}</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">توضیحات</span>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="این الگو چه چیزی را نصب می‌کند؟"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">بار داده (JSON)</span>
            <Textarea
              dir="ltr"
              className="min-h-48 font-mono text-xs"
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              spellCheck={false}
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>انصراف</Button>
          <Button
            disabled={!canSubmit || busy}
            loading={busy}
            className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
            onClick={() => void submit()}
          >
            <Save className="size-4" /> {template ? "ذخیره تغییرات" : "ساخت الگو"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

