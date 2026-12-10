import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockServer } from '../dist/server.mjs';

test('mock HTTP server accepts the demo login and serves catalog data', async (context) => {
  const server = createMockServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: '0900000001', password: 'demo123' }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('access-control-expose-headers'), 'X-Mock-OTP');
  assert.ok((await login.json()).accessToken);

  const catalog = await fetch(`${base}/api/catalog/products?page=0&size=5`);
  assert.equal(catalog.status, 200);
  const result = await catalog.json();
  assert.ok(Array.isArray(result.content));
  assert.ok(result.content.length > 0);
});

async function start(context) {
  const server = createMockServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  await fetch(`${base}/__reset`, { method: 'POST' }); // each test starts with an empty upload store and the seed data
  return base;
}

async function signIn(base, login = '0900000001') {
  const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login, password: 'demo123' }) });
  assert.equal(response.status, 200);
  return (await response.json()).accessToken;
}

const presign = (base, token, body) => fetch(`${base}/api/uploads/presign`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const photo = { purpose: 'RETURN_PHOTO', contentType: 'image/jpeg', size: 1000, fileName: 'a.jpg' };

test('presign enforces sign-in, type, size and role (uploads contract §1)', async (context) => {
  const base = await start(context);
  assert.equal((await presign(base, undefined, photo)).status, 401);
  const token = await signIn(base);
  const tooBig = await presign(base, token, { ...photo, size: 6 * 1024 * 1024 });
  assert.equal(tooBig.status, 422);
  assert.equal((await tooBig.json()).detail, 'Images must be JPG, PNG or WebP, up to 5 MB.');
  assert.equal((await presign(base, token, { ...photo, contentType: 'image/gif' })).status, 422);
  const forbidden = await presign(base, token, { ...photo, purpose: 'PRODUCT_IMAGE' });
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).detail, 'You cannot upload this file.');
  const ok = await presign(base, token, photo);
  assert.equal(ok.status, 201);
  const created = await ok.json();
  assert.equal(created.method, 'PUT');
  assert.deepEqual(created.headers, { 'Content-Type': 'image/jpeg' });
  assert.match(created.objectKey, /^return-evidence\/.+\.jpg$/);
});

test('presign is limited to 30 per minute per user', async (context) => {
  const base = await start(context);
  const token = await signIn(base);
  for (let index = 0; index < 30; index += 1) assert.equal((await presign(base, token, photo)).status, 201);
  const limited = await presign(base, token, photo);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).detail, 'Too many uploads. Try again in a minute.');
});

test('PUT stores the bytes and a return takes the upload by reference, once', async (context) => {
  const base = await start(context);
  const token = await signIn(base);
  const auth = { Authorization: `Bearer ${token}` };
  const orders = await (await fetch(`${base}/api/me/orders?page=0&size=50`, { headers: auth })).json();
  const delivered = orders.content?.find((order) => order.status === 'DELIVERED');
  if (!delivered) return context.skip('no delivered order in the seed');
  const returnable = await (await fetch(`${base}/api/me/orders/${delivered.id}/returnable`, { headers: auth })).json();
  if (!returnable.eligible) return context.skip('seed order is not returnable');

  const created = await (await presign(base, token, photo)).json();
  // Not attachable before its bytes arrive.
  const body = (uploadId) => JSON.stringify({ orderId: delivered.id, items: [{ orderItemId: returnable.items[0].orderItemId, quantity: 1 }], reason: 'DAMAGED', refundTo: 'WALLET', photos: [{ uploadId }] });
  const send = (uploadId, key) => fetch(`${base}/api/me/returns`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: body(uploadId) });
  assert.equal((await send(created.uploadId, 'k-early')).status, 422);

  const put = await fetch(`${base}${created.uploadUrl}`, { method: 'PUT', headers: created.headers, body: new Uint8Array([1, 2, 3]) });
  assert.equal(put.status, 200);
  const served = await fetch(`${base}${created.uploadUrl}`);
  assert.equal(served.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await served.arrayBuffer())], [1, 2, 3]);

  const first = await send(created.uploadId, 'k-1');
  assert.equal(first.status, 201);
  assert.equal((await first.json()).photos.length, 1);
  assert.equal((await send(created.uploadId, 'k-1')).status, 201, 'the same Idempotency-Key may retry');
  assert.equal((await send(created.uploadId, 'k-2')).status, 422, 'an attached upload cannot be reused');
});

test('someone else\'s upload is a 403 on attach', async (context) => {
  const base = await start(context);
  const owner = await signIn(base, '0900000001');
  const created = await (await presign(base, owner, photo)).json();
  await fetch(`${base}${created.uploadUrl}`, { method: 'PUT', headers: created.headers, body: new Uint8Array([9]) });
  const other = await signIn(base, '0900000002').catch(() => undefined);
  if (!other) return context.skip('second demo user not seeded');
  const response = await fetch(`${base}/api/me/returns`, { method: 'POST', headers: { Authorization: `Bearer ${other}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'x' }, body: JSON.stringify({ orderId: 'o', items: [], reason: 'DAMAGED', refundTo: 'WALLET', photos: [{ uploadId: created.uploadId }] }) });
  assert.equal(response.status, 403);
});

test('sessions list, revoke one, sign out others (TASK-032 M-52)', async (context) => {
  const base = await start(context);
  assert.equal((await fetch(`${base}/api/me/sessions`)).status, 401);
  const token = await signIn(base);
  const auth = { Authorization: `Bearer ${token}` };
  const list = await (await fetch(`${base}/api/me/sessions`, { headers: auth })).json();
  assert.equal(list[0].current, true);
  assert.equal(list.length, 3);
  assert.equal((await fetch(`${base}/api/me/sessions/current`, { method: 'DELETE', headers: auth })).status, 422);
  assert.equal((await fetch(`${base}/api/me/sessions/sess-ipad`, { method: 'DELETE', headers: auth })).status, 204);
  assert.equal((await fetch(`${base}/api/me/sessions/sess-ipad`, { method: 'DELETE', headers: auth })).status, 404);
  assert.equal((await fetch(`${base}/api/me/sessions/sign-out-others`, { method: 'POST', headers: auth })).status, 204);
  assert.equal((await (await fetch(`${base}/api/me/sessions`, { headers: auth })).json()).length, 1);
});
