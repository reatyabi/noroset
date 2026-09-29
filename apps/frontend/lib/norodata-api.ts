import { deleteJson, getJson, patchJson, postJson } from "@/lib/auth-client";

export type NoroDataTable = {
  id: string;
  name: string;
  columnsSchema: unknown[];
  viewsConfig: unknown[];
  isShadow: boolean;
  visibilityScope: string;
  createdAt: string;
};

export type NoroDataRecord = {
  id: string;
  tableId: string;
  sourceSubmissionId: string | null;
  data: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type ActivateResult = {
  activeModules: string[];
  shadowModules: string[];
  activated: boolean;
};

export function listTables() {
  return getJson<NoroDataTable[]>("/norodata/tables");
}

export function listRecords(tableId: string) {
  return getJson<NoroDataRecord[]>(`/norodata/tables/${tableId}/records`);
}

export function createRecord(tableId: string, data: Record<string, unknown>) {
  return postJson<{ recordId: string }>(`/norodata/tables/${tableId}/records`, data);
}

export function updateRecord(recordId: string, data: Record<string, unknown>) {
  return patchJson<{ recordId: string; version: number }>(`/norodata/records/${recordId}`, data);
}

export function deleteRecord(recordId: string) {
  return deleteJson<{ deleted: boolean }>(`/norodata/records/${recordId}`);
}

export function activateNoroData() {
  return postJson<ActivateResult>("/norodata/activate", {});
}
