# راهنمای توکن‌های استایل‌دهی نوروست (Noroset Design Tokens)

این سند مرجع عملی توکن‌های طراحی و نحوه‌ی استفاده از آن‌ها در کامپوننت‌های `apps/frontend` است.
همه‌ی توکن‌ها در فایل `apps/frontend/app/globals.css` تعریف شده‌اند (در بلوک `:root` و سپس نگاشت آن‌ها در `@theme inline` برای Tailwind CSS v4).

- **پایه‌ی فریم‌ورک:** Next.js App Router + React 19 + Tailwind CSS v4 (بدون `tailwind.config`؛ تنظیمات تم داخل CSS است).
- **پایه‌ی کامپوننت:** `persianlabs/ui` (نسخه‌ی RTL شده‌ی shadcn/ui روی `@base-ui/react`) — ایمپورت همیشه از `@/components/ui/*`.
- **جهت پیش‌فرض:** `dir="rtl"` روی `<body>` (در `app/layout.tsx`). عنصر `<html>` عمداً روی `dir="ltr"` است تا اسکرول‌بار عمودی کل صفحه (ویوپورت) در لبهٔ **راست** رندر شود؛ جهت محتوا همان RTL روی `<body>` می‌ماند. برای فاصله‌گذاری منطقی از `ms-*`, `me-*`, `ps-*`, `pe-*` و `start`/`end` استفاده کنید، نه `ml-*`/`mr-*`. واریانت `ltr:` تیلویند مستند به `[dir="ltr"] *` است و با این تنظیم روی همه‌جا مچ می‌شود، پس برای «چپ فیزیکی» از `ltr:*` استفاده نکنید.
- **مدل اسکرول فضای کاری (`WorkspaceShell`):** اسکرول عمودی را **ویوپورت** انجام می‌دهد، نه `<main>`. به همین دلیل اسکرول‌بار در لبهٔ راست پنجره و **بیرون از سایدبار** رندر می‌شود و سایدبار (`sticky top-0 h-screen`) ثابت می‌ماند. بنابراین: به `<main>` شل کلاس `overflow-y-auto` ندهید (اسکرول‌بار را به فاصلهٔ بین سایدبار و محتوا برمی‌گرداند) و به `<body>` هم `overflow-x: hidden` ندهید (چون `overflow-y` را `auto` می‌کند و یک اسکرول‌کانتینر بی‌حرکت می‌سازد که `position: sticky` را بی‌صدا از کار می‌اندازد).

---

## ۱. معماری رنگ (Windows 11 / Fluent 2)

سه لایه توکن وجود دارد. **همیشه از لایه‌ی معنایی (Semantic) استفاده کنید** و فقط در موارد استثنایی به لایه‌ی پایه مراجعه کنید.

### لایه ۱ — پالت پایه‌ی خنثی (`--win-neutral-*`)

پالت خنثی سرد ویندوز ۱۱ از `0` (سفید) تا `210` (تیره‌ترین). این لایه صرفاً «ماده‌ی خام» است.

| توکن | مقدار | کاربرد رایج |
| --- | --- | --- |
| `--win-neutral-0` | `#ffffff` | سطح روشن‌ترین، Popover |
| `--win-neutral-20` | `#f5f5f5` | `--paper` (بوم سند/فرم) |
| `--win-neutral-30` | `#f0f0f0` | `--paper-muted`, `--muted` |
| `--win-neutral-40..80` | `#e0e0e0 → #b3b3b3` | مرزها و جداکننده‌های پله‌ای |
| `--win-neutral-100..140` | `#999999 → #424242` | متن ثانویه، آیکون غیرفعال |
| `--win-neutral-160..180` | `#333333 → #242424` | `--tenant-ink` (رنگ متن اصلی) |
| `--win-neutral-190` | `#1f1f1f` | `--tenant-bg` (پس‌زمینه‌ی پوسته) |
| `--win-neutral-200/210` | `#141414` / `#0a0a0a` | تیره‌ترین سایه‌ها |

### لایه ۲ — رنگ اکشن (Brand / Accent)

| توکن | مقدار پیش‌فرض | کاربرد |
| --- | --- | --- |
| `--win-blue` | `#0f6cbd` | آبی مایکروسافت (مقدار پایه‌ی اکشن) |
| `--win-blue-hover` | `#115ea3` | حالت Hover |
| `--win-blue-pressed` | `#0f548c` | حالت Pressed / باز شده |
| `--win-blue-soft` | `#d8ecff` | پس‌زمینه‌ی ملایم (Badge، Icon box) |

### لایه ۳ — توکن‌های Tenant (قابل بازنویسی توسط مستأجر)

> قاعده‌ی طلایی: **مستأجر فقط `--tenant-bg` و `--tenant-accent` را بازنویسی می‌کند.** بقیه‌ی توکن‌ها از آن‌ها مشتق می‌شوند تا هماهنگی رنگ حفظ شود.

| توکن | مقدار پیش‌فرض | توضیح |
| --- | --- | --- |
| `--tenant-bg` | `var(--win-neutral-190)` | پس‌زمینه‌ی ریشه‌ی پوسته (روی `body`) |
| `--tenant-bg-soft` | `var(--win-neutral-170)` | پس‌زمینه‌ی نرم‌تر پوسته |
| `--tenant-ink` | `var(--win-neutral-180)` | رنگ متن/جوهر اصلی |
| `--tenant-accent` | `var(--win-blue)` | **تنها رنگ اکشن سراسری** |
| `--tenant-accent-hover` | `var(--win-blue-hover)` | Hover اکشن |
| `--tenant-accent-pressed` | `var(--win-blue-pressed)` | Pressed اکشن |
| `--tenant-accent-soft` | `color-mix(in srgb, var(--tenant-accent) 14%, var(--win-neutral-0))` | پس‌زمینه‌ی ملایم مشتق‌شده از برند |
| `--paper` | `var(--win-neutral-20)` | «کاغذ» — بوم روشن فرم/داده/سند |
| `--paper-muted` | `var(--win-neutral-30)` | کاغذ با ته‌رنگ ملایم‌تر |


### لایه ۴ — توکن‌های معنایی shadcn (نگاشت‌شده به Tailwind)

این توکن‌ها در `@theme inline` به کلاس‌های Tailwind نگاشت می‌شوند؛ پس `bg-background`, `text-foreground`, `border-border` و... به‌طور خودکار در دسترس هستند.

| توکن CSS | کلاس Tailwind | مقدار |
| --- | --- | --- |
| `--background` | `bg-background` | `--paper` |
| `--foreground` | `text-foreground` | `--tenant-ink` |
| `--card` | `bg-card` | `--glass-bg` |
| `--card-foreground` | `text-card-foreground` | `--tenant-ink` |
| `--popover` | `bg-popover` | `--win-neutral-0` |
| `--popover-foreground` | `text-popover-foreground` | `--tenant-ink` |
| `--primary` | `bg-primary` / `text-primary` | `--tenant-accent` |
| `--primary-foreground` | `text-primary-foreground` | `--win-neutral-0` |
| `--secondary` | `bg-secondary` | `--win-neutral-30` |
| `--secondary-foreground` | `text-secondary-foreground` | `--win-neutral-170` |
| `--muted` | `bg-muted` | `--win-neutral-30` |
| `--muted-foreground` | `text-muted-foreground` | `#616161` |
| `--accent` | `bg-accent` | `--tenant-accent` |
| `--accent-foreground` | `text-accent-foreground` | `--win-neutral-0` |
| `--destructive` | `text-destructive` | `#b42318` |
| `--success` | `text-success` | `--tenant-accent` |
| `--border` | `border-border` | `rgb(36 36 36 / 12%)` |
| `--input` | `border-input` | `rgb(36 36 36 / 16%)` |
| `--ring` | `ring-ring` | `--tenant-accent` |

همچنین توکن‌های `--color-tenant-accent`, `--color-tenant-accent-hover`, `--color-tenant-accent-pressed`, `--color-tenant-accent-soft`, `--color-paper`, `--color-paper-muted`, `--color-win-blue`, `--color-win-blue-soft` در `@theme inline` نگاشت شده‌اند.

### لایه ۵ — توکن‌های Sidebar

| توکن | مقدار |
| --- | --- |
| `--sidebar` | `--glass-bg-strong` |
| `--sidebar-foreground` | `--foreground` |
| `--sidebar-primary` | `--primary` |
| `--sidebar-primary-foreground` | `--primary-foreground` |
| `--sidebar-accent` | `--tenant-accent-soft` |
| `--sidebar-accent-foreground` | `--primary` |
| `--sidebar-border` | `--glass-border` |
| `--sidebar-ring` | `--ring` |

---

## ۲. شیشه و سطح (Glass)

| توکن | مقدار | کاربرد |
| --- | --- | --- |
| `--glass-bg` | `rgb(255 255 255 / 78%)` | پس‌زمینه‌ی شیشه‌ی استاندارد |
| `--glass-bg-strong` | `rgb(255 255 255 / 92%)` | شیشه‌ی پررنگ (Sidebar، Hover) |
| `--glass-bg-subtle` | `rgb(255 255 255 / 58%)` | شیشه‌ی کم‌رنگ (ورودی‌ها، زیرکارت‌ها) |
| `--glass-border` | `rgb(255 255 255 / 62%)` | مرز شیشه |

### کلاس‌های کمکی آماده (Utility Classes)

| کلاس | توضیح |
| --- | --- |
| `.glass-island` | مرز شیشه + شعاع از `--island-radius` (پیش‌فرض `--radius-island-default`) + `--glass-bg` + `--shadow-elevation-sm` + `backdrop-filter: blur(16px)` |
| `.glass-focus` | حالت فوکوس: `translateY(-0.25rem)` + مرز آکسنتی ۴۵٪ + سایه‌ی `--shadow-elevation-md` + درخشش داخلی ۱۸٪ |
| `.paper-canvas` | بوم کاغذی با مرز روشن ۱۸٪، شعاع ۸px و سایه‌ی عمیق `0 24px 64px` |
| `.noro-flow-canvas` | بوم نقطه‌چین NoroFlow (grid ۲۰px با `radial-gradient`) |

### الگوی Glass Island (الگوی مرجع در پروژه)

از `account-root-dashboard.tsx` — یک «جزیره» کامل با Hover ارتقاءیابنده:

```tsx
const glassFocusClass =
  "hover:-translate-y-1 hover:border-[color-mix(in_srgb,var(--tenant-accent)_45%,transparent)] hover:shadow-xl hover:[box-shadow:var(--shadow-elevation-md),inset_0_0_0_1px_color-mix(in_srgb,var(--tenant-accent)_18%,transparent)]";

<Card className={cn("bg-[var(--glass-bg)] backdrop-blur-md [--card-spacing:--spacing(5)]", glassFocusClass)}>
```

و برای جزیره‌ای که کامپوننت پایه‌اش `Button` یا `div` است:

```tsx
<Button
  variant="ghost"
  className={cn(
    "glass-island h-auto min-h-28 w-full flex-col gap-3 rounded-[var(--radius-island-comfortable)] p-4 backdrop-blur-md",
    "[--island-radius:var(--radius-island-comfortable)]",
    "transition-all duration-300 ease-out hover:bg-[var(--glass-bg-strong)]",
    glassFocusClass,
  )}
>
```

> نکته: مقدار `--island-radius` را روی همان المنت ست کنید تا `.glass-island` شعاع چگالی درست را بردارد.


---

## ۳. چگالی، شعاع و سایه (Density / Radius / Elevation)

| توکن | مقدار | کلاس معادل | کاربرد |
| --- | --- | --- | --- |
| `--radius` | `0.5rem` | — | شعاع پایه |
| `--radius-sm` | `0.375rem` | `rounded-sm` | کنترل‌های ریز |
| `--radius-md` | `0.5rem` | `rounded-md` | دکمه‌ها، ورودی‌های پیش‌فرض |
| `--radius-lg` | `0.75rem` | `rounded-lg` | کارت‌های داخلی، آیکون‌باکس |
| `--radius-island-comfortable` | `0.875rem` (14px) | `rounded-[var(--radius-island-comfortable)]` | NoroForm / Zen / Auth |
| `--radius-island-default` | `0.75rem` (12px) | `rounded-[var(--radius-island-default)]` | داشبوردهای استاندارد |
| `--radius-island-spatial` | `0.625rem` (10px) | `rounded-[var(--radius-island-spatial)]` | نودهای NoroFlow |
| `--radius-island-compact` | `0.5rem` (8px) | `rounded-[var(--radius-island-compact)]` | NoroData / NoroReport |

| توکن سایه | مقدار |
| --- | --- |
| `--shadow-elevation-sm` | `0 8px 28px rgb(36 36 36 / 8%)` |
| `--shadow-elevation-md` | `0 20px 44px rgb(36 36 36 / 14%)` |

### چگالی در کامپوننت‌ها — وضعیت واقعی کد

> ⚠️ **تصحیح مهم مستندات:** مستندات اسکیل (`frontend-skill.md` و `Noroset-Master-Context.md`) از APIی به نام `Card density="comfortable" | "default" | "spatial" | "compact"` نام می‌برند، **اما این پراپ در کد فعلی وجود ندارد.**
>
> - `components/ui/card.tsx` فقط پراپ `size?: "default" | "sm"` را می‌پذیرد (فاصله‌گذاری داخلی را با متغیر `--card-spacing` کنترل می‌کند).
> - پراپ `density` فقط در `components/ui/input.tsx` پیاده‌سازی شده است: `density?: "default" | "compact"` که به `h-10 px-3 py-2 text-sm` و `h-8 px-2.5 py-1 text-xs` نگاشت می‌شود.
> - چگالی در سطح کارت‌ها **در حال حاضر با توکن شعاع + کلاس صریح** اعمال می‌شود (مثل نمونه‌ی زیر).

پس برای انتخاب چگالی صفحه، الگوی فعلی و امن پروژه این است:

```tsx
// NoroData / NoroReport — چگالی بالا (8px)
<Card className="[--island-radius:var(--radius-island-compact)] bg-[var(--glass-bg)] backdrop-blur-md">
  <Input density="compact" />
</Card>

// NoroForm / Auth — چگالی پایین (14px)
<Card className="[--island-radius:var(--radius-island-comfortable)] bg-[var(--glass-bg)] backdrop-blur-md">
  <Input />
</Card>
```

### جدول انتخاب چگالی بر اساس ماژول

| ماژول / زمینه | شعاع جزیره | ورودی | متن | الگو |
| --- | --- | --- | --- | --- |
| NoroForm (Zen) | `comfortable` (14px) | `<Input />` (h-10) | `text-sm` / `leading-7` | جزیره‌ی وسط‌چین، فضای سفید سخاوتمندانه |
| داشبوردها / Auth / Landing | `default` (12px) یا `comfortable` | `<Input />` | `text-sm` | گرید کارت‌های شیشه‌ای |
| NoroFlow (بوم فضایی) | `spatial` (10px) | `<Input density="compact" />` | `text-xs` + `font-mono` | `.noro-flow-canvas` |
| NoroData / NoroReport | `compact` (8px) | `<Input density="compact" />` (h-8) | `text-xs` + `font-mono` | جدول `variant="card"` |

### فاصله‌گذاری در کارت

`Card` فاصله‌گذاری داخلی را از متغیر `--card-spacing` می‌خواند (پیش‌فرض `--spacing(4)`؛ `size="sm"` آن را به `--spacing(3)` کاهش می‌دهد).
برای صفحه‌های کم‌چگالی که فضای بیشتری می‌خواهید:

```tsx
<Card className="[--card-spacing:--spacing(5)]">…</Card>
```

---

## ۴. تایپوگرافی

| توکن / کلاس | مقدار | کاربرد |
| --- | --- | --- |
| `--font-brand` / `font-sans` | `"IRANYekan", "VazirmatnLocal", "Vazirmatn", Tahoma, Arial, sans-serif` | فونت پیش‌فرض همه‌ی متون فارسی |
| `--font-mono` / `font-mono` | `ui-monospace, "Cascadia Code", "Roboto Mono", monospace` | UUID، مبالغ، تاریخ‌های سیستمی، مقادیر نودهای NoroFlow، IP |

فونت‌های محلی از `public/fonts/iranyekan` (وزن‌های 400/500/600/700) و `public/fonts/vazirmatn` (وزن‌های 100 تا 900) با `@font-face` و `font-display: swap` بارگذاری می‌شوند.

### قاعده‌ی اجباری Monospace

هرجا داده باید **ستونی/قابل‌اسکن** باشد، `font-mono` بگذارید:

```tsx
<span className="font-mono text-sm font-bold text-foreground">{item.value}</span>   {/* مبلغ */}
<span className="font-mono">{item.ip}</span>                                          {/* IP */}
<span className="me-2 font-mono text-foreground">۱۴۰۵/۰۶/۳۰ ۰۹:۴۲</span>              {/* تاریخ */}
<p className="font-mono" dir="ltr">Noroset BPaaS</p>                                  {/* شناسه لاتین */}
```

برای اعداد متغیر در پویانمایی/شمارنده، `tabular-nums` را هم اضافه کنید (مثل `date-picker.tsx`).

### سلسله‌مراتب متن پیشنهادی

| نقش | کلاس |
| --- | --- |
| H1 صفحه | `text-2xl font-black leading-10 sm:text-3xl` |
| H2 / عنوان کارت | `text-lg font-black text-foreground` |
| متن بدنه | `text-sm leading-7 text-muted-foreground` |
| متن ریز/متادیتا | `text-xs` |
| برچسب برجسته | `font-bold` |

وزن‌های `font-black` برای تیترها و `font-bold` برای برچسب‌ها در کد پروژه مرسوم است.


---

## ۵. متن‌های فارسی و RTL

پروژه یک لایه‌ی ابزار فارسی در `lib/` دارد که در کامپوننت‌ها قابل استفاده است:

| فایل | نقش |
| --- | --- |
| `lib/persian-date.ts` | تاریخ شمسی / تبدیل و قالب‌بندی |
| `lib/persian-date-zod.ts` | اسکیمای Zod برای تاریخ شمسی |
| `lib/normalize-persian-digits.ts` / `normalize-persian-text.ts` | نرمال‌سازی ارقام و متن فارسی (ی/ک) |
| `lib/number-to-persian-words.ts` | تبدیل عدد به حروف |
| `lib/iranian-mobile.ts`, `national-id.ts`, `postal-code.ts`, `iranian-bank.ts` | اعتبارسنجی و شناسایی ورودی‌های ایرانی |
| `lib/persian-provinces.ts`, `iran-map-data.ts`, `persian-slug.ts`, `persian-reshape.ts` | داده‌های استان/نقشه و ابزار متن |
| `lib/persian-holidays.ts` | تعطیلات رسمی |

قواعد RTL:

1. از کلاس‌های منطقی استفاده کنید: `ms-*`/`me-*`، `ps-*`/`pe-*`، `start-*`/`end-*`، `text-start`/`text-end` — **نه** `ml-*`/`mr-*`.
2. برای جزایر داده‌ی لاتین (شماره کارت، شبا، قیمت، پلاک) از `dir="ltr"` استفاده کنید (الگوی موجود در `bank-input.tsx`, `price-input.tsx`).
3. آیکون‌های جهت‌دار (فلش) را با `data-icon="inline-start"` / `data-icon="inline-end"` بدهید تا ترتیب SVG در RTL درست بماند:

```tsx
<Button size="lg">
  شروع همکاری
  <ArrowLeft data-icon="inline-end" className="size-4" />
</Button>
```

4. `DirectionProvider` در `app/layout.tsx` برای رفتار کامپوننت‌های Base UI (جهت زیرمنو، ناوبری کلید، درگ اسلایدر) لازم است؛ پاپ‌آپ‌های Portaled را هم پوشش می‌دهد. زیردرختی که جهت دیگری می‌خواهد باید `DirectionProvider` خودش را تودرتو کند (نزدیک‌ترین Provider برنده است).

---

## ۶. راهنمای استفاده در کامپوننت‌ها

### ۶.۱ قواعد کلی (اجباری)

1. هرگز `<button>`, `<input>`, `<table>` خام ننویسید؛ از `@/components/ui/*` استفاده کنید.
2. رنگ را hardcode نکنید (`bg-white`, `text-black`, `bg-blue-500` ممنوع). فقط توکن: `bg-[var(--tenant-accent)]`, `text-muted-foreground`, `border-border`.
3. رنگ اختصاصی ماژول نسازید. تمایز ماژول‌ها (NoroForm/NoroData/NoroFlow) فقط از طریق **آیکون و ساختار لایوت** است، نه رنگ. همه از `--tenant-accent` استفاده می‌کنند.
4. برای ادغام کلاس شرطی همیشه از `cn()` در `@/lib/utils` استفاده کنید (با `tailwind-merge` تضاد کلاس‌ها حل می‌شود).
5. انیمیشن: `transition-all duration-300 ease-out` (یا `transition-colors` در دکمه‌ها).
6. هیچ‌وقت `!important` ندهید. برای بازنویسی از `className` استفاده کنید.
7. هر آیکون تزئینی باید `aria-hidden="true"` داشته باشد و دکمه‌های آیکونی `aria-label`.

### ۶.۲ الگوی پایه‌ی صفحه (Dashboard)

```tsx
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronLeft } from "lucide-react";

export function ExampleSection() {
  return (
    <section className="min-h-screen px-4 pb-10 pt-20 sm:px-6 lg:py-8 lg:pe-8 lg:ps-24">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="bg-[var(--glass-bg)] backdrop-blur-md [--card-spacing:--spacing(5)]">
            <CardHeader className="gap-3">
              <CardAction>
                <Badge className="border-[color-mix(in_srgb,var(--tenant-accent)_24%,var(--paper))] bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
                  فعال
                </Badge>
              </CardAction>
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <CardTitle className="text-lg font-black text-foreground">عنوان</CardTitle>
              <CardDescription className="line-clamp-none leading-7">توضیح</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto flex items-end justify-between gap-4">
              <span className="font-mono text-sm font-bold text-foreground">۴۲,۸۰۰,۰۰۰ ریال</span>
              <Button variant="ghost" size="sm" className="text-[var(--tenant-accent)] hover:bg-[var(--tenant-accent-soft)]">
                مشاهده
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
```

> نکته: `[--card-spacing:--spacing(5)]` فقط برای صفحه‌های کم‌چگالی است؛ برای صفحه‌های متراکم آن را ندهید یا `--spacing(3)` بگذارید.


### ۶.۳ دکمه‌ها

`Button` روی `@base-ui/react/button` ساخته شده و از قبل با توکن برند رنگ‌آمیزی شده است؛ پس **نیازی به رنگ‌دهی دستی نیست**.

| variant | معنی |
| --- | --- |
| `default` | اکشن اصلی (پس‌زمینه‌ی `--tenant-accent`) |
| `outline` | اکشن ثانویه با مرز آکسنتی |
| `secondary` | اکشن ملایم (`--tenant-accent-soft`) |
| `ghost` | اکشن بدون پس‌زمینه (روی شیشه، منو) |
| `destructive` | حذف/خطا (`--destructive`) |
| `link` | لینک درون‌متنی |

| size | ارتفاع |
| --- | --- |
| `xs` / `sm` / `default` / `lg` | `h-6` / `h-7` / `h-10` / `h-9` |
| `icon-xs` / `icon-sm` / `icon` / `icon-lg` | `size-6` / `size-7` / `size-10` / `size-9` |

پراپ `loading` اسپینر را با اندازه‌ی صحیح در ابتدای دکمه قرار می‌دهد و دکمه را غیرفعال می‌کند:

```tsx
<Button loading>در حال ارسال…</Button>
<Button variant="outline" size="sm">انصراف</Button>
<Button variant="ghost" size="icon-sm" aria-label="بستن"><X aria-hidden="true" /></Button>
```

نکته‌ی RTL: ترتیب آیکون را با `data-icon` مدیریت کنید، نه با `flex-row-reverse`.

### ۶.۴ ورودی‌ها و فرم

`Input` پراپ `density` دارد. برای فرم‌های معتبرسازی‌شده از `Field` استفاده کنید:

```tsx
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

<FieldGroup>
  <Field data-invalid={!!errors.mobile}>
    <FieldLabel htmlFor="mobile">شماره همراه</FieldLabel>
    <Input id="mobile" density="compact" inputMode="numeric" dir="ltr" aria-invalid={!!errors.mobile} />
    <FieldDescription>با پیش‌شماره ۰۹ وارد کنید.</FieldDescription>
    <FieldError>{errors.mobile?.message}</FieldError>
  </Field>
</FieldGroup>
```

وضعیت‌های بصری ورودی از قبل در `inputVariants` تعریف شده‌اند:
`focus-visible:-translate-y-0.5` (ارتقاء ظریف شبیه `.glass-focus`)، `focus-visible:border-ring`، `focus-visible:shadow-lg`، `aria-invalid:border-destructive`، `disabled:bg-input/50`.

ورودی‌های تخصصی آماده: `bank-input`, `price-input`, `national-id-input`, `mobile-number-input`, `plate-input`, `password-input`, `date-picker` (شمسی), `time-picker`, `combobox`, `city-selector`, `iran-map-picker`, `input-otp`, `attachment`.

### ۶.۵ Badge و وضعیت‌ها

`Badge` variant های `default` (primary), `secondary`, `outline`, `destructive`, `info` دارد. برای وضعیت برندمحور:

```tsx
<Badge className="bg-[var(--tenant-accent-soft)] text-[var(--tenant-accent)]">نیازمند بازبینی</Badge>
<Badge className="bg-[var(--tenant-accent)] text-primary-foreground">پایدار</Badge>
<Badge variant="destructive">خطا</Badge>
```

### ۶.۶ جدول‌ها (NoroData)

`Table` پراپ `variant: "default" | "card"` دارد و فونت پایه‌اش `text-xs` است (مناسب چگالی بالا). برای NoroData/NoroReport:

```tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

<Card className="[--island-radius:var(--radius-island-compact)] bg-[var(--glass-bg)] backdrop-blur-md">
  <Table variant="card">
    <TableHeader>…</TableHeader>
    <TableBody>…</TableBody>
  </Table>
</Card>
```

مقادیر عددی و شناسه‌ها را در سلول‌ها با `font-mono` و در صورت نیاز `tabular-nums` بدهید.

### ۶.۷ تب‌ها

تب فعال با `bg-primary` (یعنی `--tenant-accent`) رنگ می‌گیرد. در variantهای `default`, `rounded`, `line`, `ghost` نیازی به استایل دستی نیست:

```tsx
<Tabs defaultValue="overview">
  <TabsList variant="rounded">…</TabsList>
</Tabs>
```

### ۶.۸ میکرو‌تعامل‌ها

| فعل | الگو |
| --- | --- |
| Hover جزیره | `hover:-translate-y-1` + افزایش سایه (کلاس `glassFocusClass`) |
| فوکوس ورودی | از پیش در کامپوننت: `-translate-y-0.5` + `shadow-lg` |
| Cross-fade/انتقال | `transition-all duration-300 ease-out` |
| ورود/خروج دیالوگ | انیمیشن‌های `data-open:`/`data-closed:` از پیش در `dialog.tsx` |
| انتخاب متن | `::selection` با ۲۴٪ آکسنتی (سراسری) |

از `motion` (نسخه ۱۳) برای انیمیشن‌های پیچیده‌تر استفاده کنید، اما همیشه `prefers-reduced-motion` را رعایت کنید.

---

## ۷. دستور کار سریع (Cheat Sheet)

```tsx
// ✅ درست
<div className="glass-island [--island-radius:var(--radius-island-default)] bg-[var(--glass-bg)] backdrop-blur-md">
<Button>اکشن اصلی</Button>
<Card className="bg-[var(--glass-bg)] backdrop-blur-md">
<span className="font-mono text-sm">۴۲۸۰۰۰۰۰</span>
<p className="ms-2 text-muted-foreground">…</p>

// ❌ غلط
<div className="bg-white border rounded-xl shadow-lg">
<button className="bg-blue-600 text-white">اکشن</button>
<span className="text-black">۴۲۸۰۰۰۰۰</span>
<p className="ml-2 text-gray-500">…</p>
```

| نیاز | از این استفاده کنید | نه این |
| --- | --- | --- |
| سطح کارت | `bg-[var(--glass-bg)] backdrop-blur-md` | `bg-white` |
| اکشن | `<Button>` (variant کاربردی) | `<button className="bg-blue-…">` |
| رنگ برند | `var(--tenant-accent)` و مشتقات | `blue-600`/`#0f6cbd` دستی |
| متن | `text-foreground` / `text-muted-foreground` | `text-black` / `text-gray-500` |
| مرز | `border-border` / `var(--glass-border)` | `border-gray-200` |
| شعاع | `var(--radius-island-*)` | `rounded-xl` دلبخواه |
| فاصله RTL | `ms-*` / `me-*` | `ml-*` / `mr-*` |
| انیمیشن | `duration-300 ease-out` | مقادیر دلبخواه |

---

## ۸. منابع مرتبط

- `apps/frontend/app/globals.css` — منبع یگانه‌ی همه‌ی توکن‌ها و کلاس‌های `.glass-island`, `.glass-focus`, `.paper-canvas`, `.noro-flow-canvas`
- `apps/frontend/frontend-skill.md` — اسکیل طراحی (متادیتای پلتفرم)
- `apps/frontend/components/ui/*` — کامپوننت‌های پایه
- `apps/frontend/components/core/*` — لایوت سراسری (Sidebar، Header، Modal)
- `apps/frontend/components/module/*` — کامپوننت‌های فیچر
- `Noroset-Master-Context.md` — مستند جامع معماری پروژه

