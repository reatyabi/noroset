import { getJson, postJson } from "@/lib/auth-client";

export type NoroFormSchema = {
  id: string;
  title: string;
  fieldsSchema: unknown[];
  validationRules: Record<string, unknown>;
  multimodalConfig: Record<string, unknown>;
  linkedTableId: string | null;
  linkedFlowId: string | null;
  status: string;
  createdAt: string;
};

export type SubmitResult = {
  submissionId: string;
  createdRecordId: string | null;
  spawnedFlowInstanceId: string | null;
};

export function listFormSchemas() {
  return getJson<NoroFormSchema[]>("/noroform/schemas");
}

export function submitForm(
  schemaId: string,
  body: { submissionPayload: Record<string, unknown>; captureChannel?: string },
) {
  return postJson<SubmitResult>(`/noroform/schemas/${schemaId}/submit`, body);
}
