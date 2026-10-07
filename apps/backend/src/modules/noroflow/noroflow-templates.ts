/**
 * NoroFlow — four canonical Persian entity-bound workflow templates
 * (Vertical Slice 6C).
 *
 * Each template is bound to a `NoroData` table's status column, so every stage
 * carries a `targetStatusValue` that the engine writes straight into
 * `norodata_records.data[entityStatusField]`. Zero new tables/columns — the
 * whole template is persisted into `noroflow_definitions.nodes_config` +
 * `sla_config`.
 */
import {
  DEFAULT_STAGE_SLA_HOURS,
  type DefinitionSlaConfig,
  type FlowStage,
  type StageAssigneeRole,
  type StageAssigneeType,
} from "./noroflow-schema";

export interface FlowTemplateStageInput {
  title: string;
  targetStatusValue: string;
  assigneeType: StageAssigneeType;
  assigneeRole?: StageAssigneeRole;
  slaHours: number;
  instructions?: string;
}

export interface FlowTemplate {
  key: string;
  title: string;
  description: string;
  /** Suggested Persian table name the template is designed against. */
  suggestedTableName: string;
  /** Suggested status column key on the bound table. */
  entityStatusField: string;
  entryStatusValue: string;
  rejectedStatusValue: string;
  completedStatusValue: string;
  stages: FlowTemplateStageInput[];
}

export const FLOW_TEMPLATES: FlowTemplate[] = [
  {
    key: "petty_cash_invoice",
    title: "تنخواه و فاکتور",
    description: "ثبت تنخواه، کنترل فاکتور و تسویه مالی با تایید سلسله‌مراتبی.",
    suggestedTableName: "تنخواه و فاکتور",
    entityStatusField: "status",
    entryStatusValue: "ثبت‌شده",
    rejectedStatusValue: "رد‌شده",
    completedStatusValue: "تسویه‌شده",
    stages: [
      {
        title: "تایید سرپرست واحد",
        targetStatusValue: "در انتظار تایید سرپرست",
        assigneeType: "ROLE",
        assigneeRole: "MEMBER",
        slaHours: 24,
        instructions: "مغایرت مبلغ فاکتور با سند تنخواه و پیوست‌ها بررسی شود.",
      },
      {
        title: "کنترل مالی",
        targetStatusValue: "در انتظار کنترل مالی",
        assigneeType: "ROLE",
        assigneeRole: "ADMIN",
        slaHours: 48,
        instructions: "صحت کد اقتصادی، مبلغ و شبا تامین‌کننده کنترل شود.",
      },
      {
        title: "تسویه و ثبت سند",
        targetStatusValue: "تسویه‌شده",
        assigneeType: "ROLE",
        assigneeRole: "ADMIN",
        slaHours: 72,
        instructions: "سند حسابداری صادر و وضعیت تنخواه بسته شود.",
      },
    ],
  },
  {
    key: "leave_mission",
    title: "مرخصی و ماموریت",
    description: "درخواست مرخصی یا ماموریت با تایید مدیر مستقیم و منابع انسانی.",
    suggestedTableName: "مرخصی و ماموریت",
    entityStatusField: "status",
    entryStatusValue: "ثبت‌شده",
    rejectedStatusValue: "رد‌شده",
    completedStatusValue: "تایید نهایی",
    stages: [
      {
        title: "تایید مدیر مستقیم",
        targetStatusValue: "تایید مدیر",
        assigneeType: "ROLE",
        assigneeRole: "MEMBER",
        slaHours: 12,
        instructions: "مانده مرخصی و تداخل با برنامه تیم بررسی شود.",
      },
      {
        title: "تایید منابع انسانی",
        targetStatusValue: "در انتظار منابع انسانی",
        assigneeType: "ROLE",
        assigneeRole: "ADMIN",
        slaHours: 24,
        instructions: "سهمیه قانونی و سابقه ماموریت‌های قبلی کنترل شود.",
      },
      {
        title: "ثبت نهایی در سامانه حضور",
        targetStatusValue: "تایید نهایی",
        assigneeType: "AI_AGENT",
        slaHours: 8,
        instructions: "کارتابل حضور و غیاب برای بازه درخواست به‌روزرسانی شود.",
      },
    ],
  },
  {
    key: "iso_capa",
    title: "اقدام اصلاحی ایزو (CAPA)",
    description: "ثبت عدم‌انطباق، ریشه‌یابی و اقدام اصلاحی با راستی‌آزمایی اثربخشی.",
    suggestedTableName: "اقدام اصلاحی ایزو",
    entityStatusField: "status",
    entryStatusValue: "عدم‌انطباق ثبت‌شده",
    rejectedStatusValue: "بسته‌شده بدون اقدام",
    completedStatusValue: "اثربخشی تاییدشده",
    stages: [
      {
        title: "ریشه‌یابی و تحلیل علت",
        targetStatusValue: "در حال ریشه‌یابی",
        assigneeType: "AI_AGENT",
        slaHours: 24,
        instructions: "علت ریشه‌ای با روش ۵ چرا یا استخوان ماهی پیشنهاد شود.",
      },
      {
        title: "تایید مسئول کیفیت",
        targetStatusValue: "در انتظار تایید کیفیت",
        assigneeType: "ROLE",
        assigneeRole: "ADMIN",
        slaHours: 48,
        instructions: "کفایت اقدام اصلاحی و مسئول اجرا تایید شود.",
      },
      {
        title: "راستی‌آزمایی اثربخشی",
        targetStatusValue: "اثربخشی تاییدشده",
        assigneeType: "ROLE",
        assigneeRole: "MEMBER",
        slaHours: 168,
        instructions: "پس از دوره پایش، اثربخشی اقدام مستند شود.",
      },
    ],
  },
  {
    key: "sales_proforma",
    title: "تایید پیش‌فاکتور فروش",
    description: "کنترل اعتبار مشتری، تایید قیمت و صدور پیش‌فاکتور فروش.",
    suggestedTableName: "پیش‌فاکتور فروش",
    entityStatusField: "status",
    entryStatusValue: "پیش‌نویس",
    rejectedStatusValue: "رد‌شده",
    completedStatusValue: "صادر‌شده",
    stages: [
      {
        title: "کنترل اعتبار مشتری",
        targetStatusValue: "در حال کنترل اعتبار",
        assigneeType: "AI_AGENT",
        slaHours: 6,
        instructions: "سابقه تسویه و سقف اعتبار مشتری ارزیابی شود.",
      },
      {
        title: "تایید قیمت و تخفیف",
        targetStatusValue: "در انتظار تایید مدیر فروش",
        assigneeType: "ROLE",
        assigneeRole: "ADMIN",
        slaHours: 24,
        instructions: "سقف تخفیف مجاز و حاشیه سود کنترل شود.",
      },
      {
        title: "صدور پیش‌فاکتور",
        targetStatusValue: "صادر‌شده",
        assigneeType: "ROLE",
        assigneeRole: "MEMBER",
        slaHours: 12,
        instructions: "پیش‌فاکتور نهایی برای مشتری ارسال شود.",
      },
    ],
  },
];

export function findFlowTemplate(key: string | null | undefined): FlowTemplate | null {
  if (!key) return null;
  return FLOW_TEMPLATES.find((template) => template.key === key) ?? null;
}

/** Builds ordered `FlowStage[]` for a template (stable `stage_1..n` keys). */
export function templateStages(template: FlowTemplate): FlowStage[] {
  return template.stages.map((stage, index) => ({
    id: `stage_${index + 1}`,
    order: index,
    title: stage.title,
    targetStatusValue: stage.targetStatusValue,
    assigneeType: stage.assigneeType,
    ...(stage.assigneeRole ? { assigneeRole: stage.assigneeRole } : {}),
    slaHours: stage.slaHours,
    ...(stage.instructions ? { instructions: stage.instructions } : {}),
  }));
}

/** Builds the entity binding + SLA defaults for a template. */
export function templateSlaConfig(
  template: FlowTemplate,
  linkedTableId: string | null,
): DefinitionSlaConfig {
  return {
    linkedTableId,
    entityStatusField: template.entityStatusField,
    entryStatusValue: template.entryStatusValue,
    rejectedStatusValue: template.rejectedStatusValue,
    completedStatusValue: template.completedStatusValue,
    defaultSlaHours: DEFAULT_STAGE_SLA_HOURS,
  };
}
