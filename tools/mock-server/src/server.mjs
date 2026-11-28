import { createServer as createHttpServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { getResponse } from 'msw';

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
  return { ok: true };
}

export async function handleRequest(method, url, headers = {}, body) {
  const requestUrl = new URL(url, 'http://localhost:4010');
  if (requestUrl.pathname === '/__reset' && method === 'POST') {
    await resetMocks();
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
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
        if (size > 2 * 1024 * 1024) {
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
