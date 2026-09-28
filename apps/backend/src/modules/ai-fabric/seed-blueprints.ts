import type { AgentBlueprintSeed } from "./bundled-schemas";

/**
 * Three realistic Persian BPaaS agent blueprints. Seeded idempotently on
 * backend bootstrap (see `marketplace-bootstrap.service.ts`).
 */
const AGENT_DEFAULT_PERMISSIONS: Record<string, unknown> = {
  scopes: ["*"],
  modules: {},
  data_sensitivity_clearance: "INTERNAL",
};

export const SEED_BLUEPRINTS: AgentBlueprintSeed[] = [
  // -------------------------------------------------------------------------
  // 1) Petty Cash & Invoice OCR — NOROFORM only (shadow NoroData table).
  // -------------------------------------------------------------------------
  {
    slug: "petty-cash-ocr",
    title: "ایجنت تنخواه‌گردانی و اسکن فاکتور",
    category: "finance",
    requiredModules: ["NOROFORM"],
    baseSystemPrompt:
      "تو ایجنت تنخواه‌گردانی نوروست هستی. فاکتورها و هزینه‌های خرد را از تصویر یا متن دریافت می‌کنی، مبلغ، فروشنده، دسته‌بندی و تاریخ را استخراج و ثبت می‌کنی و در صورت ناخوانا بودن مدرک از کاربر تأیید می‌گیری.",
    allowedTools: ["OCR", "TABLE_UPSERT"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      goals: [],
      tables: [
        {
          key: "expenses",
          name: "تنخواه و فاکتورها",
          columnsSchema: [
            { name: "amount", type: "number", label: "مبلغ (تومان)" },
            { name: "category", type: "text", label: "دسته‌بندی" },
            { name: "vendor", type: "text", label: "فروشنده" },
            { name: "date", type: "date", label: "تاریخ" },
            { name: "invoice_image", type: "image", label: "تصویر فاکتور" },
          ],
          viewsConfig: [],
          isShadow: true,
          visibilityScope: "*",
        },
      ],
      flows: [],
      forms: [
        {
          key: "expense_form",
          title: "ثبت هزینه و فاکتور",
          fieldsSchema: [
            { name: "amount", type: "number", required: true, label: "مبلغ" },
            { name: "category", type: "select", label: "دسته‌بندی" },
            { name: "vendor", type: "text", label: "فروشنده" },
            { name: "date", type: "date", label: "تاریخ" },
            { name: "invoice_image", type: "image", label: "تصویر فاکتور" },
          ],
          validationRules: { amount: { min: 0 } },
          multimodalConfig: { voice_enabled: false, ocr_enabled: true },
          linkedTableKey: "expenses",
        },
      ],
      triggers: [
        {
          targetModule: "NOROFORM",
          targetEntityKey: "expense_form",
          triggerEvent: "ON_CAPTURE",
          executionMode: "EMPLOYEE_BOUNDED",
        },
      ],
    },
  },
  {
    slug: "sales-lead-followup",
    title: "ایجنت لید فروش و پیگیری",
    category: "sales",
    requiredModules: ["NOROFORM", "NORODATA", "NOROFLOW", "NOROREPORT"],
    baseSystemPrompt:
      "تو ایجنت لید فروش نوروست هستی. لیدهای ورودی را ثبت و اولویت‌بندی می‌کنی، مراحل پیگیری را در گردش‌کار پیش می‌بری، SLA پاسخ‌گویی را پایش می‌کنی و نرخ تبدیل را گزارش می‌دهی.",
    allowedTools: ["TABLE_UPSERT", "WORKFLOW_ADVANCE", "KPI_EVALUATE"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      goals: [
        {
          key: "conversion_rate",
          title: "نرخ تبدیل لید به مشتری",
          metricUnit: "درصد",
          targetValue: 25,
          evaluationQueryConfig: { table: "leads", status: "converted" },
          periodDays: 90,
        },
      ],
      tables: [
        {
          key: "leads",
          name: "لیدهای فروش",
          columnsSchema: [
            { name: "company", type: "text", label: "شرکت" },
            { name: "contact", type: "text", label: "تماس" },
            { name: "value", type: "number", label: "ارزش تخمینی" },
            { name: "stage", type: "text", label: "مرحله" },
          ],
          viewsConfig: [],
          isShadow: false,
          visibilityScope: "*",
        },
      ],
      flows: [
        {
          key: "lead_followup",
          title: "پیگیری لید فروش",
          alignedGoalKey: "conversion_rate",
          nodesConfig: [
            { stage: "new", label: "لید جدید" },
            { stage: "contacted", label: "تماس گرفته‌شده" },
            { stage: "qualified", label: "واجد شرایط" },
            { stage: "converted", label: "تبدیل به مشتری" },
          ],
          slaConfig: { new: { hours: 4 }, qualified: { hours: 24 } },
        },
      ],
      forms: [
        {
          key: "lead_form",
          title: "ثبت لید فروش",
          fieldsSchema: [
            { name: "company", type: "text", required: true, label: "شرکت" },
            { name: "contact", type: "text", required: true, label: "تماس" },
            { name: "value", type: "number", label: "ارزش تخمینی" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: true, ocr_enabled: false },
          linkedTableKey: "leads",
          linkedFlowKey: "lead_followup",
        },
      ],
      triggers: [
        {
          targetModule: "NOROFORM",
          targetEntityKey: "lead_form",
          triggerEvent: "ON_CAPTURE",
          executionMode: "EMPLOYEE_BOUNDED",
        },
        {
          targetModule: "NOROFLOW",
          targetEntityKey: "lead_followup",
          triggerEvent: "ON_STAGE_ENTER",
          executionMode: "WORKFLOW_HANDOFF",
        },
      ],
    },
  },
  {
    slug: "hr-onboarding-sla",
    title: "ایجنت جذب نیرو و SLA",
    category: "hr",
    requiredModules: ["NOROFORM", "NOROFLOW", "NOROREPORT"],
    baseSystemPrompt:
      "تو ایجنت جذب نیرو نوروست هستی. درخواست استخدام را دریافت می‌کنی، مراحل جذب و ورود نیرو را با SLA پیگیری می‌کنی و میانگین زمان جذب را به‌عنوان KPI پایش و در صورت انحراف هشدار می‌دهی.",
    allowedTools: ["WORKFLOW_ADVANCE", "KPI_EVALUATE"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      goals: [
        {
          key: "time_to_hire",
          title: "میانگین زمان جذب نیرو",
          metricUnit: "روز",
          targetValue: 14,
          evaluationQueryConfig: { flow: "onboarding", event: "completed" },
          periodDays: 90,
        },
      ],
      tables: [],
      flows: [
        {
          key: "onboarding",
          title: "فرایند جذب و ورود نیرو",
          alignedGoalKey: "time_to_hire",
          nodesConfig: [
            { stage: "request", label: "درخواست استخدام" },
            { stage: "screening", label: "غربالگری" },
            { stage: "interview", label: "مصاحبه" },
            { stage: "offer", label: "ارسال پیشنهاد" },
            { stage: "onboarded", label: "ورود به سازمان" },
          ],
          slaConfig: { screening: { hours: 48 }, offer: { hours: 72 } },
        },
      ],
      forms: [
        {
          key: "req_form",
          title: "درخواست استخدام",
          fieldsSchema: [
            { name: "role", type: "text", required: true, label: "عنوان شغلی" },
            { name: "department", type: "text", label: "واحد" },
            { name: "priority", type: "select", label: "اولویت" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: true, ocr_enabled: false },
          linkedFlowKey: "onboarding",
        },
      ],
      triggers: [
        {
          targetModule: "NOROFLOW",
          targetEntityKey: "onboarding",
          triggerEvent: "ON_STAGE_ENTER",
          executionMode: "WORKFLOW_HANDOFF",
        },
        {
          targetModule: "NOROREPORT",
          targetEntityKey: "time_to_hire",
          triggerEvent: "ON_KPI_DRIFT",
          executionMode: "EMPLOYEE_BOUNDED",
        },
      ],
    },
  },
];
