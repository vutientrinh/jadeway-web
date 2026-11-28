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
