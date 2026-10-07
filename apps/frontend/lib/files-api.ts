import { getApiUrl, postJson } from "@/lib/auth-client";

/**
 * NoroFile S3 pre-signed gateway client (Vertical Slice 14).
 *
 * The browser never sends file bytes through the backend: it asks for a
 * time-limited pre-signed URL (`POST /files/presign`), then uploads / downloads
 * / deletes directly against the private bucket. Only the lightweight metadata
 * `{ key, url, name, size, mimeType }` is ever persisted into a JSONB field.
 */

export type NoroFileAction = "PUT" | "GET" | "DELETE";

/** Lightweight file metadata persisted into a `file` field's JSONB value. */
export type FileMetadata = {
  key: string;
  url: string;
  name: string;
  size: number;
  mimeType: string;
};

export type PresignPutResponse = {
  action: "PUT";
  key: string;
  url: string;
  uploadUrl: string;
  contentType: string;
  expiresIn: number;
  metadata: FileMetadata;
};

export type PresignGetResponse = {
  action: "GET";
  key: string;
  downloadUrl: string;
  expiresIn: number;
};

export type PresignDeleteResponse = {
  action: "DELETE";
  key: string;
  deleteUrl: string;
  expiresIn: number;
};

export type PresignResponse = PresignPutResponse | PresignGetResponse | PresignDeleteResponse;

export function requestPresign(body: {
  action: NoroFileAction;
  filename?: string;
  mimeType?: string;
  size?: number;
  key?: string;
}) {
  return postJson<PresignResponse>("/files/presign", body);
}

/**
 * Uploads a file directly to the pre-signed S3 URL, reporting progress
 * (0–100). The `Content-Type` MUST match the header the PUT was signed with.
 */
export function uploadToS3(
  uploadUrl: string,
  file: File | Blob,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("بارگذاری فایل در فضای ابری ناموفق بود."));
    };
    xhr.onerror = () => reject(new Error("بارگذاری فایل در فضای ابری ناموفق بود."));
    xhr.onabort = () => reject(new Error("بارگذاری فایل لغو شد."));

    xhr.send(file);
  });
}

/** Time-limited download URL for a previously uploaded (tenant-scoped) key. */
export async function getDownloadUrl(key: string): Promise<string> {
  const response = await requestPresign({ action: "GET", key });
  if (response.action !== "GET") throw new Error("پاسخ سرور معتبر نیست.");
  return response.downloadUrl;
}

/** Best-effort DELETE of a tenant-scoped object (prevents orphaned objects). */
export async function deleteRemoteFile(key: string): Promise<void> {
  if (!key) return;
  const response = await requestPresign({ action: "DELETE", key });
  if (response.action !== "DELETE") return;
  try {
    await fetch(response.deleteUrl, { method: "DELETE" });
  } catch {
    // Best-effort — never block the user's edit on a failed cleanup.
  }
}

/** Builds `FileMetadata` from a presign PUT response. */
export function metadataFromPresign(response: PresignPutResponse): FileMetadata {
  return response.metadata;
}

/** Re-export the API base for uploaders that need it (keeps imports tidy). */
export { getApiUrl };
