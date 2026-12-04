/**
 * Image helpers for the capture pipeline. All functions run client-side.
 */

type Drawable = CanvasImageSource;

type ResolvedSource = {
  drawable: Drawable;
  width: number;
  height: number;
  cleanup?: () => void;
};

/**
 * Compress any supported source to WebP at quality 0.85.
 * Uses OffscreenCanvas when available and falls back to a DOM canvas.
 */
export async function compressToWebP(
  source: Blob | ImageBitmap | HTMLVideoElement
): Promise<ArrayBuffer> {
  const resolved = await resolveSource(source);

  try {
    const { drawable, width, height } = resolved;
    if (width <= 0 || height <= 0) {
      throw new Error("Image source has no dimensions");
    }

    const blob = await renderToWebpBlob(drawable, width, height);
    return await blob.arrayBuffer();
  } finally {
    resolved.cleanup?.();
  }
}

async function resolveSource(
  source: Blob | ImageBitmap | HTMLVideoElement
): Promise<ResolvedSource> {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return {
      drawable: source,
      width: source.videoWidth,
      height: source.videoHeight,
    };
  }

  if (typeof Blob !== "undefined" && source instanceof Blob) {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(source);
      return {
        drawable: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    }

    const url = URL.createObjectURL(source);
    try {
      const image = await loadImage(url);
      return {
        drawable: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url),
      };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  const bitmap = source as ImageBitmap;
  return { drawable: bitmap, width: bitmap.width, height: bitmap.height };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to decode image"));
    image.src = url;
  });
}

type MinimalContext = {
  drawImage: (
    image: CanvasImageSource,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ) => void;
};

async function renderToWebpBlob(
  drawable: Drawable,
  width: number,
  height: number
): Promise<Blob> {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d") as MinimalContext | null;
    if (!ctx) throw new Error("Could not acquire OffscreenCanvas 2D context");
    ctx.drawImage(drawable, 0, 0, width, height);
    return canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as MinimalContext | null;
  if (!ctx) throw new Error("Could not acquire canvas 2D context");
  ctx.drawImage(drawable, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas could not encode WebP"));
      },
      "image/webp",
      0.85
    );
  });
}

/** Convert an ArrayBuffer to a base64 string (browser or Node). */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (typeof btoa === "function") {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const end = Math.min(i + chunkSize, bytes.length);
      for (let j = i; j < end; j += 1) {
        binary += String.fromCharCode(bytes[j]);
      }
    }
    return btoa(binary);
  }

  const nodeBuffer = (globalThis as { Buffer?: typeof Buffer }).Buffer;
  if (!nodeBuffer) throw new Error("No base64 encoder available");
  return nodeBuffer.from(bytes).toString("base64");
}

/** Convert a base64 string to an ArrayBuffer (browser or Node). */
export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  if (typeof atob === "function") {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  const nodeBuffer = (globalThis as { Buffer?: typeof Buffer }).Buffer;
  if (!nodeBuffer) throw new Error("No base64 decoder available");
  const bytes = nodeBuffer.from(b64, "base64");
  return new Uint8Array(bytes).buffer;
}
