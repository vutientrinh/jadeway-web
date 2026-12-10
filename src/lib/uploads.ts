import { request } from "../features/banking/client";

/**
 * Uploads (docs/product/api/uploads.md): one limits table shared by the mock, the clients and
 * (later) the backend. `uploadFile` does presign -> PUT bytes; entity writes then reference the
 * returned `uploadId` (never a data URI or a file name).
 */
export type UploadPurpose =
  | "PRODUCT_IMAGE"
  | "PRODUCT_VIDEO"
  | "SHOP_LOGO"
  | "SHOP_BANNER"
  | "SELLER_ID_IMAGE"
  | "SELLER_DOCUMENT"
  | "RETURN_PHOTO";

const MB = 1024 * 1024;
const IMAGES = ["image/jpeg", "image/png", "image/webp"];

export interface UploadLimit {
  /** Allowed MIME types (also the exact `accept` list). */
  types: string[];
  maxBytes: number;
  /** Max files per owner entity (product, return, onboarding...). */
  maxCount: number;
  /** Videos only. */
  maxSeconds?: number;
  /** Shown when the type or size is wrong. */
  message: string;
}

export const UPLOAD_LIMITS: Record<UploadPurpose, UploadLimit> = {
  PRODUCT_IMAGE: {
    types: IMAGES,
    maxBytes: 5 * MB,
    maxCount: 9,
    message: "Images must be JPG, PNG or WebP, up to 5 MB.",
  },
  PRODUCT_VIDEO: {
    types: ["video/mp4"],
    maxBytes: 50 * MB,
    maxCount: 1,
    maxSeconds: 60,
    message: "Video must be MP4, up to 50 MB and 60 seconds.",
  },
  SHOP_LOGO: {
    types: IMAGES,
    maxBytes: 5 * MB,
    maxCount: 1,
    message: "Images must be JPG, PNG or WebP, up to 5 MB.",
  },
  SHOP_BANNER: {
    types: IMAGES,
    maxBytes: 5 * MB,
    maxCount: 1,
    message: "Images must be JPG, PNG or WebP, up to 5 MB.",
  },
  SELLER_ID_IMAGE: {
    types: IMAGES,
    maxBytes: 5 * MB,
    maxCount: 2,
    message: "Images must be JPG, PNG or WebP, up to 5 MB.",
  },
  SELLER_DOCUMENT: {
    types: [...IMAGES, "application/pdf"],
    maxBytes: 10 * MB,
    maxCount: 5,
    message: "Documents must be JPG, PNG, WebP or PDF, up to 10 MB.",
  },
  RETURN_PHOTO: {
    types: IMAGES,
    maxBytes: 5 * MB,
    maxCount: 5,
    message: "Photos must be JPG, PNG or WebP, up to 5 MB.",
  },
};

/** Exact value for `<input accept>`. */
export const acceptFor = (purpose: UploadPurpose) =>
  UPLOAD_LIMITS[purpose].types.join(",");

/** `null` when the file may be uploaded, else the message to show. Cheap, runs before presign. */
export function validateFile(
  purpose: UploadPurpose,
  file: Pick<File, "type" | "size">,
): string | null {
  const limit = UPLOAD_LIMITS[purpose];
  if (!limit.types.includes(file.type)) return limit.message;
  if (file.size > limit.maxBytes) return limit.message;
  if (file.size <= 0) return "This file is empty.";
  return null;
}

/** Message when adding `adding` files to `current` would pass the per-entity count, else `null`. */
export function validateCount(
  purpose: UploadPurpose,
  current: number,
  adding = 1,
): string | null {
  const { maxCount } = UPLOAD_LIMITS[purpose];
  return current + adding > maxCount
    ? `You can add up to ${maxCount} ${maxCount === 1 ? "file" : "files"}.`
    : null;
}

/** Reads a video's length from its metadata. Rejects when the browser cannot read the file. */
export function readVideoDuration(
  file: Blob,
  timeoutMs = 8000,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (fn: () => void) => {
      window.clearTimeout(timer);
      video.removeAttribute("src");
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = window.setTimeout(
      () => done(() => reject(new Error("Could not read this video."))),
      timeoutMs,
    );
    video.preload = "metadata";
    video.onloadedmetadata = () => done(() => resolve(video.duration));
    video.onerror = () =>
      done(() => reject(new Error("Could not read this video.")));
    video.src = url;
  });
}

/** `null` when the video is short enough; call before `uploadFile("PRODUCT_VIDEO", ...)`. */
export async function validateVideoDuration(
  file: Blob,
): Promise<string | null> {
  const seconds = await readVideoDuration(file);
  return seconds > (UPLOAD_LIMITS.PRODUCT_VIDEO.maxSeconds ?? 60)
    ? UPLOAD_LIMITS.PRODUCT_VIDEO.message
    : null;
}

interface PresignResponse {
  uploadId: string;
  objectKey: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: string;
}

export interface UploadResult {
  uploadId: string;
  /** Local object URL of the picked file, for an instant preview. Revoke it when done. */
  previewUrl: string;
}

/** PUT with progress. No `Authorization` header: the real upload URL is a presigned storage URL. */
function putBytes(
  presign: PresignResponse,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      presign.method,
      new URL(presign.uploadUrl, window.location.origin).href,
    );
    for (const [name, value] of Object.entries(presign.headers))
      xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        onProgress?.(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else reject(new Error("Upload failed. Try again."));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Try again."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    xhr.send(file);
  });
}

/**
 * Validates, presigns and uploads one file. Throws `Error` with a message fit for the user
 * (limits, 403, 429 `detail` come straight from the server).
 */
export async function uploadFile(
  purpose: UploadPurpose,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<UploadResult> {
  const invalid = validateFile(purpose, file);
  if (invalid) throw new Error(invalid);
  const presign = await request<PresignResponse>("/uploads/presign", {
    method: "POST",
    body: JSON.stringify({
      purpose,
      contentType: file.type,
      size: file.size,
      fileName: file.name,
    }),
  });
  await putBytes(presign, file, onProgress);
  return { uploadId: presign.uploadId, previewUrl: URL.createObjectURL(file) };
}
