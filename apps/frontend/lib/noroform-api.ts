import { deleteJson, getJson, patchJson, postJson } from "@/lib/auth-client";

export const FORM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "select",
  "checkbox",
  "file",
  "currency_irr",
  "jalali_date",
  "iban_sheba",
  "national_id",
  "mobile_ir",
  "province_city",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export type FormStatus = "DRAFT" | "PUBLISHED";
export type FormVisibility = "INTERNAL" | "PUBLIC_N8L";
export type CaptureChannel = "WEB" | "VOICE_AI" | "VISION_OCR" | "API";

export type FormField = {
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
  currencyUnit?: "TOMAN" | "RIAL";
  order: number;
};

export type FormMultimodalConfig = {
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  visibility: FormVisibility;
  description?: string;
  onCaptureAgentMembershipId?: string | null;
  voice_enabled?: boolean;
  ocr_enabled?: boolean;
  [key: string]: unknown;
};

export type NoroFormSchema = {
  id: string;
  title: string;
  fieldsSchema: FormField[];
  validationRules: Record<string, unknown>;
  multimodalConfig: FormMultimodalConfig;
  linkedTableId: string | null;
  linkedFlowId: string | null;
  status: FormStatus;
  visibility: FormVisibility;
  voiceAiEnabled: boolean;
  visionOcrEnabled: boolean;
  linkedTableIsShadow?: boolean | null;
  submissionCount: number;
  createdAt: string;
};

/** Digital receipt returned by both the workspace and public submit routes. */
export type DigitalReceipt = {
  submissionId: string;
  trackingCode: string;
  submittedAt: string;
  createdRecordId: string | null;
  formTitle: string;
  spawnedFlowInstanceId: string | null;
  captureChannel: CaptureChannel;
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

