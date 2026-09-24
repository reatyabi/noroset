import type { Readable } from "node:stream";

export interface PutObjectInput {
  tenantId: string;
  key: string;
  body: Uint8Array | Readable;
  contentType?: string;
}

export interface ObjectMetadata {
  tenantId: string;
  key: string;
  contentType?: string;
  size: number;
}

export interface StoredObject extends ObjectMetadata {
  body: Readable;
}

export interface StorageDriver {
  put(input: PutObjectInput): Promise<ObjectMetadata>;
  get(tenantId: string, key: string): Promise<StoredObject>;
  delete(tenantId: string, key: string): Promise<void>;
}
