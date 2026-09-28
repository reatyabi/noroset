import { getApiUrl, postJson } from "@/lib/auth-client";

/**
 * A single uploaded asset, as returned to the picker.
 *
 * `url` is what the caller persists (e.g. `ns_businesses.logo_url`). Both the
 * backend's avatar/logo normalizer and the storage driver speak this shape: an
 * absolute `https://…` URL or a root-relative `/uploads/<businessId>/…` path.
 */
export type UploadedImage = {
  url: string;
  name: string;
  size: number;
  /** `image/jpeg` etc., as reported by the browser after cropping. */
  type: string;
  width?: number;
  height?: number;
};

/** Uploads a single blob and resolves its public URL. */
export type ImageUploader = (file: Blob, filename: string) => Promise<UploadedImage>;

/**
 * `POST /files/upload` — the intended media endpoint.
 *
 * The backend `file` module named in `AGENTS.md` does not exist yet, so this is
 * attempted first and the caller falls back when it 404s. Sending the body as
 * `multipart/form-data` (and letting the browser set the boundary) keeps this
 * forward-compatible with a Nest `FileInterceptor` implementation.
 */
async function postToMediaEndpoint(file: Blob, filename: string): Promise<UploadedImage> {
  const form = new FormData();
  form.append("file", file, filename);

  const response = await fetch(`${getApiUrl()}/files/upload`, {
    method: "POST",
    credentials: "include",
    body: form,
  });

  // A missing route is the expected state until the media module ships; signal it
  // with a dedicated error so the caller can fall back without guessing.
  if (response.status === 404) throw new MediaEndpointMissingError();

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message = Array.isArray(payload.message) ? payload.message.join("، ") : payload.message;
    throw new Error(message || "بارگذاری تصویر با خطا روبه‌رو شد.");
  }

  const payload = (await response.json()) as Partial<UploadedImage> & { url?: string };
  if (!payload.url) throw new Error("پاسخ سرور نشانی تصویر را برنگرداند.");

  return { url: payload.url, name: filename, size: file.size, type: file.type };
}

/** Thrown only when `POST /files/upload` is not routed yet (HTTP 404). */
export class MediaEndpointMissingError extends Error {
  constructor() {
    super("media endpoint not implemented");
    this.name = "MediaEndpointMissingError";
  }
}

/**
 * Development fallback: inlines the image as a `data:` URL.
 *
 * This keeps the picker usable (and the whole flow demonstrable) before the
 * media endpoint ships. It is deliberately bounded — a data URL of a few MB
 * would bloat whatever row stores it and is rejected by the backend's
 * avatar/logo normalizer anyway — so oversized results raise a clear error
 * instead of silently producing an unusable value.
 */
export const MAX_INLINE_BYTES = 512 * 1024;

async function inlineAsDataUrl(file: Blob, filename: string): Promise<UploadedImage> {
  if (file.size > MAX_INLINE_BYTES) {
    throw new Error(
      "سرویس بارگذاری فایل هنوز فعال نیست و تصویر برای ذخیره‌سازی مستقیم بزرگ است. اندازه تصویر را کاهش دهید.",
    );
  }

  const url = await blobToDataUrl(file);
  return { url, name: filename, size: file.size, type: file.type };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("خواندن فایل تصویر ناموفق بود."));
    reader.readAsDataURL(blob);
  });
}

/** Set once a `POST /files/upload` attempt has returned 404, so later uploads skip the round-trip. */
let mediaEndpointAvailable: boolean | null = null;

/**
 * Default uploader: prefers the real media endpoint and transparently degrades
 * to an inline data URL while the backend module is unimplemented.
 *
 * When the endpoint does land, no caller has to change — this function starts
 * returning hosted URLs on its own.
 */
export const defaultImageUploader: ImageUploader = async (file, filename) => {
  if (mediaEndpointAvailable === false) return inlineAsDataUrl(file, filename);

  try {
    const uploaded = await postToMediaEndpoint(file, filename);
    mediaEndpointAvailable = true;
    return uploaded;
  } catch (error) {
    // Only a missing route justifies the fallback; a real validation/auth error
    // must surface, otherwise the user would "succeed" with an unusable value.
    if (error instanceof MediaEndpointMissingError) {
      mediaEndpointAvailable = false;
      return inlineAsDataUrl(file, filename);
    }
    throw error;
  }
};

/**
 * Reports whether the storage backend is expected to be reachable, so the UI
 * can warn that images will be embedded rather than hosted.
 */
export function isMediaEndpointAvailable(): boolean | null {
  return mediaEndpointAvailable;
}

/**
 * `DELETE /files` — best-effort cleanup of a replaced asset.
 *
 * Never throws: failing to remove an orphan must not block the user's edit.
 */
export async function deleteUploadedImage(url: string): Promise<void> {
  if (!url || url.startsWith("data:")) return;
  try {
    await postJson("/files/delete", { url });
  } catch {
    // Intentionally ignored — see doc comment.
  }
}
