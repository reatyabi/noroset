/**
 * Canvas geometry helpers for the image cropper.
 *
 * Kept free of React so the crop math can be reasoned about (and unit-tested)
 * on its own: the dialog only turns pointer events into two numbers (`zoom`,
 * `offset`) and this module converts them into real pixels.
 */

export type CropRect = { x: number; y: number; width: number; height: number };

export type ImageDimensions = { width: number; height: number };

/** Zoom bounds. `1` fits the image inside the viewport ("cover"). */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

/** Formats the browser can decode and the upload contract accepts. */
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

/** SVG/BMP/TIFF are excluded: canvas rendering of them is inconsistent across browsers. */
export function isAcceptedImageType(type: string): boolean {
  return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type);
}

/**
 * Reads the intrinsic size of an object URL / data URL.
 *
 * `createImageBitmap` would avoid a decode round-trip but is unavailable in
 * some Safari versions, so a plain `Image` is used for compatibility.
 */
export function loadImageDimensions(src: string): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("در خواندن تصویر خطا رخ داد."));
    image.src = src;
  });
}

/**
 * Size of the drawn image inside the viewport at a given zoom.
 *
 * The image is scaled with `cover` semantics at `zoom = 1`, so there is never an
 * empty gap inside the crop frame, and the offsets can be clamped against it.
 */
export function scaledImageSize(image: ImageDimensions, viewport: ImageDimensions, zoom: number) {
  const coverScale = Math.max(viewport.width / image.width, viewport.height / image.height);
  const scale = coverScale * zoom;
  return { width: image.width * scale, height: image.height * scale, scale };
}

/** Constrains an offset so the (possibly overflowing) image always covers the viewport. */
export function clampOffset(offset: { x: number; y: number }, scaled: ImageDimensions, viewport: ImageDimensions) {
  const maxX = Math.max(0, (scaled.width - viewport.width) / 2);
  const maxY = Math.max(0, (scaled.height - viewport.height) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, offset.x)),
    y: Math.min(maxY, Math.max(-maxY, offset.y)),
  };
}

/**
 * Maps the on-screen crop frame onto source-image pixel coordinates.
 *
 * Used to seed the output canvas: the caller then scales that rect into the
 * requested export size, preserving whatever aspect ratio was asked for.
 */
export function computeSourceRect(
  image: ImageDimensions,
  viewport: ImageDimensions,
  zoom: number,
  offset: { x: number; y: number },
): CropRect {
  const { scale } = scaledImageSize(image, viewport, zoom);

  // Offset is measured from the viewport centre; convert it to the image origin.
  const renderedLeft = (viewport.width - image.width * scale) / 2 + offset.x;
  const renderedTop = (viewport.height - image.height * scale) / 2 + offset.y;

  const sx = (0 - renderedLeft) / scale;
  const sy = (0 - renderedTop) / scale;
  const sw = viewport.width / scale;
  const sh = viewport.height / scale;

  // Clamp to the bitmap so `drawImage` never samples outside the source.
  const x = Math.min(Math.max(0, sx), Math.max(0, image.width - 1));
  const y = Math.min(Math.max(0, sy), Math.max(0, image.height - 1));

  return {
    x,
    y,
    width: Math.max(1, Math.min(sw, image.width - x)),
    height: Math.max(1, Math.min(sh, image.height - y)),
  };
}

export type RenderCropOptions = {
  src: string;
  /** Aspect ratio of the exported image; `null` preserves the crop's own ratio. */
  aspect: number | null;
  zoom: number;
  offset: { x: number; y: number };
  viewport: ImageDimensions;
  /** Longest edge of the export, in pixels. */
  maxOutputSize: number;
  /** `image/jpeg` | `image/png` | `image/webp`; quality applies to lossy formats. */
  mimeType: string;
  quality: number;
};

/**
 * Renders the visible crop to a canvas and resolves it as a `Blob`.
 *
 * `imageSmoothingQuality = "high"` matters here: the preview is scaled by CSS
 * while the export re-samples the original bitmap, and the default "low" filter
 * makes downscaled exports visibly aliased.
 */
export function renderCropToBlob(options: RenderCropOptions): Promise<Blob> {
  const { src, aspect, zoom, offset, viewport, maxOutputSize, mimeType, quality } = options;

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const source = computeSourceRect(
          { width: image.naturalWidth, height: image.naturalHeight },
          viewport,
          zoom,
          offset,
        );

        // Preserve the crop's aspect when the caller did not pin one.
        const targetAspect = aspect ?? source.width / source.height;
        const longestEdge = Math.min(maxOutputSize, Math.max(source.width, source.height));
        const outputWidth = targetAspect >= 1 ? Math.round(longestEdge) : Math.round(longestEdge * targetAspect);
        const outputHeight = targetAspect >= 1 ? Math.round(longestEdge / targetAspect) : Math.round(longestEdge);

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, outputWidth);
        canvas.height = Math.max(1, outputHeight);

        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("مرورگر از پردازش تصویر پشتیبانی نمی‌کند."));
          return;
        }

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("ساخت تصویر خروجی ناموفق بود."))),
          mimeType,
          quality,
        );
      } catch (error) {
        reject(error instanceof Error ? error : new Error("برش تصویر ناموفق بود."));
      }
    };
    image.onerror = () => reject(new Error("در خواندن تصویر خطا رخ داد."));
    image.src = src;
  });
}

/** Human-readable byte size, for the file/dimension hints in the dialog. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}
