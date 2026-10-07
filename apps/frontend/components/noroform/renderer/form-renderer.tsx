"use client";

import { useEffect, useMemo } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormFieldRenderer } from "@/components/noroform/form-field-renderer";
import type {
  ConditionalRule,
  FieldOverrides,
  FormField,
  FormMultimodalConfig,
} from "@/lib/noroform-types";

export type FormValues = Record<string, string>;

const DRAFT_PREFIX = "noroform.draft.";

function draftKey(formId: string) {
  return `${DRAFT_PREFIX}${formId}`;
}

function isRuleSatisfied(rule: ConditionalRule, values: FormValues): boolean {
  const actual = values[rule.when.field] ?? "";
  const expected = rule.when.value;
  switch (rule.when.operator) {
    case "eq":
      return String(actual) === String(expected ?? "");
    case "neq":
      return String(actual) !== String(expected ?? "");
    case "contains":
      return String(actual).includes(String(expected ?? ""));
    case "is_empty":
      return String(actual).trim() === "";
    case "is_not_empty":
      return String(actual).trim() !== "";
    case "gt":
      return Number(actual) > Number(expected ?? 0);
    case "gte":
      return Number(actual) >= Number(expected ?? 0);
    case "lt":
      return Number(actual) < Number(expected ?? 0);
    case "lte":
      return Number(actual) <= Number(expected ?? 0);
    default:
      return false;
  }
}

/**
 * Evaluates which fields are hidden given current values, the form's
 * `conditionalLogic` and any field-level RBAC overrides. Exported so the
 * preview page can reuse the exact same logic.
 */
export function computeHiddenFields(
  rules: ConditionalRule[] | undefined,
  values: FormValues,
  overrides: FieldOverrides | undefined,
): Set<string> {
  const hidden = new Set<string>();
  for (const rule of rules ?? []) {
    if (!isRuleSatisfied(rule, values)) continue;
    for (const name of rule.then.show ?? []) hidden.delete(name);
    for (const name of rule.then.hide ?? []) hidden.add(name);
  }
  for (const [name, override] of Object.entries(overrides ?? {})) {
    if (override.state === "HIDDEN") hidden.add(name);
  }
  return hidden;
}

function buildSchema(fields: FormField[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields) {
    shape[field.name] = field.required
      ? z.string().min(1, `${field.label} الزامی است`)
      : z.string();
  }
  return z.object(shape);
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Dynamic form execution engine.
 *
 * - `react-hook-form` + `zodResolver` (schema generated from `fieldsSchema`).
 * - Conditional visibility re-evaluated on every keystroke (`watch`).
 * - Offline auto-save to `localStorage` keyed by form id (restored on mount).
 * - Optional `fieldOverrides` for NoroFlow field-level RBAC (`READONLY` /
 *   `HIDDEN` / `EDITABLE`).
 */
export function FormRenderer({
  formId,
  fields,
  config,
  fieldOverrides,
  onSubmit,
  disabled,
}: {
  formId: string;
  fields: FormField[];
  config?: FormMultimodalConfig;
  fieldOverrides?: FieldOverrides;
  onSubmit?: (values: FormValues) => void | Promise<void>;
  disabled?: boolean;
}) {
  const offlineAutoSave = config?.formSettings?.offlineAutoSave === true;
  const submitLabel = config?.formSettings?.submitLabel?.trim() || "ثبت";

  const initialValues = useMemo<FormValues>(() => {
    if (typeof window === "undefined") return {};
    if (!offlineAutoSave) return {};
    try {
      const raw = window.localStorage.getItem(draftKey(formId));
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const out: FormValues = {};
      for (const field of fields) {
        const value = parsed[field.name];
        out[field.name] = typeof value === "string" ? value : "";
      }
      return out;
    } catch {
      return {};
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, offlineAutoSave]);

  const schema = useMemo(() => buildSchema(fields), [fields]);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as unknown as Resolver<FormValues>,
    defaultValues: initialValues,
  });

  const values = form.watch();
  const hidden = useMemo(
    () => computeHiddenFields(config?.conditionalLogic, values, fieldOverrides),
    [config?.conditionalLogic, values, fieldOverrides],
  );

  // Offline auto-save: persist the draft on every change.
  useEffect(() => {
    if (!offlineAutoSave || typeof window === "undefined") return;
    window.localStorage.setItem(draftKey(formId), JSON.stringify(values));
  }, [offlineAutoSave, formId, values]);

  // Restore the draft when the browser reports it is back online (a convenience
  // so the user never loses an in-progress form after a network drop).
  useEffect(() => {
    if (!offlineAutoSave || typeof window === "undefined") return;
    if (!isOffline()) return;
    try {
      const raw = window.localStorage.getItem(draftKey(formId));
      if (!raw) return;
      form.reset(JSON.parse(raw) as FormValues);
    } catch {
      // Ignore malformed drafts.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineAutoSave, formId]);

  function handleSubmit() {
    return form.handleSubmit(async (raw) => {
      const payload: FormValues = {};
      for (const field of fields) {
        if (hidden.has(field.name)) continue;
        payload[field.name] = raw[field.name] ?? "";
      }
      if (offlineAutoSave && typeof window !== "undefined") {
        window.localStorage.removeItem(draftKey(formId));
      }
      await onSubmit?.(payload);
    })();
  }

  if (fields.length === 0) {
    return (
      <p className="text-sm leading-7 text-muted-foreground">این فرم هنوز فیلدی ندارد.</p>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      {fields.map((field) => {
        if (hidden.has(field.name)) return null;
        const override = fieldOverrides?.[field.name];
        const readOnly = override?.state === "READONLY" || disabled;
        return (
          <FormFieldRenderer
            key={field.name}
            field={field}
            value={values[field.name] ?? ""}
            onChange={(next) => form.setValue(field.name, next, { shouldDirty: true })}
            disabled={readOnly}
            idPrefix={`renderer-${formId.slice(0, 6)}`}
          />
        );
      })}
      <Button
        type="submit"
        loading={form.formState.isSubmitting}
        disabled={disabled}
        className="min-h-11"
      >
        <Send className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        {submitLabel}
      </Button>
    </form>
  );
}

