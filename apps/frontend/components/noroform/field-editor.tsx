"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { persianNumber } from "@/lib/noroform-format";
import {
  FIELD_TYPE_LABELS,
  FORM_FIELD_TYPES,
  type FormField,
  type FormFieldType,
} from "@/lib/noroform-api";

/**
 * Visual field editor for Tab 2: edit label/type/options, toggle `required`,
 * reorder up/down and delete. Purely controlled — the parent owns the state and
 * persists it via `PATCH /noroform/schemas/:id`.
 */
export function FieldEditor({
  fields,
  onChange,
  onMove,
  onRemove,
  onAdd,
}: {
  fields: FormField[];
  onChange: (index: number, patch: Partial<FormField>) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
}) {
  return (
    <Card className="win11-card border-zinc-200/80 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base font-black">
          طراحی فیلدها ({persianNumber(fields.length)})
        </CardTitle>
        <Button variant="outline" size="sm" onClick={onAdd}>
          <Plus className="size-4" />
          افزودن فیلد
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {fields.length === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">
            هنوز فیلدی اضافه نشده است. با «افزودن فیلد» شروع کنید.
          </p>
        ) : (
          fields.map((field, index) => (
            <FieldRow
              key={`${field.name}-${index}`}
              field={field}
              index={index}
              isFirst={index === 0}
              isLast={index === fields.length - 1}
              onChange={onChange}
              onMove={onMove}
              onRemove={onRemove}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

/** One editable field row: label / key / type / required / options + controls. */
function FieldRow({
  field,
  index,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: {
  field: FormField;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (index: number, patch: Partial<FormField>) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-zinc-200/60 bg-slate-50 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="tabular-nums">
            {persianNumber(index + 1)}
          </Badge>
          <span className="font-mono text-[11px] text-muted-foreground">
            <bdi dir="ltr">{field.name}</bdi>
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label="انتقال به بالا"
            disabled={isFirst}
            onClick={() => onMove(index, -1)}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="انتقال به پایین"
            disabled={isLast}
            onClick={() => onMove(index, 1)}
          >
            <ArrowDown className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="حذف فیلد" onClick={() => onRemove(index)}>
            <Trash2 className="size-4 text-destructive" />
          </Button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`fe-label-${index}`} className="text-[11px]">
            برچسب
          </Label>
          <Input
            id={`fe-label-${index}`}
            value={field.label}
            onChange={(e) => onChange(index, { label: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`fe-name-${index}`} className="text-[11px]">
            نام فنی (انگلیسی)
          </Label>
          <Input
            id={`fe-name-${index}`}
            value={field.name}
            dir="ltr"
            className="font-mono"
            onChange={(e) =>
              onChange(index, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })
            }
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`fe-type-${index}`} className="text-[11px]">
            نوع فیلد
          </Label>
          <select
            id={`fe-type-${index}`}
            value={field.type}
            onChange={(e) => onChange(index, { type: e.target.value as FormFieldType })}
            className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          >
            {FORM_FIELD_TYPES.map((type) => (
              <option key={type} value={type}>
                {FIELD_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col justify-end gap-1.5">
          <label htmlFor={`fe-required-${index}`} className="flex min-h-10 items-center gap-2 text-xs">
            <input
              id={`fe-required-${index}`}
              type="checkbox"
              checked={field.required}
              onChange={(e) => onChange(index, { required: e.target.checked })}
              className="size-4 accent-[#0b57d0]"
            />
            فیلد الزامی است
          </label>
        </div>
      </div>

      {field.type === "select" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`fe-options-${index}`} className="text-[11px]">
            گزینه‌ها (با کاما جدا کنید)
          </Label>
          <Input
            id={`fe-options-${index}`}
            value={(field.options ?? []).join("، ")}
            onChange={(e) =>
              onChange(index, {
                options: e.target.value
                  .split(/[،,]/)
                  .map((option) => option.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
      )}
    </div>
  );
}
