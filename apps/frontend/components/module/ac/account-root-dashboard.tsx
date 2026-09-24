import {
  Bell,
  ChevronLeft,
  CreditCard,
  FileClock,
  Fingerprint,
  Grid3X3,
  LayoutDashboard,
  LockKeyhole,
  MessagesSquare,
  PieChart,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  UserRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type PlatformModule = {
  id: string;
  title: string;
  icon: LucideIcon;
};

type AccountCard = {
  id: string;
  title: string;
  description: string;
  status: string;
  action: string;
  icon: LucideIcon;
  value?: string;
};

type LoginHistoryItem = {
  id: string;
  device: string;
  ip: string;
  at: string;
};

const glassFocusClass =
  "hover:-translate-y-1 hover:border-[color-mix(in_srgb,var(--tenant-accent)_45%,transparent)] hover:shadow-xl hover:[box-shadow:var(--shadow-elevation-md),inset_0_0_0_1px_color-mix(in_srgb,var(--tenant-accent)_18%,transparent)]";

const platformModules: PlatformModule[] = [
  { id: "workspace", title: "فضای کاری", icon: LayoutDashboard },
  { id: "operations", title: "عملیات", icon: Grid3X3 },
  { id: "insights", title: "بینش‌ها", icon: PieChart },
  { id: "documents", title: "مستندات", icon: FileClock },
  { id: "services", title: "خدمات", icon: Sparkles },
];

const accountCards: AccountCard[] = [
  {
    id: "profile",
    title: "پروفایل کاربری",
    description: "اطلاعات هویتی، تصویر حساب و ترجیحات نمایش حساب را مدیریت کنید.",
    status: "کامل",
    action: "ویرایش پروفایل",
    icon: UserRound,
  },
  {
    id: "security",
    title: "امنیت و نشست‌ها",
    description: "نشست‌های فعال، کلیدهای دسترسی و تنظیمات ورود دومرحله‌ای را بررسی کنید.",
    status: "نیازمند بازبینی",
    action: "مدیریت امنیت",
    icon: LockKeyhole,
  },
  {
    id: "subscription",
    title: "طرح و اشتراک",
    description: "سطح سرویس، ظرفیت‌های فعال و وضعیت تمدید قرارداد را مشاهده کنید.",
    status: "فعال",
    action: "مشاهده طرح",
    icon: WalletCards,
  },
  {
    id: "billing",
    title: "مالی و پرداخت‌ها",
    description: "صورت‌حساب‌ها، روش‌های پرداخت و مانده قابل پرداخت را کنترل کنید.",
    status: "تسویه‌شده",
    action: "جزئیات مالی",
    icon: CreditCard,
    value: "۴۲,۸۰۰,۰۰۰ ریال",
  },
  {
    id: "support",
    title: "پیام‌ها و پشتیبانی",
    description: "پیام‌های سازمانی، تیکت‌ها و گفت‌وگوهای پشتیبانی حساب را دنبال کنید.",
    status: "۳ پیام تازه",
    action: "باز کردن مرکز پیام",
    icon: MessagesSquare,
  },
];

const loginHistory: LoginHistoryItem[] = [
  { id: "login-1", device: "مرورگر اصلی", ip: "192.168.24.18", at: "۱۴۰۵/۰۶/۳۰ ۰۹:۴۲" },
  { id: "login-2", device: "دستگاه همراه", ip: "172.16.8.41", at: "۱۴۰۵/۰۶/۲۹ ۱۸:۱۰" },
  { id: "login-3", device: "ایستگاه اداری", ip: "10.0.2.144", at: "۱۴۰۵/۰۶/۲۸ ۱۳:۲۷" },
];

function AccentIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}

function ModuleButton({ module }: { module: PlatformModule }) {
  const Icon = module.icon;

  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        "glass-island h-auto min-h-28 w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-island-comfortable)] bg-[var(--glass-bg)] p-4 text-center text-foreground shadow-sm backdrop-blur-md [--island-radius:var(--radius-island-comfortable)]",
        "border border-[var(--glass-border)] transition-all duration-300 ease-out hover:bg-[var(--glass-bg-strong)] hover:text-foreground",
        glassFocusClass,
      )}
    >
      <span className="grid size-12 place-items-center bg-transparent text-[var(--tenant-accent)]">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <span className="min-w-0 max-w-full truncate text-sm font-bold">{module.title}</span>
    </Button>
  );
}

function AccountSectionCard({ item }: { item: AccountCard }) {
  return (
    <Card density="comfortable" className={cn("bg-[var(--glass-bg)] backdrop-blur-md", glassFocusClass)}>
      <CardHeader className="gap-3">
        <CardAction>
          <Badge className="border-[color-mix(in_srgb,var(--tenant-accent)_24%,var(--paper))] bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
            {item.status}
          </Badge>
        </CardAction>
        <AccentIcon icon={item.icon} />
        <CardTitle className="text-lg font-black text-foreground">{item.title}</CardTitle>
        <CardDescription className="line-clamp-none leading-7">{item.description}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto flex items-end justify-between gap-4">
        {item.value ? (
          <span className="font-mono text-sm font-bold text-foreground">{item.value}</span>
        ) : (
          <span className="size-2 rounded-full bg-[var(--tenant-accent)] shadow-[0_0_0_5px_color-mix(in_srgb,var(--tenant-accent)_13%,transparent)]" />
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-[var(--tenant-accent)] shadow-none hover:bg-[var(--tenant-accent-soft)] hover:text-[var(--tenant-accent)]"
        >
          {item.action}
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  );
}

function SecurityProgress() {
  const score = 82;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <Card density="comfortable" className={cn("bg-[var(--glass-bg)] backdrop-blur-md", glassFocusClass)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg font-black">
          <ShieldCheck className="size-5 text-[var(--tenant-accent)]" aria-hidden="true" />
          وضعیت امنیتی
        </CardTitle>
        <CardDescription>ارزیابی کلی حساب، نشست‌ها و تنظیمات ورود امن</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-6">
        <div className="relative grid size-32 place-items-center">
          <svg className="size-32 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="var(--tenant-accent-soft)"
              strokeWidth="10"
            />
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="var(--tenant-accent)"
              strokeLinecap="round"
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
            />
          </svg>
          <span className="absolute font-mono text-2xl font-black text-foreground">{score}%</span>
        </div>
        <div className="min-w-0 space-y-3">
          <Badge className="bg-[var(--tenant-accent)] text-primary-foreground">پایدار</Badge>
          <p className="text-sm leading-7 text-muted-foreground">
            کلیدهای دسترسی معتبر هستند و فقط یک نشست نیازمند بازبینی دوره‌ای است.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function LoginHistory() {
  return (
    <Card density="comfortable" className={cn("bg-[var(--glass-bg)] backdrop-blur-md", glassFocusClass)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg font-black">
          <Fingerprint className="size-5 text-[var(--tenant-accent)]" aria-hidden="true" />
          تاریخچه ورود
        </CardTitle>
        <CardDescription>سه ورود آخر حساب کاربری</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loginHistory.map((item) => (
          <div
            key={item.id}
            className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 shadow-sm transition-all duration-300 ease-out hover:border-[color-mix(in_srgb,var(--tenant-accent)_35%,var(--paper))] hover:bg-[var(--glass-bg)]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-bold text-foreground">{item.device}</span>
              <ReceiptText className="size-4 shrink-0 text-[var(--tenant-accent)]" aria-hidden="true" />
            </div>
            <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
              <span className="font-mono">{item.ip}</span>
              <span className="font-mono">{item.at}</span>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function AccountRootDashboard() {
  return (
    <section className="min-h-screen px-4 pb-10 pt-20 sm:px-6 lg:py-8 lg:pe-8 lg:ps-28">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <Card
          density="comfortable"
          className="border-transparent shadow-none backdrop-blur-none hover:translate-y-0 hover:border-transparent hover:shadow-none"
          style={{ background: "transparent", backdropFilter: "none", boxShadow: "none" }}
        >
          <CardContent className="flex flex-col gap-5 py-2 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2 text-right">
              <Badge className="bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
                حساب کاربری
              </Badge>
              <h1 className="text-2xl font-black leading-10 text-foreground sm:text-3xl">
                خوش آمدید، کاربر تستی
              </h1>
              <p className="text-sm leading-7 text-muted-foreground">
                آخرین ورود ثبت‌شده:
                <span className="me-2 font-mono text-foreground">۱۴۰۵/۰۶/۳۰ ۰۹:۴۲</span>
              </p>
            </div>
            <Button
              type="button"
              className="bg-[var(--tenant-accent)] text-primary-foreground shadow-[0_14px_34px_color-mix(in_srgb,var(--tenant-accent)_25%,transparent)] hover:bg-[var(--tenant-accent)] hover:shadow-xl focus-visible:ring-[var(--tenant-accent)]"
            >
              <Bell className="size-4" aria-hidden="true" />
              اعلان‌های سیستم
            </Button>
          </CardContent>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {platformModules.map((module) => (
            <ModuleButton key={module.id} module={module} />
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          <div className="grid gap-4 md:grid-cols-2">
            {accountCards.map((item) => (
              <AccountSectionCard key={item.id} item={item} />
            ))}
          </div>

          <aside className="grid content-start gap-4">
            <SecurityProgress />
            <LoginHistory />
          </aside>
        </div>
      </div>
    </section>
  );
}
