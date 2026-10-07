"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { ShabaInput } from "@/components/ui/bank-input";
import {
  CitySelector,
  CitySelectorCity,
  CitySelectorProvince,
} from "@/components/ui/city-selector";
import { DatePicker } from "@/components/ui/date-picker";
import { FileUploader } from "@/components/ui/file-uploader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MobileNumberInput } from "@/components/ui/mobile-number-input";
import { NationalIdInput } from "@/components/ui/national-id-input";
import { Textarea } from "@/components/ui/textarea";
import { detectIranianBankBySheba, tomanWords } from "@/lib/noroform-format";
import type { FormField } from "@/lib/noroform-api";
import {
  persianProvinces,
  type PersianCity,
  type PersianProvince,
} from "@/lib/persian-provinces";


/**
 * Renders one NoroForm field with the correct PersianLabs UI primitive for its
 * type — including every Iranian native business field. Shared by the workspace
 * Studio (Tab 1) and the zero-auth `n8l` public form card, so it MUST NOT import
 * anything from `app/(workspace)` or auth/session providers.
 */
export function FormFieldRenderer({
  field,
  value,
  onChange,
  disabled,
  idPrefix = "nf",
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const id = `${idPrefix}-${field.name}`;
  const isBoolean = field.type === "checkbox";

  const control = (() => {
    switch (field.type) {
      case "textarea":
        return (
          <Textarea
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required={field.required}
            disabled={disabled}
            placeholder={field.placeholder}
            className="min-h-24"
          />
        );
      case "number":
        return (
          <Input
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required={field.required}
            disabled={disabled}
            inputMode="numeric"
            dir="ltr"
            className="tabular-nums"
          />
        );
      case "checkbox":
        return (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id={id}
              type="checkbox"
              checked={value === "true"}
              onChange={(e) => onChange(e.target.checked ? "true" : "")}
              disabled={disabled}
              className="size-4 accent-[#0b57d0]"
            />
            <span>{field.placeholder ?? "بله"}</span>
          </label>
        );
      case "select":
        return (
          <select
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required={field.required}
            disabled={disabled}
            className="min-h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          >
            <option value="">— انتخاب کنید —</option>
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        );
      case "file":
        return (
          <FileUploader
            id={id}
            value={value}
            onChange={onChange}
            disabled={disabled}
            label={field.placeholder}
          />
        );
      case "currency_irr":
        return <CurrencyField field={field} value={value} onChange={onChange} disabled={disabled} id={id} />;
      case "jalali_date":
        return (
          <JalaliDateField field={field} value={value} onChange={onChange} disabled={disabled} />
        );
      case "iban_sheba":
        return <ShebaField field={field} value={value} onChange={onChange} disabled={disabled} />;
      case "national_id":
        return (
          <NationalIdInput
            id={id}
            value={value}
            onValueChange={(next) => onChange(next ?? "")}
            disabled={disabled}
            aria-label={field.label}
          />
        );
      case "mobile_ir":
        return (
          <MobileNumberInput
            id={id}
            value={value}
            onValueChange={(next) => onChange(next ?? "")}
            disabled={disabled}
            aria-label={field.label}
          />
        );
      case "province_city":
        return <ProvinceCityField field={field} value={value} onChange={onChange} disabled={disabled} />;
      default:
        return (
          <Input
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required={field.required}
            disabled={disabled}
            placeholder={field.placeholder}
          />
        );
    }
  })();

  return (
    <div className="flex flex-col gap-1.5">
      {!isBoolean && (
        <Label htmlFor={id} className="text-xs text-zinc-700 dark:text-zinc-300">
          {field.label}
          {field.required ? " *" : ""}
        </Label>
      )}
      {control}
      {field.helpText && (
        <p className="text-[11px] leading-5 text-muted-foreground">{field.helpText}</p>
      )}
    </div>
  );
}

/** `currency_irr` — live Persian Toman / Rial words under the amount. */
function CurrencyField({
  field,
  value,
  onChange,
  disabled,
  id,
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  id: string;
}) {
  const unit = field.currencyUnit === "RIAL" ? "ریال" : "تومان";
  const words = tomanWords(value, unit);

  return (
    <div className="flex flex-col gap-1">
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={field.required}
        disabled={disabled}
        inputMode="numeric"
        dir="ltr"
        className="tabular-nums"
        placeholder="۰"
      />
      {words && (
        <p className="text-[11px] leading-5 font-semibold text-emerald-700 dark:text-emerald-300">
          {words}
        </p>
      )}
    </div>
  );
}

/** `iban_sheba` — 24-digit Sheba with automatic Iranian bank detection. */
function ShebaField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const bankName = detectIranianBankBySheba(value);

  return (
    <div className="flex flex-col gap-1">
      <div dir="ltr">
        <ShabaInput
          value={value}
          onValueChange={(next) => onChange(next ?? "")}
          disabled={disabled}
          aria-label={field.label}
        />
      </div>
      {bankName && (
        <Badge
          variant="secondary"
          className="w-fit bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
        >
          {bankName}
        </Badge>
      )}
    </div>
  );
}

/** `province_city` — province → city cascade from `@persianlabsui/city-selector`. */
function ProvinceCityField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [provinceName, cityName] = value.split(" / ");
  const provinceId = persianProvinces.find((p) => p.name === provinceName)?.id ?? null;
  const cityItem = provinceId
    ? (persianProvinces.find((p) => p.id === provinceId)?.cities ?? []).find((c) => c.name === cityName)
    : null;
  const [selection, setSelection] = useState<{
    province: PersianProvince | null;
    city: PersianCity | null;
  }>({ province: null, city: cityItem ?? null });

  return (
    <CitySelector
      value={selection}
      onValueChange={(next) => {
        setSelection(next);
        const label = next.province
          ? `${next.province.name}${next.city ? ` / ${next.city.name}` : ""}`
          : "";
        onChange(label);
      }}
      disabled={disabled}
      className="grid gap-2 sm:grid-cols-2"
    >
      <CitySelectorProvince aria-label={`استان — ${field.label}`} />
      <CitySelectorCity aria-label={`شهر — ${field.label}`} />
    </CitySelector>
  );
}

/** `jalali_date` — Jalali date stored as an ISO date string. */
function JalaliDateField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const parsed = value ? new Date(value) : null;
  return (
    <DatePicker
      value={parsed && !Number.isNaN(parsed.getTime()) ? parsed : null}
      onValueChange={(next) => onChange(next ? next.toISOString().slice(0, 10) : "")}
      disabled={disabled}
      placeholder={`انتخاب ${field.label}`}
    />
  );
}
