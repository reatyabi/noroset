import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { ObjectMetadata, PutObjectInput, StorageDriver, StoredObject } from "./types.js";

const SAFE_TENANT = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;

export class LocalStorage implements StorageDriver {
  constructor(private readonly root: string) {}

  async put(input: PutObjectInput): Promise<ObjectMetadata> {
    const path = this.resolveObjectPath(input.tenantId, input.key);
    await mkdir(dirname(path), { recursive: true });

    if (input.body instanceof Uint8Array) {
      await writeFile(path, input.body, { flag: "wx" });
    } else {
      await pipeline(input.body, createWriteStream(path, { flags: "wx" }));
    }

    const details = await stat(path);
    return { tenantId: input.tenantId, key: input.key, contentType: input.contentType, size: details.size };
  }

  async get(tenantId: string, key: string): Promise<StoredObject> {
    const path = this.resolveObjectPath(tenantId, key);
    const details = await stat(path);
    return { tenantId, key, size: details.size, body: createReadStream(path) };
  }

  async delete(tenantId: string, key: string): Promise<void> {
    await rm(this.resolveObjectPath(tenantId, key), { force: true });
  }

  private resolveObjectPath(tenantId: string, key: string): string {
    if (!SAFE_TENANT.test(tenantId) || !SAFE_KEY.test(key) || key.includes("..")) {
      throw new Error("Invalid storage path");
    }

    const tenantRoot = resolve(this.root, tenantId);
    const objectPath = resolve(tenantRoot, key);
    if (!objectPath.startsWith(`${tenantRoot}${sep}`)) {
      throw new Error("Storage path escapes tenant boundary");
    }
    return objectPath;
  }
}
