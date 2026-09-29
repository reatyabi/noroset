/**
 * NoroData — 4 canonical Iranian business table templates.
 *
 * Each template ships a ready `columns_schema` wrapper (classification header +
 * columns), so a tenant can create a governed, AI-ready table in one click from
 * the «+ ساخت جدول طبقهبندیشده» dialog.
 */
import { writeColumnsSchema, type NoroDataColumn, type TableClassification } from "./schema";

export interface TableTemplate {
  key: string;
  title: string;
  description: string;
  classification: TableClassification;
  columns: NoroDataColumn[];
}

function column(
  key: string,
  label: string,
  type: NoroDataColumn["type"],
  extra: Partial<NoroDataColumn> = {},
): NoroDataColumn {
  return { key, label, type, required: false, ...extra };
}

export const TABLE_TEMPLATES: TableTemplate[] = [
  {
    key: "crm-customers",
    title: "بانک مشتریان CRM",
    description: "پرونده مشتریان با اطلاعات تماس، شهر و اعتبار مالی.",
    classification: {
      sensitivityLevel: "CONFIDENTIAL",
      domainCategory: "SALES",
      aiIndexEnabled: true,
      aiContextNote:
        "هر رکورد یک مشتری حقیقی/حقوقی است. «اعتبار» به تومان است و «وضعیت» چرخه عمر فروش را نشان میدهد.",
    },
    columns: [
      column("full_name", "نام مشتری", "text", { required: true }),
      column("mobile", "موبایل", "mobile_ir", { required: true }),
      column("national_id", "کد ملی", "national_id"),
      column("province_city", "استان و شهر", "province_city"),
      column("credit", "اعتبار (تومان)", "currency_irr", { currencyUnit: "TOMAN" }),
      column("status", "وضعیت", "select", {
        options: ["سرنخ", "در مذاکره", "قرارداد بستهشده", "غیرفعال"],
        required: true,
      }),
    ],
  },
  {
    key: "product-catalog",
    title: "فهرست کالا و قیمت",
    description: "کاتالوگ کالا/خدمت با قیمت، موجودی و محاسبه ارزش انبار.",
    classification: {
      sensitivityLevel: "INTERNAL",
      domainCategory: "OPERATIONS",
      aiIndexEnabled: true,
      aiContextNote:
        "«قیمت واحد» به تومان است. ستون «ارزش انبار» بهصورت فرمول قیمت × موجودی محاسبه میشود.",
    },
    columns: [
      column("sku", "کد کالا", "text", { required: true }),
      column("title", "نام کالا", "text", { required: true }),
      column("unit_price", "قیمت واحد (تومان)", "currency_irr", { currencyUnit: "TOMAN" }),
      column("stock", "موجودی", "number"),
      column("stock_value", "ارزش انبار", "formula", {
        formula: "unit_price * stock",
        helpText: "قیمت واحد × موجودی",
      }),
      column("category", "دسته", "select", {
        options: ["مواد اولیه", "کالای ساختهشده", "خدمت"],
      }),
    ],
  },
  {
    key: "hr-personnel",
    title: "پرونده پرسنلی و حقوق",
    description: "اطلاعات پرسنلی، شماره شبا و حقوق پایه کارکنان.",
    classification: {
      sensitivityLevel: "RESTRICTED",
      domainCategory: "HR",
      aiIndexEnabled: false,
      aiContextNote:
        "داده حقوقی و شناسه بانکی کارکنان؛ تنها برای مدیران منابع انسانی. بهصورت پیشفرض ایندکس هوش مصنوعی خاموش است.",
    },
    columns: [
      column("personnel_code", "کد پرسنلی", "text", { required: true }),
      column("full_name", "نام و نام خانوادگی", "text", { required: true }),
      column("national_id", "کد ملی", "national_id", { required: true }),
      column("shaba", "شماره شبا", "iban_sheba"),
      column("base_salary", "حقوق پایه (تومان)", "currency_irr", { currencyUnit: "TOMAN" }),
      column("hire_date", "تاریخ استخدام", "jalali_date"),
      column("contract_type", "نوع قرارداد", "select", {
        options: ["رسمی", "پیمانی", "قراردادی", "ساعتی"],
      }),
    ],
  },
  {
    key: "iso-risk-register",
    title: "رجیستر ریسک و ایزو",
    description: "ثبت ریسکهای سازمانی، احتمال، شدت و برنامه کاهش ریسک.",
    classification: {
      sensitivityLevel: "INTERNAL",
      domainCategory: "QUALITY_ISO",
      aiIndexEnabled: true,
      aiContextNote:
        "«سطح ریسک» بر پایه ISO 31000 و از حاصلضرب احتمال در شدت محاسبه میشود.",
    },
    columns: [
      column("risk_code", "کد ریسک", "text", { required: true }),
      column("risk_title", "عنوان ریسک", "text", { required: true }),
      column("probability", "احتمال (۱-۵)", "number"),
      column("severity", "شدت (۱-۵)", "number"),
      column("risk_score", "سطح ریسک", "formula", {
        formula: "probability * severity",
        helpText: "احتمال × شدت",
      }),
      column("owner", "مالک ریسک", "text"),
      column("treatment", "برنامه کاهش ریسک", "textarea"),
      column("status", "وضعیت", "select", {
        options: ["شناسایی شده", "در حال کاهش", "قابل قبول", "بستهشده"],
      }),
    ],
  },
];

export function findTableTemplate(key: string): TableTemplate | undefined {
  return TABLE_TEMPLATES.find((t) => t.key === key);
}

export function templateColumnsSchema(template: TableTemplate) {
  return writeColumnsSchema(template.columns, template.classification);
}
