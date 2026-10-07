"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Eye, FileText, GripVertical, Pencil, Plus, Save, Send, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NoroFormHeader } from "@/components/noroform/noroform-header";
import { ApiError } from "@/lib/auth-client";
import {
  FIELD_TYPE_LABELS,
  FORM_FIELD_TYPES,
  publishFormSchema,
  updateFormSchema,
  type FormField,
  type FormFieldType,
  type NoroFormSchema,
} from "@/lib/noroform-api";
import { persianNumber } from "@/lib/noroform-format";
import type { ConditionalRule, FieldDataSourceType } from "@/lib/noroform-types";

function nextFieldName(fields: FormField[]): string {
  const used = new Set(fields.map((f) => f.name));
  let index = fields.length + 1;
  while (used.has(`f${index}`)) index += 1;
  return `f${index}`;
}

const CONDITIONAL_OPERATOR_LABELS: Record<string, string> = {
  eq: "برابر",
  neq: "نابرابر",
  gt: "بزرگ‌تر از",
  gte: "بزرگ‌تر یا مساوی",
  lt: "کوچک‌تر از",
  lte: "کوچک‌تر یا مساوی",
  contains: "شامل",
  is_empty: "خالی",
  is_not_empty: "خالی نباشد",
};

/**
 * Enterprise Drag-and-Drop form builder — the NoroForm design surface
 * (`/form/builder/[id]`).
 *
 * - Module header (`NoroFormHeader`, background-less): the inline-editable
 *   "عنوان فرم" on the right and the action buttons on the left
 *   (left→right: انتشار / پیش‌نمایش / ذخیره).
 * - Toolbox (`win11-card`) lists the field palette; clicking adds a field.
 * - Canvas (`win11-card`) is a sortable DnD list (@dnd-kit) for reordering.
 * - Properties sidebar edits validation, data source and conditional visibility.
 *
 * It returns a fragment and relies on the module surface (`MicaWindow`, a
 * `flex flex-col gap-5`) to stack its sections without an outer card boundary.
 */
export function FormBuilder({
  schema,
  onUpdated,
  onPreview,
}: {
  schema: NoroFormSchema;
  onUpdated: (schema: NoroFormSchema) => void;
  /** Opens the live preview modal with the current (unsaved) draft. */
  onPreview?: (draft: NoroFormSchema) => void;
}) {
  const [fields, setFields] = useState<FormField[]>(() => [...schema.fieldsSchema]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [formType, setFormType] = useState<"INTERNAL" | "EXTERNAL_PUBLIC">(schema.formType);
  const [submitLabel, setSubmitLabel] = useState<string>(
    schema.multimodalConfig.formSettings?.submitLabel ?? "",
  );
  const [successMessage, setSuccessMessage] = useState<string>(
    schema.multimodalConfig.formSettings?.successMessage ?? "",
  );
  const [offlineAutoSave, setOfflineAutoSave] = useState<boolean>(
    schema.multimodalConfig.formSettings?.offlineAutoSave === true,
  );
  const [conditionalLogic, setConditionalLogic] = useState<ConditionalRule[]>(
    schema.multimodalConfig.conditionalLogic ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Inline-editable "عنوان فرم" shown in the module header (start side). */
  const [title, setTitle] = useState<string>(schema.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState<string>(schema.title);
  const [savingTitle, setSavingTitle] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selected = useMemo(
    () => fields.find((f) => f.name === selectedName) ?? null,
    [fields, selectedName],
  );

  function addField(type: FormFieldType) {
    const field: FormField = {
      name: nextFieldName(fields),
      label: FIELD_TYPE_LABELS[type],
      type,
      required: false,
      order: fields.length,
    };
    if (type === "select") field.options = [];
    setFields((prev) => [...prev, field]);
    setSelectedName(field.name);
  }

  function updateField(name: string, patch: Partial<FormField>) {
    setFields((prev) => prev.map((f) => (f.name === name ? { ...f, ...patch } : f)));
  }

  function removeField(name: string) {
    setFields((prev) => prev.filter((f) => f.name !== name));
    setConditionalLogic((prev) =>
      prev
        .map((rule) => ({
          ...rule,
          then: {
            ...rule.then,
            ...(rule.then.show ? { show: rule.then.show.filter((n) => n !== name) } : {}),
            ...(rule.then.hide ? { hide: rule.then.hide.filter((n) => n !== name) } : {}),
          },
        }))
        .filter((rule) => rule.when.field !== name),
    );
    if (selectedName === name) setSelectedName(null);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setFields((prev) => {
      const oldIndex = prev.findIndex((f) => f.name === active.id);
      const newIndex = prev.findIndex((f) => f.name === over.id);
      return arrayMove(prev, oldIndex, newIndex).map((f, i) => ({ ...f, order: i }));
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateFormSchema(schema.id, {
        fieldsSchema: fields,
        multimodalConfig: {
          formType,
          formSettings: { submitLabel, successMessage, offlineAutoSave },
          conditionalLogic,
        },
      });
      setTitle(updated.title);
      onUpdated(updated);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیرهٔ فرم با خطا روبه‌رو شد.");
    } finally {
      setSaving(false);
    }
  }

  /** Enter inline-edit mode for the "عنوان فرم" in the module header. */
  function startTitleEdit() {
    setTitleDraft(title);
    setEditingTitle(true);
  }

  /** Persist the inline title edit (Enter / blur); Escape cancels. */
  async function commitTitle() {
    const next = titleDraft.trim();
    setEditingTitle(false);
    if (!next || next === title) return;
    setSavingTitle(true);
    setError(null);
    try {
      const updated = await updateFormSchema(schema.id, { title: next });
      setTitle(updated.title);
      onUpdated(updated);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیرهٔ عنوان فرم با خطا روبه‌رو شد.");
    } finally {
      setSavingTitle(false);
    }
  }

  /** DRAFT → PUBLISHED; derives the public slug for `EXTERNAL_PUBLIC` forms. */
  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      const result = await publishFormSchema(schema.id);
      onUpdated({
        ...schema,
        title,
        status: "PUBLISHED",
        publicSlug: result.publicSlug ?? schema.publicSlug,
        publicUrl: result.publicUrl ?? schema.publicUrl,
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "انتشار فرم با خطا روبه‌رو شد.");
    } finally {
      setPublishing(false);
    }
  }

  /** Hand the in-editor (unsaved) draft to the page-level preview modal. */
  function preview() {
    onPreview?.({
      ...schema,
      fieldsSchema: fields,
      formType,
      multimodalConfig: {
        ...schema.multimodalConfig,
        formType,
        formSettings: { submitLabel, successMessage, offlineAutoSave },
        conditionalLogic,
      },
    });
  }

  return (
    /*
     * The builder renders into the module's fluid surface (`MicaWindow`), which
     * is already a `flex flex-col gap-5`. Returning a fragment lets the
     * background-less module header and the 3-column canvas stack directly on
     * that surface without adding an outer card boundary (DS §DS-07).
     */
    <>
      {error && (
        <div
          className="rounded-lg border-s-4 border-s-rose-600 bg-rose-500/15 p-4 text-rose-950 dark:bg-rose-500/20 dark:text-rose-100"
          aria-live="assertive"
        >
          <p className="text-sm leading-7">{error}</p>
        </div>
      )}

      {/* Module header — background-less, two sections (title | actions). */}
      <NoroFormHeader
        title={
          editingTitle ? (
            <Input
              autoFocus
              aria-label="عنوان فرم"
              value={titleDraft}
              disabled={savingTitle}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitTitle();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingTitle(false);
                }
              }}
              className="h-9 w-full max-w-md text-lg font-black"
            />
          ) : (
            <button
              type="button"
              onClick={startTitleEdit}
              title="ویرایش عنوان فرم"
              aria-label="ویرایش عنوان فرم"
              className="group flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-start transition-colors hover:bg-slate-100/70 dark:hover:bg-zinc-800/70"
            >
              <FileText className="size-5 text-purple-600" aria-hidden="true" />
              <span className="truncate">{title}</span>
              <Pencil
                className="size-4 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"
                aria-hidden="true"
              />
            </button>
          )
        }
        subtitle={
          <Badge
            variant="secondary"
            className={
              schema.status === "PUBLISHED"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }
          >
            {schema.status === "PUBLISHED" ? "منتشرشده" : "پیش‌نویس"}
          </Badge>
        }
        actions={
          /* DOM order == visual left→right: انتشار، پیش‌نمایش، ذخیره */
          <>
            <Button
              className="bg-[#0b57d0] text-white hover:bg-[#0842a0] dark:bg-blue-500 dark:text-zinc-950"
              size="sm"
              loading={publishing}
              disabled={schema.status === "PUBLISHED"}
              onClick={() => void publish()}
            >
              <Send className="size-4" aria-hidden="true" />
              انتشار
            </Button>
            <Button variant="secondary" size="sm" disabled={!onPreview} onClick={preview}>
              <Eye className="size-4" aria-hidden="true" />
              پیش‌نمایش
            </Button>
            <Button variant="secondary" size="sm" loading={saving} onClick={() => void save()}>
              <Save className="size-4" aria-hidden="true" />
              ذخیره
            </Button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,18rem)]">
      {/* Toolbox */}
      <Card className="win11-card h-fit border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-base font-black">جعبه‌ابزار فیلدها</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {FORM_FIELD_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => addField(type)}
              className="flex items-center justify-between rounded-lg border border-zinc-200/60 bg-slate-50 px-3 py-2 text-start text-sm transition-colors hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800"
            >
              <span>{FIELD_TYPE_LABELS[type]}</span>
              <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
        </CardContent>
      </Card>

      {/* Canvas */}
      <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <CardHeader>
          <CardTitle className="text-base font-black">
            بوم طراحی ({persianNumber(fields.length)} فیلد)
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {fields.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-muted-foreground dark:border-zinc-700">
              فیلدی برای نمایش وجود ندارد. از جعبه‌ابزار یک فیلد اضافه کنید.
            </p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext
                items={fields.map((f) => f.name)}
                strategy={verticalListSortingStrategy}
              >
                <div className="flex flex-col gap-2">
                  {fields.map((field) => (
                    <SortableFieldCard
                      key={field.name}
                      field={field}
                      selected={field.name === selectedName}
                      onSelect={() => setSelectedName(field.name)}
                      onRemove={() => removeField(field.name)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </CardContent>
      </Card>

      {/* Properties / settings */}
      <PropertiesPanel
        field={selected}
        fields={fields}
        conditionalLogic={conditionalLogic}
        formType={formType}
        submitLabel={submitLabel}
        successMessage={successMessage}
        offlineAutoSave={offlineAutoSave}
        onChangeField={updateField}
        onRemoveField={removeField}
        onChangeConditionalLogic={setConditionalLogic}
        onChangeFormType={setFormType}
        onChangeSubmitLabel={setSubmitLabel}
        onChangeSuccessMessage={setSuccessMessage}
        onChangeOfflineAutoSave={setOfflineAutoSave}
      />
      </div>
    </>
  );
}

/** One draggable field row inside the sortable canvas. */
function SortableFieldCard({
  field,
  selected,
  onSelect,
  onRemove,
}: {
  field: FormField;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: field.name,
  });

  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={
        "flex items-center gap-2 rounded-lg border p-2.5 transition-colors " +
        (isDragging ? "opacity-50 " : "") +
        (selected
          ? "border-[#0b57d0]/50 bg-[#0b57d0]/10 dark:border-blue-500/40 dark:bg-blue-500/10"
          : "border-zinc-200/60 bg-slate-50 hover:bg-slate-100 dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:hover:bg-zinc-800")
      }
    >
      <button
        type="button"
        className="cursor-grab touch-none text-muted-foreground"
        aria-label="جابجایی فیلد"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {field.label}
          {field.required ? <span className="text-rose-600"> *</span> : null}
        </span>
        <span className="flex items-center gap-1.5">
          <Badge variant="secondary">{FIELD_TYPE_LABELS[field.type]}</Badge>
          <span className="font-mono text-[11px] text-muted-foreground">
            <bdi dir="ltr">{field.name}</bdi>
          </span>
        </span>
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-label="حذف فیلد"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
      >
        <Trash2 className="size-4 text-destructive" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Sidebar: selected-field properties + form-level settings. */
function PropertiesPanel({
  field,
  fields,
  conditionalLogic,
  formType,
  submitLabel,
  successMessage,
  offlineAutoSave,
  onChangeField,
  onRemoveField,
  onChangeConditionalLogic,
  onChangeFormType,
  onChangeSubmitLabel,
  onChangeSuccessMessage,
  onChangeOfflineAutoSave,
}: {
  field: FormField | null;
  fields: FormField[];
  conditionalLogic: ConditionalRule[];
  formType: "INTERNAL" | "EXTERNAL_PUBLIC";
  submitLabel: string;
  successMessage: string;
  offlineAutoSave: boolean;
  onChangeField: (name: string, patch: Partial<FormField>) => void;
  onRemoveField: (name: string) => void;
  onChangeConditionalLogic: (rules: ConditionalRule[]) => void;
  onChangeFormType: (v: "INTERNAL" | "EXTERNAL_PUBLIC") => void;
  onChangeSubmitLabel: (v: string) => void;
  onChangeSuccessMessage: (v: string) => void;
  onChangeOfflineAutoSave: (v: boolean) => void;
}) {
  return (
    <Card className="win11-card h-fit border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader>
        <CardTitle className="text-base font-black">ویژگی‌ها و تنظیمات</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {field ? (
          <FieldProperties
            field={field}
            fields={fields}
            conditionalLogic={conditionalLogic}
            onChange={onChangeField}
            onRemove={onRemoveField}
            onChangeConditionalLogic={onChangeConditionalLogic}
          />
        ) : (
          <p className="rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-muted-foreground dark:border-zinc-700">
            یک فیلد را از بوم انتخاب کنید تا ویژگی‌های آن را ویرایش کنید.
          </p>
        )}

        <div className="border-t border-zinc-200/70 pt-4 dark:border-zinc-800">
          <p className="mb-3 text-xs font-bold text-zinc-500 dark:text-zinc-400">تنظیمات فرم</p>
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-1.5">
              <Label className="text-[11px]">نوع فرم</Label>
              <select
                value={formType}
                onChange={(e) => onChangeFormType(e.target.value as "INTERNAL" | "EXTERNAL_PUBLIC")}
                className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="INTERNAL">داخلی (نیازمند ورود)</option>
                <option value="EXTERNAL_PUBLIC">عمومی خارجی (لینک عمومی)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-[11px]">متن دکمه ثبت</Label>
              <Input
                value={submitLabel}
                onChange={(e) => onChangeSubmitLabel(e.target.value)}
                placeholder="ثبت"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-[11px]">پیام موفقیت</Label>
              <Input
                value={successMessage}
                onChange={(e) => onChangeSuccessMessage(e.target.value)}
                placeholder="درخواست شما ثبت شد."
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={offlineAutoSave}
                onChange={(e) => onChangeOfflineAutoSave(e.target.checked)}
                className="size-4 accent-[#0b57d0]"
              />
              ذخیره خودکار آفلاین (localStorage)
            </label>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** Selected-field editor: validation, data source and conditional visibility. */
function FieldProperties({
  field,
  fields,
  conditionalLogic,
  onChange,
  onRemove,
  onChangeConditionalLogic,
}: {
  field: FormField;
  fields: FormField[];
  conditionalLogic: ConditionalRule[];
  onChange: (name: string, patch: Partial<FormField>) => void;
  onRemove: (name: string) => void;
  onChangeConditionalLogic: (rules: ConditionalRule[]) => void;
}) {
  const otherFields = fields.filter((f) => f.name !== field.name);

  const ruleIndex = conditionalLogic.findIndex(
    (r) =>
      (r.then.show ?? []).includes(field.name) || (r.then.hide ?? []).includes(field.name),
  );
  const rule = ruleIndex >= 0 ? conditionalLogic[ruleIndex] : null;
  const conditionalEnabled = rule !== null;
  const action: "show" | "hide" =
    rule && (rule.then.show ?? []).includes(field.name) ? "show" : "hide";
  const triggerField = rule?.when.field ?? otherFields[0]?.name ?? "";
  const operator = rule?.when.operator ?? "eq";
  const triggerValue = rule?.when.value !== undefined ? String(rule.when.value) : "";

  function upsertRule(next: ConditionalRule) {
    const copy = [...conditionalLogic];
    if (ruleIndex >= 0) copy[ruleIndex] = next;
    else copy.push(next);
    onChangeConditionalLogic(copy);
  }

  function toggleConditional(enabled: boolean) {
    if (!enabled) {
      if (ruleIndex >= 0) {
        const copy = [...conditionalLogic];
        copy.splice(ruleIndex, 1);
        onChangeConditionalLogic(copy);
      }
      return;
    }
    upsertRule({ when: { field: triggerField, operator: "eq", value: "" }, then: { show: [field.name] } });
  }

  function updateConditional(patch: {
    triggerField?: string;
    operator?: string;
    value?: string;
    action?: "show" | "hide";
  }) {
    const next: ConditionalRule = {
      when: {
        field: patch.triggerField ?? triggerField,
        operator: (patch.operator ?? operator) as ConditionalRule["when"]["operator"],
        ...(patch.value !== undefined && patch.value !== "" ? { value: patch.value } : {}),
      },
      then: { [patch.action ?? action]: [field.name] },
    };
    upsertRule(next);
  }

  const isNumeric = field.type === "number" || field.type === "currency_irr";
  const isText = field.type === "text" || field.type === "textarea";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label className="text-[11px]">برچسب</Label>
        <Input value={field.label} onChange={(e) => onChange(field.name, { label: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label className="text-[11px]">نام فنی (انگلیسی)</Label>
        <Input
          value={field.name}
          dir="ltr"
          className="font-mono"
          onChange={(e) =>
            onChange(field.name, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })
          }
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label className="text-[11px]">نوع فیلد</Label>
        <select
          value={field.type}
          onChange={(e) => onChange(field.name, { type: e.target.value as FormFieldType })}
          className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
        >
          {FORM_FIELD_TYPES.map((t) => (
            <option key={t} value={t}>
              {FIELD_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={field.required}
          onChange={(e) => onChange(field.name, { required: e.target.checked })}
          className="size-4 accent-[#0b57d0]"
        />
        فیلد الزامی است
      </label>
      <div className="flex flex-col gap-1.5">
        <Label className="text-[11px]">راهنما (helpText)</Label>
        <Input
          value={field.helpText ?? ""}
          onChange={(e) => onChange(field.name, { helpText: e.target.value })}
        />
      </div>

      {field.type === "select" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px]">گزینه‌ها (با کاما)</Label>
            <Input
              value={(field.options ?? []).join("، ")}
              onChange={(e) =>
                onChange(field.name, {
                  options: e.target.value
                    .split(/[،,]/)
                    .map((o) => o.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px]">منبع داده</Label>
            <select
              value={field.dataSource?.type ?? "STATIC"}
              onChange={(e) =>
                onChange(field.name, { dataSource: { type: e.target.value as FieldDataSourceType } })
              }
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="STATIC">ایستا (گزینه‌های دستی)</option>
              <option value="INTERNAL_NORODATA_REF">ارجاع به NoroData</option>
              <option value="EXTERNAL_NOROLINK_REF">ارجاع به NoroLink</option>
            </select>
          </div>
          {field.dataSource?.type && field.dataSource.type !== "STATIC" && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-[11px]">شناسه مرجع</Label>
              <Input
                value={field.dataSource.refId ?? ""}
                dir="ltr"
                className="font-mono"
                onChange={(e) =>
                  onChange(field.name, {
                    dataSource: { type: field.dataSource?.type ?? "STATIC", refId: e.target.value },
                  })
                }
              />
            </div>
          )}
        </>
      )}

      {isNumeric && (
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px]">حداقل</Label>
            <Input
              type="number"
              inputMode="numeric"
              dir="ltr"
              value={field.validation?.min?.toString() ?? ""}
              onChange={(e) =>
                onChange(field.name, {
                  validation: { ...field.validation, min: Number(e.target.value) || undefined },
                })
              }
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px]">حداکثر</Label>
            <Input
              type="number"
              inputMode="numeric"
              dir="ltr"
              value={field.validation?.max?.toString() ?? ""}
              onChange={(e) =>
                onChange(field.name, {
                  validation: { ...field.validation, max: Number(e.target.value) || undefined },
                })
              }
            />
          </div>
        </div>
      )}

      {isText && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-[11px]">الگوی اعتبارسنجی (regex)</Label>
          <Input
            value={field.validation?.regex ?? ""}
            dir="ltr"
            className="font-mono"
            onChange={(e) =>
              onChange(field.name, {
                validation: { ...field.validation, regex: e.target.value || undefined },
              })
            }
          />
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={conditionalEnabled}
            onChange={(e) => toggleConditional(e.target.checked)}
            className="size-4 accent-[#0b57d0]"
          />
          نمایش شرطی این فیلد
        </label>
        {conditionalEnabled && (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-2">
              <select
                value={triggerField}
                onChange={(e) => updateConditional({ triggerField: e.target.value })}
                className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {otherFields.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.label}
                  </option>
                ))}
              </select>
              <select
                value={operator}
                onChange={(e) => updateConditional({ operator: e.target.value })}
                className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {Object.entries(CONDITIONAL_OPERATOR_LABELS).map(([op, label]) => (
                  <option key={op} value={op}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={triggerValue}
                onChange={(e) => updateConditional({ value: e.target.value })}
                placeholder="مقدار"
              />
              <select
                value={action}
                onChange={(e) => updateConditional({ action: e.target.value as "show" | "hide" })}
                className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="show">نمایش هنگام برقراری</option>
                <option value="hide">پنهان هنگام برقراری</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <Button variant="outline" size="sm" onClick={() => onRemove(field.name)}>
        <Trash2 className="size-4 text-destructive" aria-hidden="true" />
        حذف فیلد
      </Button>
    </div>
  );
}


