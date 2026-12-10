// Uploads for the app mock (contract: docs/product/api/uploads.md). Presign + PUT + attach, bytes kept in memory.
// The limits table mirrors the contract §2 (the web keeps its own copy in `src/lib/uploads.ts`).
import { randomUUID } from 'node:crypto';

const MB = 1024 * 1024;
const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];
export const UPLOAD_LIMITS = {
  PRODUCT_IMAGE: { types: IMAGES, max: 5 * MB, roles: ['SELLER_OWNER', 'SELLER_STAFF'], message: 'Images must be JPG, PNG or WebP, up to 5 MB.', folder: 'product-media/products' },
  PRODUCT_VIDEO: { types: ['video/mp4'], max: 50 * MB, roles: ['SELLER_OWNER', 'SELLER_STAFF'], message: 'Videos must be MP4, up to 50 MB.', folder: 'product-media/products' },
  SHOP_LOGO: { types: IMAGES, max: 5 * MB, roles: ['SELLER_OWNER'], message: 'Images must be JPG, PNG or WebP, up to 5 MB.', folder: 'product-media/shops' },
  SHOP_BANNER: { types: IMAGES, max: 5 * MB, roles: ['SELLER_OWNER'], message: 'Images must be JPG, PNG or WebP, up to 5 MB.', folder: 'product-media/shops' },
  SELLER_ID_IMAGE: { types: IMAGES, max: 5 * MB, roles: ['SELLER_OWNER'], message: 'Images must be JPG, PNG or WebP, up to 5 MB.', folder: 'seller-documents' },
  SELLER_DOCUMENT: { types: [...IMAGES, 'application/pdf'], max: 10 * MB, roles: ['SELLER_OWNER'], message: 'Files must be JPG, PNG, WebP or PDF, up to 10 MB.', folder: 'seller-documents' },
  RETURN_PHOTO: { types: IMAGES, max: 5 * MB, roles: ['SHOPPER'], message: 'Images must be JPG, PNG or WebP, up to 5 MB.', folder: 'return-evidence' },
};
/** The largest body any upload route accepts (video). Everything else stays at the server's 2 MB cap. */
export const MAX_UPLOAD_BODY = 50 * MB;
export const isUploadBytesPath = (pathname) => /^\/api\/_mock\/uploads\/[^/]+$/.test(pathname);

const PRESIGNS_PER_MINUTE = 30;
const problem = (status, title, detail) => new Response(JSON.stringify({ title, status, detail }), { status, headers: { 'Content-Type': 'application/problem+json' } });
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const extensionOf = (name, contentType) => (/\.([a-z0-9]{1,5})$/i.exec(name ?? '')?.[1] ?? contentType.split('/')[1] ?? 'bin').toLowerCase();

const uploads = new Map(); // uploadId → { ownerId, purpose, contentType, size, fileName, objectKey, bytes?, usedBy? }
const presignLog = new Map(); // ownerId → timestamps

export function resetUploads() { uploads.clear(); presignLog.clear(); }

/** Pre-register a stored upload (used to seed a product video from a local file). */
export function seedUpload(uploadId, { contentType, bytes, purpose = 'PRODUCT_VIDEO' }) {
  uploads.set(uploadId, { ownerId: 'seed', purpose, contentType, size: bytes.length, fileName: uploadId, objectKey: `seed/${uploadId}`, bytes, usedBy: 'seed' });
}

/**
 * `lookupUser(headers)` resolves the caller from the Authorization header → `{ id, roles } | undefined`.
 * Returns a `Response` when the request is one of ours, else `undefined` (let the MSW handlers answer).
 */
export async function handleUploadRoute(method, pathname, headers, body, origin, lookupUser) {
  if (method === 'POST' && pathname === '/api/uploads/presign') return presign(headers, body, lookupUser);
  const bytesRoute = /^\/api\/_mock\/uploads\/([^/]+)$/.exec(pathname);
  if (bytesRoute && method === 'PUT') return putBytes(bytesRoute[1], headers, body);
  if (bytesRoute && method === 'GET') return getBytes(bytesRoute[1]);
  return undefined;
}

async function presign(headers, body, lookupUser) {
  const user = await lookupUser(headers);
  if (!user) return problem(401, 'Unauthorized', 'Sign in to upload files.');
  let input;
  try { input = JSON.parse(Buffer.from(body ?? '').toString('utf8')); } catch { return problem(400, 'Bad request', 'Send a JSON body.'); }
  const limit = UPLOAD_LIMITS[input?.purpose];
  if (!limit) return problem(422, 'Unprocessable', 'Unknown upload purpose.');
  if (!user.roles.some((role) => limit.roles.includes(role))) return problem(403, 'Forbidden', 'You cannot upload this file.');
  const now = Date.now();
  const recent = (presignLog.get(user.id) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= PRESIGNS_PER_MINUTE) return problem(429, 'Too many requests', 'Too many uploads. Try again in a minute.');
  presignLog.set(user.id, [...recent, now]);
  if (!limit.types.includes(input.contentType) || !Number.isFinite(input.size) || input.size <= 0 || input.size > limit.max) return problem(422, 'Unprocessable', limit.message);
  const uploadId = randomUUID();
  const objectKey = `${limit.folder}/${uploadId}.${extensionOf(input.fileName, input.contentType)}`;
  uploads.set(uploadId, { ownerId: user.id, purpose: input.purpose, contentType: input.contentType, size: input.size, fileName: String(input.fileName ?? ''), objectKey });
  return json(201, {
    uploadId, objectKey, uploadUrl: `/api/_mock/uploads/${uploadId}`, method: 'PUT',
    headers: { 'Content-Type': input.contentType }, expiresAt: new Date(now + 15 * 60_000).toISOString(),
  });
}

function putBytes(uploadId, headers, body) {
  const upload = uploads.get(uploadId);
  if (!upload) return problem(404, 'Not found', 'Unknown upload.');
  const bytes = body ? Buffer.from(body) : Buffer.alloc(0);
  const limit = UPLOAD_LIMITS[upload.purpose];
  if (!bytes.length || bytes.length > limit.max) return problem(422, 'Unprocessable', limit.message);
  if (headers.get('content-type') && headers.get('content-type') !== upload.contentType) return problem(422, 'Unprocessable', limit.message);
  upload.bytes = bytes;
  return new Response(null, { status: 200 });
}

function getBytes(uploadId) {
  const upload = uploads.get(uploadId);
  if (!upload?.bytes) return problem(404, 'Not found', 'Unknown upload.');
  return new Response(upload.bytes, { status: 200, headers: { 'Content-Type': upload.contentType, 'Cache-Control': 'private, max-age=300' } });
}

const unusable = () => problem(422, 'Unprocessable', 'This file cannot be used here.');

/**
 * Checks `{uploadId}` references on an entity write (contract §4): the upload exists and its bytes arrived (422),
 * belongs to the caller (403), has the field's purpose (422) and was not attached before (422). A retry with the same
 * `Idempotency-Key` may reuse its own uploads. Returns `{ error }` or `{ ids, commit }`.
 */
export function checkAttachments(references, { ownerId, purpose, idempotencyKey }) {
  const ids = [];
  for (const reference of references) {
    const upload = typeof reference?.uploadId === 'string' ? uploads.get(reference.uploadId) : undefined;
    if (!upload || !upload.bytes) return { error: unusable() };
    if (upload.ownerId !== ownerId) return { error: problem(403, 'Forbidden', 'You cannot use this file.') };
    if (upload.purpose !== purpose) return { error: unusable() };
    if (upload.usedBy && upload.usedBy !== idempotencyKey) return { error: unusable() };
    ids.push(reference.uploadId);
  }
  if (new Set(ids).size !== ids.length) return { error: unusable() };
  return { ids, commit: () => ids.forEach((id) => { uploads.get(id).usedBy = idempotencyKey ?? randomUUID(); }) };
}

/** Public URL a stored upload is served from (the read side keeps `string[]`). */
export const uploadUrl = (origin, uploadId) => `${origin}/api/_mock/uploads/${uploadId}`;
