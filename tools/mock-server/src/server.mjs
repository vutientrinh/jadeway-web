import { createServer as createHttpServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { getResponse } from 'msw';
import { handleSessionsRoute, resetSessions } from './sessions.mjs';
import { checkAttachments, handleUploadRoute, isUploadBytesPath, MAX_UPLOAD_BODY, resetUploads, seedUpload, uploadUrl } from './uploads.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const storageFile = resolve(root, '.data', 'local-storage.json');
await mkdir(dirname(storageFile), { recursive: true });

class FileLocalStorage {
  #values;
  constructor(values = {}) { this.#values = values; }
  getItem(key) { return Object.hasOwn(this.#values, key) ? this.#values[key] : null; }
  setItem(key, value) { this.#values[key] = String(value); this.#save(); }
  removeItem(key) { delete this.#values[key]; this.#save(); }
  clear() { this.#values = {}; this.#save(); }
  #save() { writeFileSync(storageFile, JSON.stringify(this.#values, null, 2), 'utf8'); }
}

let savedValues = {};
try { savedValues = JSON.parse(await readFile(storageFile, 'utf8')); } catch { /* first run */ }
globalThis.localStorage = new FileLocalStorage(savedValues);
globalThis.window = { location: { origin: 'http://localhost:4010' } };
globalThis.location = globalThis.window.location;
if (!globalThis.crypto?.randomUUID) globalThis.crypto = webcrypto;

const [{ handlers }, { resetDB }, { resetBanking }, { resetCommerceDB }, { resetAdminMarketplace }] = await Promise.all([
  import('../../../frontend/src/mocks/handlers/index.ts'),
  import('../../../frontend/src/mocks/db.ts'),
  import('../../../frontend/src/mocks/banking.ts'),
  import('../../../frontend/src/mocks/commerce/db.ts'),
  import('../../../frontend/src/mocks/admin-marketplace/state.ts'),
]);

export async function resetMocks() {
  globalThis.localStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  resetUploads();
  resetSessions();
  seedVideoUpload();
  return { ok: true };
}

/**
 * Demo video for the PDP: set `MOCK_SEED_VIDEO=<path to an .mp4>` (and optionally `MOCK_SEED_VIDEO_SECONDS`, default 3) and the
 * first catalog product's detail carries `video: {url, posterUrl, durationSeconds}`. There are no binary assets in the repo,
 * so nothing is seeded without that variable (uploads contract §5).
 */
function seedVideoUpload() {
  const file = process.env.MOCK_SEED_VIDEO;
  if (!file) return;
  try { seedUpload('seed-video', { contentType: 'video/mp4', bytes: readFileSync(file) }); } catch { console.error(`MOCK_SEED_VIDEO: cannot read ${file}`); }
}
seedVideoUpload();
let seedVideoSlug;

async function withSeedVideo(response, origin) {
  if (!process.env.MOCK_SEED_VIDEO || !response.ok) return response;
  const product = await response.clone().json();
  if (!seedVideoSlug) {
    const list = await getResponse(handlers, new Request('http://localhost:4010/api/catalog/products?page=0&size=1'));
    seedVideoSlug = (await list?.json())?.content?.[0]?.slug ?? '';
  }
  if (product?.slug !== seedVideoSlug) return response;
  const poster = product.images?.[0] ?? product.imageUrl ?? '';
  const video = { url: uploadUrl(origin, 'seed-video'), posterUrl: poster, durationSeconds: Number(process.env.MOCK_SEED_VIDEO_SECONDS ?? 3) };
  return new Response(JSON.stringify({ ...product, video }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export async function handleRequest(method, url, headers = {}, body) {
  const requestUrl = new URL(url, 'http://localhost:4010');
  if (requestUrl.pathname === '/__reset' && method === 'POST') {
    await resetMocks();
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  const origin = `http://${headers instanceof Headers ? headers.get('host') ?? 'localhost:4010' : headers.host ?? 'localhost:4010'}`;
  const headerBag = headers instanceof Headers ? headers : new Headers(headers);
  const uploadResponse = await handleUploadRoute(method, requestUrl.pathname, headerBag, body, origin, (bag) => currentUser(bag));
  if (uploadResponse) return uploadResponse;
  const sessionsResponse = await handleSessionsRoute(method, requestUrl.pathname, headerBag, (bag) => currentUser(bag));
  if (sessionsResponse) return sessionsResponse;
  if (method === 'POST' && requestUrl.pathname === '/api/me/returns') {
    const checked = await attachReturnPhotos(headerBag, body, origin);
    if (checked?.error) return checked.error;
    if (checked) {
      const rewritten = new Headers(headerBag);
      rewritten.delete('content-length');
      const response = await forward(method, requestUrl, rewritten, checked.body);
      if (response.ok) checked.commit();
      return response;
    }
  }
  const response = await forward(method, requestUrl, headers, body);
  return method === 'GET' && /^\/api\/catalog\/products\/[^/]+$/.test(requestUrl.pathname) ? withSeedVideo(response, origin) : response;
}

/** Who is calling: `{ id, roles }` from `GET /api/me`, or undefined when the token is missing or unknown. */
async function currentUser(headers) {
  const authorization = headers.get('authorization');
  if (!authorization) return undefined;
  const response = await getResponse(handlers, new Request('http://localhost:4010/api/me', { headers: { Authorization: authorization } }));
  if (!response?.ok) return undefined;
  const me = await response.json();
  return me?.id ? { id: me.id, roles: me.roles ?? [] } : undefined;
}

/**
 * `POST /me/returns` carries `photos: [{uploadId}]` (contract §4). The shopper API keeps storing photo strings, so the
 * references are checked (owner, purpose, not reused) and swapped for the URLs the bytes are served from.
 * Plain strings still pass through. Returns undefined when there is nothing to check.
 */
async function attachReturnPhotos(headers, body, origin) {
  let input;
  try { input = JSON.parse(Buffer.from(body ?? '').toString('utf8')); } catch { return undefined; }
  if (!Array.isArray(input?.photos) || !input.photos.some((photo) => photo && typeof photo === 'object')) return undefined;
  const user = await currentUser(headers);
  if (!user) return undefined; // the shopper guard answers 401
  if (input.photos.some((photo) => typeof photo === 'string')) return { error: new Response(JSON.stringify({ title: 'Unprocessable', status: 422, detail: 'This file cannot be used here.' }), { status: 422, headers: { 'Content-Type': 'application/problem+json' } }) };
  const checked = checkAttachments(input.photos, { ownerId: user.id, purpose: 'RETURN_PHOTO', idempotencyKey: headers.get('idempotency-key') ?? undefined });
  if (checked.error) return checked;
  return { body: Buffer.from(JSON.stringify({ ...input, photos: checked.ids.map((id) => uploadUrl(origin, id)) })), commit: checked.commit };
}

async function forward(method, requestUrl, headers, body) {
  const request = new Request(`http://localhost:4010${requestUrl.pathname}${requestUrl.search}`, {
    method,
    headers,
    ...(body !== undefined && method !== 'GET' && method !== 'HEAD' ? { body } : {}),
  });
  return (await getResponse(handlers, request)) ?? new Response(JSON.stringify({ title: 'Not found', status: 404 }), {
    status: 404,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

export function createMockServer() {
  return createHttpServer(async (incoming, outgoing) => {
    const started = Date.now();
    const method = incoming.method ?? 'GET';
    const url = incoming.url ?? '/';
    const logPath = new URL(url, 'http://localhost').pathname;
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type,Idempotency-Key,X-Mock-Device',
      'Access-Control-Expose-Headers': 'X-Mock-OTP',
      'Access-Control-Max-Age': '86400',
    };
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
        else if (value !== undefined) headers.set(key, value);
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > (isUploadBytesPath(logPath) ? MAX_UPLOAD_BODY : 2 * 1024 * 1024)) {
          outgoing.writeHead(413, cors).end(JSON.stringify({ title: 'Request too large', status: 413 }));
          console.log(`${method} ${logPath} 413 ${Date.now() - started}ms`);
          return;
        }
        chunks.push(chunk);
      }
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const response = await handleRequest(method, url, headers, body);
      const responseHeaders = { ...cors };
      response.headers.forEach((value, key) => { responseHeaders[key] = value; });
      const payload = Buffer.from(await response.arrayBuffer());
      if (!responseHeaders['content-length']) responseHeaders['Content-Length'] = String(payload.length);
      outgoing.writeHead(response.status, responseHeaders).end(payload);
      console.log(`${method} ${logPath} ${response.status} ${Date.now() - started}ms`);
    } catch (error) {
      console.error(`${method} ${logPath} 500 ${Date.now() - started}ms`, error instanceof Error ? error.message : 'Unknown error');
      outgoing.writeHead(500, { ...cors, 'Content-Type': 'application/problem+json' }).end(JSON.stringify({ title: 'Mock server failure', status: 500 }));
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4010);
  const server = createMockServer();
  server.listen(port, '0.0.0.0', () => console.log(`Mock API listening on http://0.0.0.0:${port}/api`));
}
