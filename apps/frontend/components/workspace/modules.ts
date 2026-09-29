import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  LayoutDashboard,
  Link2,
} from "lucide-react";

export type ModuleSlug =
  | "norocore"
  | "norofile"
  | "noroform"
  | "norodata"
  | "noroflow"
  | "norolink"
  | "nororeport";

export interface ModuleMeta {
  slug: ModuleSlug;
  title: string;
  description: string;
  icon: LucideIcon;
  /** Windows 11 module logo badge (DS §3.1 module differentiation). */
  badgeClass: string;
  href: string;
}

export const MODULES: ModuleMeta[] = [
  {
    slug: "norocore",
    title: "نوروکر",
    description: "داشبورد و مدیریت فضای کاری سازمان (هاب نروکر).",
    icon: LayoutDashboard,
    badgeClass: "bg-zinc-600",
    href: "/norocore",
  },
  {
    slug: "norofile",
    title: "نوروفایل",
    description: "فایل‌داریو سازمانی: مشاهده‌خوانی جداول و اسناد (رایگان).",
    icon: FolderOpen,
    badgeClass: "bg-amber-600",
    href: "/norofile",
  },
  {
    slug: "noroform",
    title: "نوروفرم",
    description: "ساخت و مدیریت فرم‌های سازمانی با ثبت چندوجهی.",
    icon: FileText,
    badgeClass: "bg-purple-600",
    href: "/noroform",
  },
  {
    slug: "norodata",
    title: "نورودیتا",
    description: "ذخیره و مدیریت داده‌های عملیاتی (فعال و سایه).",
    icon: Database,
    badgeClass: "bg-emerald-600",
    href: "/norodata",
  },
  {
    slug: "noroflow",
    title: "نوروفلو",
    description: "طراحی و اجرای گردش‌کارها و کارتابل وظایف.",
    icon: GitBranch,
    badgeClass: "bg-sky-600",
    href: "/noroflow",
  },
  {
    slug: "norolink",
    title: "نورولینک",
    description: "اتصال به سرویس‌های خارجی، وب‌هوک و MCP.",
    icon: Link2,
    badgeClass: "bg-teal-600",
    href: "/norolink",
  },
  {
    slug: "nororeport",
    title: "نوروریپورت",
    description: "داشبوردهای تصمیم‌گیری و تحلیل ریشه‌ای (RCA).",
    icon: BarChart3,
    badgeClass: "bg-indigo-600",
    href: "/nororeport",
  },
];

export function moduleBySlug(slug: string): ModuleMeta {
  return MODULES.find((m) => m.slug === slug) ?? MODULES[0];
}
