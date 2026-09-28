import Image from "next/image";
import { ArrowLeft, Database, FileText, GitBranch, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const modules = [
  {
    title: "نوروفرم",
    description: "ساخت فرم‌های سازمانی با تجربه‌ای آرام، روشن و سازگار با فرایندها.",
    icon: FileText,
  },
  {
    title: "نوروفلو",
    description: "طراحی و اجرای گردش‌کارها روی یک بوم بصری دقیق و قابل کنترل.",
    icon: GitBranch,
  },
  {
    title: "نورودیتا",
    description: "مشاهده و مدیریت داده‌های عملیاتی در نمایی متراکم و قابل اسکن.",
    icon: Database,
  },
];

export default function Home() {
  return (
    <div>
      <section className="relative isolate overflow-hidden border-b border-zinc-200 dark:border-white/10">
        <Image
          src="/noroset-hero.png"
          alt="تیم عملیات در حال بررسی یک گردش‌کار سازمانی"
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover object-center"
        />
        <div className="absolute inset-0 -z-10 bg-[color-mix(in_srgb,var(--paper)_40%,transparent)]" />

        <div className="mx-auto flex min-h-[78svh] w-full max-w-7xl items-center px-5 py-16 sm:px-8 lg:px-10">
          <div className="max-w-xl">
            <Badge variant="secondary" className="mb-5 border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
              زیرساخت فرایندهای سازمانی
            </Badge>
            <h1 className="text-5xl leading-tight font-black sm:text-6xl lg:text-7xl">نوروست</h1>
            <p className="mt-5 max-w-lg text-base leading-8 text-muted-foreground sm:text-lg">
              فرایند، فرم و داده‌های سازمان را در یک فضای کاری یکپارچه طراحی، اجرا و پایش کنید.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg">
                شروع همکاری
                <ArrowLeft data-icon="inline-end" className="size-4" />
              </Button>
              <Button variant="outline" size="lg" className="bg-white dark:bg-zinc-900">
                مشاهده پلتفرم
              </Button>
            </div>
            <div className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="size-4 text-[var(--tenant-accent)]" aria-hidden="true" />
              معماری چندمستاجری و کنترل مستقل هویت هر سازمان
            </div>
          </div>
        </div>
      </section>

      <section id="modules" className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm font-semibold text-[var(--tenant-accent)]">محصولات نوروست</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">هر بخش، برای یک کار مشخص</h2>
          </div>
          <p className="max-w-lg text-sm leading-7 text-muted-foreground">
            ماژول‌ها با یک زبان طراحی و یک مدل داده کار می‌کنند، اما چگالی و تجربه‌ی هرکدام با نوع فعالیت آن هماهنگ است.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {modules.map(({ title, description, icon: Icon }) => (
            <Card key={title} className="border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-zinc-900/90 [--card-spacing:--spacing(5)]">
              <CardHeader>
                <span className="mb-3 grid size-10 place-items-center rounded-md bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent>
                <a href="#platform" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--tenant-accent)]">
                  بیشتر بدانید
                  <ArrowLeft className="size-4 rtl:-scale-x-100" />
                </a>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="platform" className="border-t border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-zinc-900/40">
        <div className="mx-auto grid w-full max-w-7xl gap-8 px-5 py-14 sm:grid-cols-3 sm:px-8 lg:px-10">
          {[
            ["یکپارچه", "فرم، فرایند و داده در یک بستر"],
            ["چندمستاجری", "مرزبندی مستقل اطلاعات هر سازمان"],
            ["قابل توسعه", "آماده برای رشد ماژول‌ها و سرویس‌ها"],
          ].map(([title, description]) => (
            <div key={title}>
              <p className="text-lg font-bold">{title}</p>
              <p className="mt-2 text-sm text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
