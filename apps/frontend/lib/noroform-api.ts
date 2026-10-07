import { deleteJson, getJson, patchJson, postJson } from "@/lib/auth-client";

import type {
  CaptureChannel,
  DigitalReceipt,
  FormField,
  FormFieldType,
  FormMultimodalConfig,
  FormStatus,
  FormType,
} from "./noroform-types";

export {
  FORM_FIELD_TYPES,
  type FormFieldType,
  type FormField,
  type FormStatus,
  type FormType,
  type FormVisibility,
  type CaptureChannel,
  type FieldDataSource,
  type FieldDataSourceType,
  type ConditionalRule,
  type ConditionalOperator,
  type FormSettings,
  type FormMultimodalConfig,
  type DigitalReceipt,
} from "./noroform-types";

export type NoroFormSchema = {
  id: string;
  title: string;
  fieldsSchema: FormField[];
  validationRules: Record<string, unknown>;
  multimodalConfig: FormMultimodalConfig;
  linkedTableId: string | null;
  linkedFlowId: string | null;
  status: FormStatus;
  formType: FormType;
  visibility: FormType;
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  linkedTableIsShadow?: boolean | null;
  submissionCount: number;
  /** Deterministic public-gateway slug (`/f/<slug>`). */
  publicSlug?: string;
  /** Public submission URL (`/f/<slug>`). */
  publicUrl?: string;
  createdAt: string;
};

/** A single result row linked to this form (proxied from NoroData). */
export type FormResultRow = {
  id: string;
  data: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type FormResultsPage = {
  items: FormResultRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

/** Response of `POST /noroform/schemas/:id/publish`. */
export type PublishResult = {
  id: string;
  status: "PUBLISHED";
  formType: FormType;
  publicSlug: string | null;
  publicUrl: string | null;
};

export type FormSubmissionRow = {
  id: string;
  trackingCode: string;
  payload: Record<string, unknown>;
  captureChannel: string;
  createdRecordId: string | null;
  spawnedFlowInstanceId: string | null;
  submittedAt: string;
};

export type SubmissionsPage = {
  formTitle: string;
  items: FormSubmissionRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type GenerateFieldsResult = {
  prompt: string;
  fieldsSchema: FormField[];
  charged: number;
  creditMultiplier: number;
  source: string;
};

export type AutofillResult = {
  schemaId: string;
  mode: "VOICE_AI" | "VISION_OCR";
  values: Record<string, string>;
  matchedFields: string[];
  unmatchedFields: string[];
  charged: number;
  creditMultiplier: number;
  source: string;
};

export function listFormSchemas() {
  return getJson<NoroFormSchema[]>("/noroform/schemas");
}

export function getFormSchema(schemaId: string) {
  return getJson<NoroFormSchema>(`/noroform/schemas/${schemaId}`);
}

export function createFormSchema(body: {
  title: string;
  status?: FormStatus;
  fieldsSchema?: FormField[];
  templateKey?: string;
  multimodalConfig?: Partial<FormMultimodalConfig>;
  linkedFlowId?: string | null;
}) {
  return postJson<NoroFormSchema>("/noroform/schemas", body);
}

export function updateFormSchema(
  schemaId: string,
  body: {
    title?: string;
    status?: FormStatus;
    fieldsSchema?: FormField[];
    multimodalConfig?: Partial<FormMultimodalConfig>;
    linkedFlowId?: string | null;
  },
) {
  return patchJson<NoroFormSchema>(`/noroform/schemas/${schemaId}`, body);
}

export function listSubmissions(schemaId: string, params: { page?: number; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return getJson<SubmissionsPage>(`/noroform/schemas/${schemaId}/submissions${suffix}`);
}

export function submitForm(
  schemaId: string,
  body: { submissionPayload: Record<string, unknown>; captureChannel?: CaptureChannel },
) {
  return postJson<DigitalReceipt>(`/noroform/schemas/${schemaId}/submit`, body);
}

/** 1x General AI Skill — natural language → ready-to-edit fieldsSchema. */
export function generateFields(prompt: string) {
  return postJson<GenerateFieldsResult>("/noroform/ai/generate-fields", { prompt });
}

/** 1x General AI Skill — voice / OCR text → structured form values. */
export function autofillForm(
  schemaId: string,
  mode: "VOICE_AI" | "VISION_OCR",
  inputText: string,
) {
  return postJson<AutofillResult>("/noroform/ai/autofill", { schemaId, mode, inputText });
}

export function deleteFormSchema(schemaId: string) {
  return deleteJson<{ deleted: boolean }>(`/noroform/schemas/${schemaId}`);
}

/** DRAFT → PUBLISHED; derives the public slug for `EXTERNAL_PUBLIC` forms. */
export function publishFormSchema(schemaId: string) {
  return postJson<PublishResult>(`/noroform/schemas/${schemaId}/publish`, {});
}

/** Records strictly linked to this form (proxied to NoroData). */
export function listFormResults(schemaId: string, params: { page?: number; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return getJson<FormResultsPage>(`/noroform/schemas/${schemaId}/results${suffix}`);
}

export const FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  text: "متن کوتاه",
  textarea: "متن بلند",
  number: "عدد",
  select: "انتخابی",
  checkbox: "بله / خیر",
  file: "فایل / تصویر",
  currency_irr: "مبلغ (تومان/ریال)",
  jalali_date: "تاریخ شمسی",
  iban_sheba: "شماره شبا",
  national_id: "کد ملی",
  mobile_ir: "موبایل ایران",
  province_city: "استان و شهر",
};

