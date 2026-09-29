import { getJson, postJson } from "@/lib/auth-client";

export type NoroFileTable = {
  id: string;
  name: string;
  columnsSchema: unknown[];
  isShadow: boolean;
  visibilityScope: string;
  createdAt: string;
};

export type NoroFileRecord = {
  id: string;
  tableId: string;
  data: Record<string, unknown>;
  version: number;
  createdAt: string;
};

export type NoroFileDocument = {
  id: string;
  sourceModule: string;
  visibilityScope: string;
  contentText: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export function listNoroFileTables() {
  return getJson<NoroFileTable[]>("/norofile/tables");
}

export function listNoroFileRecords(tableId: string) {
  return getJson<NoroFileRecord[]>(`/norofile/tables/${tableId}/records`);
}

export function listNoroFileDocuments() {
  return getJson<NoroFileDocument[]>("/norofile/documents");
}

export function createNoroFileDocument(body: { title: string; contentText: string }) {
  return postJson<{ documentId: string }>("/norofile/documents", body);
}
