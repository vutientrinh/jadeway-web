import { http, HttpResponse } from "msw";
import {
  UPLOAD_LIMITS,
  validateFile,
  type UploadPurpose,
} from "../../lib/uploads";
import { identity } from "./auth";

/**
 * Mock of docs/product/api/uploads.md: presign, PUT bytes, attach checks.
 * Records live in localStorage (owner, purpose, attached); bytes in IndexedDB (a Map when
 * IndexedDB is missing, e.g. in tests) so a reload keeps the pictures.
 */
const API = new URL("/api", location.origin).href;
const RECORDS_KEY = "payment-uploads-mock-v1";
const PRESIGNS_PER_MINUTE = 30;

export interface UploadRecord {
  id: string;
  ownerId: string;
  purpose: UploadPurpose;
  objectKey: string;
  fileName: string;
  contentType: string;
  size: number;
  /** True once bytes arrived by PUT. */
  stored: boolean;
  /** Set when an entity write consumed it. */
  attachedAt?: string;
  createdAt: string;
}

const sellerRoles = ["SELLER_OWNER", "SELLER_STAFF"];
const allowedRoles: Record<UploadPurpose, string[]> = {
  PRODUCT_IMAGE: sellerRoles,
  PRODUCT_VIDEO: sellerRoles,
  SHOP_LOGO: ["SELLER_OWNER"],
  SHOP_BANNER: ["SELLER_OWNER"],
  SELLER_ID_IMAGE: ["SELLER_OWNER"],
  SELLER_DOCUMENT: ["SELLER_OWNER"],
  RETURN_PHOTO: ["SHOPPER"],
};
/** Purposes whose files are private: reads return a short-lived `{url, expiresAt}`. */
export const PRIVATE_PURPOSES: UploadPurpose[] = [
  "SELLER_ID_IMAGE",
  "SELLER_DOCUMENT",
  "RETURN_PHOTO",
];

/** An upload reference as sent by clients on entity writes. */
export type UploadRef = { uploadId: string };
export const isUploadRef = (value: unknown): value is UploadRef =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as UploadRef).uploadId === "string";
const folder: Record<UploadPurpose, string> = {
  PRODUCT_IMAGE: "product-media/products",
  PRODUCT_VIDEO: "product-media/products",
  SHOP_LOGO: "product-media/shops",
  SHOP_BANNER: "product-media/shops",
  SELLER_ID_IMAGE: "seller-documents/ids",
  SELLER_DOCUMENT: "seller-documents/docs",
  RETURN_PHOTO: "return-evidence",
};

const problem = (status: number, detail: string) =>
  HttpResponse.json(
    {
      status,
      title: status === 404 ? "Not Found" : "Invalid request",
      detail,
      fieldErrors: [],
    },
    { status },
  );

function loadRecords(): Record<string, UploadRecord> {
  try {
    return JSON.parse(localStorage.getItem(RECORDS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function saveRecords(records: Record<string, UploadRecord>) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    /* in-memory only */
  }
}
export const getUpload = (id: string): UploadRecord | undefined =>
  loadRecords()[id];
export function resetUploads() {
  localStorage.removeItem(RECORDS_KEY);
  presignLog.clear();
  memoryBlobs.clear();
}

// --- bytes: IndexedDB with a Map fallback ---------------------------------------------------
const memoryBlobs = new Map<string, Blob>();
const DB_NAME = "payment-uploads-mock";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("blobs");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
async function putBlob(id: string, blob: Blob) {
  memoryBlobs.set(id, blob);
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("blobs", "readwrite");
      tx.objectStore("blobs").put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* kept in memory for this session */
  }
}
export async function getBlob(id: string): Promise<Blob | undefined> {
  const cached = memoryBlobs.get(id);
  if (cached || typeof indexedDB === "undefined") return cached;
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const req = db.transaction("blobs").objectStore("blobs").get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return undefined;
  }
}

/** Stable URL for a stored public file; served by the GET handler below (survives a reload). */
export const mockFileUrl = (uploadId: string) =>
  `/api/_mock/uploads/${uploadId}`;

/** How a private file is stored on an entity (no url: that is minted on every read). */
export interface StoredFile {
  uploadId?: string;
  objectKey: string;
  name: string;
  contentType: string;
  size: number;
  /** Only for legacy values that were never uploaded (kept as is). */
  legacyUrl?: string;
}
export const storedFile = (
  record: UploadRecord,
  name = record.fileName,
): StoredFile => ({
  uploadId: record.id,
  objectKey: record.objectKey,
  name,
  contentType: record.contentType,
  size: record.size,
});
/**
 * Private read shape (uploads.md §4): `{objectKey, name, contentType, size, url, expiresAt}`.
 * The mock `url` is the stable mock GET url (it survives a reload); `expiresAt` is 5 minutes ahead.
 */
export const privateView = (file: StoredFile) => ({
  objectKey: file.objectKey,
  name: file.name,
  contentType: file.contentType,
  size: file.size,
  url: file.legacyUrl ?? (file.uploadId ? mockFileUrl(file.uploadId) : ""),
  expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
});

// --- attach ---------------------------------------------------------------------------------
export type AttachResult =
  | { ok: true; records: UploadRecord[] }
  | { ok: false; status: 403 | 422; detail: string };

/**
 * Checks upload references before an entity write (uploads.md §4): known, stored, owned by the
 * caller, right purpose, not attached before. Nothing is consumed; call `markAttached` after the
 * write succeeds.
 */
export function checkAttach(
  request: Request,
  uploadIds: string[],
  purposes: UploadPurpose[],
): AttachResult {
  const user = identity(request);
  if (!user) return { ok: false, status: 403, detail: "Forbidden" };
  const records = loadRecords();
  const found: UploadRecord[] = [];
  for (const uploadId of uploadIds) {
    const record = records[uploadId];
    if (!record || !record.stored || record.attachedAt)
      return {
        ok: false,
        status: 422,
        detail: "This file cannot be used here.",
      };
    if (record.ownerId !== user.id)
      return { ok: false, status: 403, detail: "You cannot use this file." };
    if (!purposes.includes(record.purpose))
      return {
        ok: false,
        status: 422,
        detail: "This file cannot be used here.",
      };
    found.push(record);
  }
  if (new Set(uploadIds).size !== uploadIds.length)
    return { ok: false, status: 422, detail: "This file cannot be used here." };
  return { ok: true, records: found };
}
export function markAttached(uploadIds: string[]) {
  const records = loadRecords();
  const at = new Date().toISOString();
  for (const uploadId of uploadIds)
    if (records[uploadId]) records[uploadId].attachedAt = at;
  saveRecords(records);
}

// --- handlers -------------------------------------------------------------------------------
const presignLog = new Map<string, number[]>();
const extension = (contentType: string) =>
  ({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "application/pdf": "pdf",
  })[contentType] ?? "bin";

export const uploadHandlers = [
  http.post(`${API}/uploads/presign`, async ({ request }) => {
    const user = identity(request);
    if (!user) return problem(401, "Authentication required");
    const input = (await request.json().catch(() => null)) as {
      purpose?: string;
      contentType?: string;
      size?: number;
      fileName?: string;
    } | null;
    const purpose = input?.purpose as UploadPurpose | undefined;
    if (!purpose || !(purpose in UPLOAD_LIMITS))
      return problem(422, "Unknown upload purpose.");
    if (!user.roles.some((role) => allowedRoles[purpose].includes(role)))
      return problem(403, "You cannot upload this file.");

    const nowMs = Date.now();
    const recent = (presignLog.get(user.id) ?? []).filter(
      (at) => nowMs - at < 60_000,
    );
    if (recent.length >= PRESIGNS_PER_MINUTE) {
      presignLog.set(user.id, recent);
      return problem(429, "Too many uploads. Try again in a minute.");
    }
    recent.push(nowMs);
    presignLog.set(user.id, recent);

    const invalid = validateFile(purpose, {
      type: input?.contentType ?? "",
      size: Number(input?.size) || 0,
    });
    if (invalid) return problem(422, invalid);

    const id = crypto.randomUUID();
    const contentType = input!.contentType!;
    const record: UploadRecord = {
      id,
      ownerId: user.id,
      purpose,
      objectKey: `${folder[purpose]}/${id}.${extension(contentType)}`,
      fileName: String(input?.fileName ?? "file").slice(0, 120),
      contentType,
      size: Number(input!.size),
      stored: false,
      createdAt: new Date().toISOString(),
    };
    const records = loadRecords();
    records[id] = record;
    saveRecords(records);
    return HttpResponse.json(
      {
        uploadId: id,
        objectKey: record.objectKey,
        uploadUrl: `/api/_mock/uploads/${id}`,
        method: "PUT",
        headers: { "Content-Type": contentType },
        expiresAt: new Date(nowMs + 15 * 60_000).toISOString(),
      },
      { status: 201 },
    );
  }),
  // No Authorization on purpose: the real URL is presigned and on another host.
  http.put(`${API}/_mock/uploads/:id`, async ({ params, request }) => {
    const known = loadRecords()[String(params.id)];
    if (!known) return problem(404, "Unknown upload.");
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > UPLOAD_LIMITS[known.purpose].maxBytes)
      return problem(422, UPLOAD_LIMITS[known.purpose].message);
    await putBlob(known.id, new Blob([bytes], { type: known.contentType }));
    // Reload after the awaits: several files upload in parallel, and a snapshot taken before them
    // would overwrite the `stored` flag the others just set.
    const records = loadRecords();
    const record = records[known.id];
    if (record) {
      record.stored = true;
      saveRecords(records);
    }
    return new HttpResponse(null, { status: 200 });
  }),
  http.get(`${API}/_mock/uploads/:id`, async ({ params }) => {
    const record = loadRecords()[String(params.id)];
    const blob = record && (await getBlob(record.id));
    if (!record || !blob) return problem(404, "Unknown upload.");
    return new HttpResponse(blob, {
      headers: { "Content-Type": record.contentType },
    });
  }),
];

// --- entity helpers (shared by the commerce and admin mocks) ---------------------------------
type ProductImageInput = UploadRef | { url: string } | string;

/** Resolves a product write's images to URLs; `ok:false` carries the ProblemDetail to return. */
export function resolveProductImages(
  request: Request,
  images: ProductImageInput[],
):
  | { ok: true; urls: string[]; consumed: string[] }
  | { ok: false; status: 403 | 422; detail: string } {
  if (images.length > UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount)
    return {
      ok: false,
      status: 422,
      detail: `Add at most ${UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount} images.`,
    };
  const ids = images.filter(isUploadRef).map((ref) => ref.uploadId);
  const checked = checkAttach(request, ids, ["PRODUCT_IMAGE"]);
  if (!checked.ok) return checked;
  const urls = images.map((image) =>
    isUploadRef(image)
      ? mockFileUrl(image.uploadId)
      : typeof image === "string"
        ? image
        : image.url,
  );
  return { ok: true, urls, consumed: ids };
}

/** Resolves `video` (see ProductWrite): `undefined` = keep, `null` = remove. */
export function resolveProductVideo(
  request: Request,
  video: (UploadRef & { durationSeconds?: number }) | null | undefined,
  posterUrl: string,
):
  | {
      ok: true;
      change: "keep" | "remove" | "set";
      video?: { url: string; posterUrl: string; durationSeconds: number };
      consumed: string[];
    }
  | { ok: false; status: 403 | 422; detail: string } {
  if (video === undefined) return { ok: true, change: "keep", consumed: [] };
  if (video === null) return { ok: true, change: "remove", consumed: [] };
  const checked = checkAttach(request, [video.uploadId], ["PRODUCT_VIDEO"]);
  if (!checked.ok) return checked;
  return {
    ok: true,
    change: "set",
    consumed: [video.uploadId],
    video: {
      url: mockFileUrl(video.uploadId),
      posterUrl,
      durationSeconds: Math.max(0, Math.round(video.durationSeconds ?? 0)),
    },
  };
}

/**
 * Onboarding read view: stored private files become `{objectKey, name, contentType, size, url,
 * expiresAt}` with a fresh expiry. Legacy string values pass through.
 */
export function onboardingView<T extends { steps: object }>(onboarding: T): T {
  const steps = { ...onboarding.steps } as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const isStored = (value: unknown): value is StoredFile =>
    typeof value === "object" &&
    value !== null &&
    "objectKey" in value &&
    !("url" in value);
  if (steps.owner) {
    const owner = { ...steps.owner };
    for (const field of ["idFrontImage", "idBackImage"])
      if (isStored(owner[field])) owner[field] = privateView(owner[field]);
    steps.owner = owner;
  }
  if (steps.documents && Array.isArray(steps.documents.documents))
    steps.documents = {
      ...steps.documents,
      documents: steps.documents.documents.map((doc) =>
        isStored(doc) ? privateView(doc) : doc,
      ),
    };
  return { ...onboarding, steps };
}
