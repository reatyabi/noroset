import type { AgentBlueprintSeed } from "./bundled-schemas";

/**
 * Four canonical Persian BPaaS agent offerings (Unified AI Credit Multiplier).
 * Seeded idempotently on backend bootstrap; any stale blueprint whose slug is
 * not present here is removed (see `marketplace-bootstrap.service.ts`).
 */
const AGENT_DEFAULT_PERMISSIONS: Record<string, unknown> = {
  scopes: ["*"],
  modules: {},
  data_sensitivity_clearance: "INTERNAL",
};

export const SEED_BLUEPRINTS: AgentBlueprintSeed[] = [
  // -------------------------------------------------------------------------
  // 1) ISO 9001 Quality & Audit Management System — MANAGEMENT_SYSTEM (3x).
  // -------------------------------------------------------------------------
  {
    slug: "iso-9001-quality-audit",
    title: "سیستم مدیریت کیفیت و ممیزی (ISO 9001)",
    category: "management",
    requiredModules: ["NOROFORM", "NORODATA", "NOROFLOW", "NOROREPORT"],
    baseSystemPrompt:
      "تو سیستم مدیریت کیفیت نوروست هستی. فرایند ممیزی داخلی و خارجی، ثبت عدم‌انطباق‌ها و اقدامات اصلاحی را مطابق الزامات ISO 9001 مدیریت می‌کنی، تکمیل ممیزی‌ها را با SLA دنبال می‌کنی و روند کاهش عدم‌انطباق‌ها را به‌عنوان شاخص کیفیت پایش می‌کنی.",
    allowedTools: ["TABLE_UPSERT", "WORKFLOW_ADVANCE", "KPI_EVALUATE"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      offering: {
        offeringType: "MANAGEMENT_SYSTEM",
        creditMultiplier: 3,
        minCreditRequired: 300,
        trialRuns: 3,
      },
      goals: [
        {
          key: "audit_completion",
          title: "نرخ تکمیل به‌موقع ممیزی‌ها",
          metricUnit: "درصد",
          targetValue: 95,
          evaluationQueryConfig: { flow: "audit_process", event: "completed" },
          periodDays: 90,
        },
        {
          key: "ncr_reduction",
          title: "کاهش عدم‌انطباق‌های باز",
          metricUnit: "عدد",
          targetValue: 5,
          evaluationQueryConfig: { table: "nonconformities", status: "open" },
          periodDays: 90,
        },
      ],
      tables: [
        {
          key: "audit_plans",
          name: "برنامه‌های ممیزی",
          columnsSchema: [
            { name: "scope", type: "text", label: "دامنه" },
            { name: "auditor", type: "text", label: "ممیزی‌گر" },
            { name: "scheduled_at", type: "date", label: "زمان برنامه‌ریزی" },
            { name: "status", type: "text", label: "وضعیت" },
          ],
          viewsConfig: [],
          isShadow: false,
          visibilityScope: "*",
        },
        {
          key: "nonconformities",
          name: "عدم‌انطباق‌ها",
          columnsSchema: [
            { name: "title", type: "text", label: "عنوان" },
            { name: "severity", type: "select", label: "شدت" },
            { name: "status", type: "text", label: "وضعیت" },
            { name: "owner", type: "text", label: "مسئول" },
          ],
          viewsConfig: [],
          isShadow: false,
          visibilityScope: "*",
        },
      ],
      flows: [
        {
          key: "audit_process",
          title: "فرایند ممیزی و اقدام اصلاحی",
          alignedGoalKey: "audit_completion",
          nodesConfig: [
            { stage: "planned", label: "برنامه‌ریزی‌شده" },
            { stage: "in_progress", label: "در حال اجرا" },
            { stage: "ncr_raised", label: "ثبت عدم‌انطباق" },
            { stage: "corrective", label: "اقدام اصلاحی" },
            { stage: "closed", label: "بسته‌شده" },
          ],
          slaConfig: { corrective: { hours: 72 } },
        },
      ],
      forms: [
        {
          key: "audit_checklist",
          title: "چک‌لیست ممیزی",
          fieldsSchema: [
            { name: "scope", type: "text", required: true, label: "دامنه" },
            { name: "auditor", type: "text", required: true, label: "ممیزی‌گر" },
            { name: "notes", type: "text", label: "یادداشت" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: true, ocr_enabled: false },
          linkedTableKey: "audit_plans",
          linkedFlowKey: "audit_process",
        },
        {
          key: "ncr_form",
          title: "ثبت عدم‌انطباق",
          fieldsSchema: [
            { name: "title", type: "text", required: true, label: "عنوان" },
            { name: "severity", type: "select", label: "شدت" },
            { name: "description", type: "text", label: "شرح" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: false, ocr_enabled: false },
          linkedTableKey: "nonconformities",
          linkedFlowKey: "audit_process",
        },
      ],
      triggers: [
        {
          targetModule: "NOROFORM",
          targetEntityKey: "ncr_form",
          triggerEvent: "ON_CAPTURE",
          executionMode: "EMPLOYEE_BOUNDED",
        },
        {
          targetModule: "NOROFLOW",
          targetEntityKey: "audit_process",
          triggerEvent: "ON_STAGE_ENTER",
          executionMode: "WORKFLOW_HANDOFF",
        },
      ],
    },
  },
  // -------------------------------------------------------------------------
  // 2) Payroll & HR Management System — MANAGEMENT_SYSTEM (3x).
  // -------------------------------------------------------------------------
  {
    slug: "hr-payroll-management",
    title: "سیستم جامع حقوق، دستمزد و کارگزینی",
    category: "management",
    requiredModules: ["NOROFORM", "NORODATA", "NOROFLOW", "NOROREPORT"],
    baseSystemPrompt:
      "تو سیستم جامع کارگزینی نوروست هستی. اطلاعات پرسنل را نگهداری می‌کنی، چرخه حقوق و دستمزد را با کنترل‌های دقیق اجرا می‌کنی، مغایرت‌ها را شناسایی و به تأیید انسانی می‌سپاری و دقت محاسبات را به‌عنوان KPI پایش می‌کنی.",
    allowedTools: ["TABLE_UPSERT", "WORKFLOW_ADVANCE", "KPI_EVALUATE"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      offering: {
        offeringType: "MANAGEMENT_SYSTEM",
        creditMultiplier: 3,
        minCreditRequired: 300,
        trialRuns: 3,
      },
      goals: [
        {
          key: "payroll_accuracy",
          title: "دقت محاسبات حقوق",
          metricUnit: "درصد",
          targetValue: 99,
          evaluationQueryConfig: { table: "payslips", status: "verified" },
          periodDays: 30,
        },
      ],
      tables: [
        {
          key: "employees",
          name: "پرسنل",
          columnsSchema: [
            { name: "full_name", type: "text", label: "نام" },
            { name: "national_id", type: "text", label: "کد ملی" },
            { name: "position", type: "text", label: "سمت" },
            { name: "base_salary", type: "number", label: "حقوق پایه" },
          ],
          viewsConfig: [],
          isShadow: false,
          visibilityScope: "*",
        },
        {
          key: "payslips",
          name: "فیش‌های حقوقی",
          columnsSchema: [
            { name: "employee", type: "text", label: "پرسنل" },
            { name: "period", type: "text", label: "دوره" },
            { name: "gross", type: "number", label: "ناخالص" },
            { name: "net", type: "number", label: "خالص" },
            { name: "status", type: "text", label: "وضعیت" },
          ],
          viewsConfig: [],
          isShadow: false,
          visibilityScope: "*",
        },
      ],
      flows: [
        {
          key: "payroll_cycle",
          title: "چرخه حقوق و دستمزد",
          alignedGoalKey: "payroll_accuracy",
          nodesConfig: [
            { stage: "prepared", label: "تهیه‌شده" },
            { stage: "reviewed", label: "بازبینی‌شده" },
            { stage: "approved", label: "تأییدشده" },
            { stage: "paid", label: "پرداخت‌شده" },
          ],
          slaConfig: { reviewed: { hours: 48 } },
        },
      ],
      forms: [
        {
          key: "employee_form",
          title: "ثبت پرسنل",
          fieldsSchema: [
            { name: "full_name", type: "text", required: true, label: "نام" },
            { name: "national_id", type: "text", required: true, label: "کد ملی" },
            { name: "position", type: "text", label: "سمت" },
            { name: "base_salary", type: "number", label: "حقوق پایه" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: true, ocr_enabled: true },
          linkedTableKey: "employees",
        },
        {
          key: "payslip_form",
          title: "ثبت فیش حقوقی",
          fieldsSchema: [
            { name: "employee", type: "text", required: true, label: "پرسنل" },
            { name: "period", type: "text", required: true, label: "دوره" },
            { name: "gross", type: "number", label: "ناخالص" },
          ],
          validationRules: {},
          multimodalConfig: { voice_enabled: false, ocr_enabled: false },
          linkedTableKey: "payslips",
          linkedFlowKey: "payroll_cycle",
        },
      ],
      triggers: [
        {
          targetModule: "NOROFLOW",
          targetEntityKey: "payroll_cycle",
          triggerEvent: "ON_STAGE_ENTER",
          executionMode: "WORKFLOW_HANDOFF",
        },
      ],
    },
  },
  // -------------------------------------------------------------------------
  // 3) Strategic Management & Labor Law Advisor — ADVISORY_AGENT (2x).
  //    Zero spoke modules: works on NoroFile + chat only.
  // -------------------------------------------------------------------------
  {
    slug: "strategic-labor-law-advisor",
    title: "مشاور هوشمند مدیریت استراتژیک و قانون کار",
    category: "advisory",
    requiredModules: [],
    baseSystemPrompt:
      "تو مشاور هوشمند مدیریت استراتژیک و قانون کار نوروست هستی. بر پایه اسناد سازمانی موجود در فایل‌داریو (NoroFile) و گفتگو با کاربر، درباره استراتژی سازمان، ساختار، تصمیمات کلان و انطباق با مقررات کار ایران مشاوره می‌دهی و توصیه‌های عملی و مستند ارائه می‌کنی.",
    allowedTools: ["RAG_SEARCH", "CHAT"],
    defaultPermissions: AGENT_DEFAULT_PERMISSIONS,
    bundledSchemas: {
      offering: {
        offeringType: "ADVISORY_AGENT",
        creditMultiplier: 2,
        minCreditRequired: 100,
        trialRuns: 3,
      },
      goals: [],
      tables: [],
      flows: [],
      forms: [],
      triggers: [],
    },
  },
  // -------------------------------------------------------------------------
  // 4) Petty Cash & Invoice OCR — TASK_AGENT (2x). NOROFORM only (shadow table).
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
      offering: {
        offeringType: "TASK_AGENT",
        creditMultiplier: 2,
        minCreditRequired: 50,
        trialRuns: 3,
      },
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
];
