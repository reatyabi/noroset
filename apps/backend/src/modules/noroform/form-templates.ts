/**
 * NoroForm — four ready-to-use Iranian business form templates.
 *
 * Templates are pure `fields_schema` payloads: they materialize as ordinary
 * `noroform_schemas` rows (plus their auto-synced companion `norodata_tables`
 * entry), so no new tables/columns are required.
 */
import type { FormField } from "./form-fields";

export interface FormTemplate {
  key: string;
  title: string;
  description: string;
  fields: FormField[];
}

function field(
  name: string,
  label: string,
  type: FormField["type"],
  order: number,
  extra: Partial<FormField> = {},
): FormField {
  return { name, label, type, required: extra.required ?? false, order, ...extra };
}

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    key: "order-intake",
    title: "فرم ثبت سفارش",
    description: "پذیرش سفارش مشتری همراه با اقلام، مبلغ و اطلاعات تماس.",
    fields: [
      field("customer_name", "نام و نام خانوادگی مشتری", "text", 0, { required: true }),
      field("mobile", "شماره موبایل", "mobile_ir", 1, { required: true }),
      field("national_id", "کد ملی", "national_id", 2),
      field("order_date", "تاریخ سفارش", "jalali_date", 3, { required: true }),
      field("amount", "مبلغ کل (تومان)", "currency_irr", 4, { required: true, currencyUnit: "TOMAN" }),
      field("delivery_city", "استان و شهر تحویل", "province_city", 5),
      field("description", "شرح سفارش", "textarea", 6),
    ],
  },
  {
    key: "leave-mission",
    title: "فرم مرخصی و ماموریت",
    description: "درخواست مرخصی یا ماموریت پرسنل با نوع و بازه زمانی.",
    fields: [
      field("employee_name", "نام و نام خانوادگی پرسنل", "text", 0, { required: true }),
      field("national_id", "کد ملی", "national_id", 1, { required: true }),
      field("request_type", "نوع درخواست", "select", 2, {
        required: true,
        options: ["مرخصی استحقاقی", "مرخصی استعلاجی", "مرخصی بدون حقوق", "ماموریت"],
      }),
      field("start_date", "تاریخ شروع", "jalali_date", 3, { required: true }),
      field("days", "تعداد روز", "number", 4, { required: true }),
      field("mission_city", "استان و شهر مقصد", "province_city", 5),
      field("reason", "علت درخواست", "textarea", 6, { required: true }),
    ],
  },
  {
    key: "petty-cash-invoice",
    title: "فرم ثبت فاکتور تنخواه",
    description: "ثبت فاکتور هزینه‌های جاری با مبلغ و شماره شبا پرداخت.",
    fields: [
      field("requester_name", "نام درخواست‌کننده", "text", 0, { required: true }),
      field("invoice_date", "تاریخ فاکتور", "jalali_date", 1, { required: true }),
      field("amount", "مبلغ فاکتور (تومان)", "currency_irr", 2, { required: true, currencyUnit: "TOMAN" }),
      field("sheba", "شماره شبا پرداخت", "iban_sheba", 3, { required: true }),
      field("mobile", "شماره موبایل", "mobile_ir", 4),
      field("attachment", "تصویر فاکتور", "file", 5),
      field("description", "شرح هزینه", "textarea", 6),
    ],
  },
  {
    key: "complaint-nonconformity",
    title: "فرم ثبت شکایت / عدم انطباق",
    description: "ثبت شکایت مشتری یا گزارش عدم انطباق کیفیت با پیگیری تماس.",
    fields: [
      field("reporter_name", "نام گزارش‌دهنده", "text", 0, { required: true }),
      field("mobile", "شماره موبایل", "mobile_ir", 1, { required: true }),
      field("occurred_date", "تاریخ وقوع", "jalali_date", 2, { required: true }),
      field("severity", "شدت", "select", 3, { required: true, options: ["کم", "متوسط", "زیاد", "بحرانی"] }),
      field("branch_city", "استان و شهر شعبه", "province_city", 4),
      field("description", "شرح شکایت یا عدم انطباق", "textarea", 5, { required: true }),
      field("confirmed", "صحت اطلاعات را تأیید می‌کنم", "checkbox", 6, { required: true }),
    ],
  },
];

export function findFormTemplate(key: string): FormTemplate | undefined {
  return FORM_TEMPLATES.find((template) => template.key === key);
}
