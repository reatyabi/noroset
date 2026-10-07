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
  | "core"
  | "file"
  | "form"
  | "data"
  | "flow"
  | "link"
  | "report";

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
    slug: "core",
    title: "نوروکر",
    description: "داشبورد و مدیریت فضای کاری سازمان (هاب نروکر).",
    icon: LayoutDashboard,
    badgeClass: "bg-zinc-600",
    href: "/core",
  },
  {
    slug: "file",
    title: "نوروفایل",
    description: "فایل‌داریو سازمانی: مشاهده‌خوانی جداول و اسناد (رایگان).",
    icon: FolderOpen,
    badgeClass: "bg-amber-600",
    href: "/file",
  },
  {
    slug: "form",
    title: "نوروفرم",
    description: "ساخت و مدیریت فرم‌های سازمانی با ثبت چندوجهی.",
    icon: FileText,
    badgeClass: "bg-purple-600",
    href: "/form",
  },
  {
    slug: "data",
    title: "نورودیتا",
    description: "ذخیره و مدیریت داده‌های عملیاتی (فعال و سایه).",
    icon: Database,
    badgeClass: "bg-emerald-600",
    href: "/data",
  },
  {
    slug: "flow",
    title: "نوروفلو",
    description: "طراحی و اجرای گردش‌کارها و کارتابل وظایف.",
    icon: GitBranch,
    badgeClass: "bg-sky-600",
    href: "/flow",
  },
  {
    slug: "link",
    title: "نورولینک",
    description: "اتصال به سرویس‌های خارجی، وب‌هوک و MCP.",
    icon: Link2,
    badgeClass: "bg-teal-600",
    href: "/link",
  },
  {
    slug: "report",
    title: "نوروریپورت",
    description: "داشبوردهای تصمیم‌گیری و تحلیل ریشه‌ای (RCA).",
    icon: BarChart3,
    badgeClass: "bg-indigo-600",
    href: "/report",
  },
];

export function moduleBySlug(slug: string): ModuleMeta {
  return MODULES.find((m) => m.slug === slug) ?? MODULES[0];
}
