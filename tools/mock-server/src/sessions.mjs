/**
 * Active sessions for the Security screen (TASK-032 M-52). The web mock has no session list, so the shared mock server
 * answers `/api/me/sessions*` itself. State is in memory and per user; `/__reset` clears it.
 *
 * GET    /api/me/sessions               -> 200 [{ id, device, platform, location, lastActiveAt, current }]
 * DELETE /api/me/sessions/{id}          -> 204 | 404 unknown | 422 it is the current session
 * POST   /api/me/sessions/sign-out-others -> 204
 * POST   /api/me/sessions/sign-out-all  -> 204 (the app then discards its own tokens)
 * Errors are RFC 7807 problem+json; no token or an unknown token -> 401.
 */
const problem = (status, title, detail) => new Response(JSON.stringify({ title, status, detail }), { status, headers: { 'Content-Type': 'application/problem+json' } });
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const minutes = (count) => new Date(Date.now() - count * 60_000).toISOString();

const others = new Map();

function seed() {
  return [
    { id: 'sess-ipad', device: 'iPad Air', platform: 'iOS', location: 'Ho Chi Minh City', lastActiveAt: minutes(95) },
    { id: 'sess-pixel', device: 'Pixel 8', platform: 'Android', location: 'Da Nang', lastActiveAt: minutes(60 * 30) },
  ];
}

export function resetSessions() { others.clear(); }

/** Returns a Response for a sessions route, or undefined when the request is not one. */
export async function handleSessionsRoute(method, pathname, headers, getUser) {
  const match = /^\/api\/me\/sessions(?:\/([^/]+))?$/.exec(pathname);
  if (!match) return undefined;
  const user = await getUser(headers);
  if (!user) return problem(401, 'Unauthorized', 'Sign in required.');
  if (!others.has(user.id)) others.set(user.id, seed());
  const list = others.get(user.id);
  const sub = match[1];
  if (!sub && method === 'GET') {
    const current = { id: 'current', device: 'This device', platform: 'Mobile app', location: 'Ho Chi Minh City', lastActiveAt: new Date().toISOString(), current: true };
    return json([current, ...list.map((item) => ({ ...item, current: false }))]);
  }
  if (sub === 'sign-out-others' && method === 'POST') { others.set(user.id, []); return new Response(null, { status: 204 }); }
  if (sub === 'sign-out-all' && method === 'POST') { others.set(user.id, []); return new Response(null, { status: 204 }); }
  if (sub && method === 'DELETE') {
    if (sub === 'current') return problem(422, 'Unprocessable', 'Use Sign out to leave this device.');
    if (!list.some((item) => item.id === sub)) return problem(404, 'Not found', 'This session is already gone.');
    others.set(user.id, list.filter((item) => item.id !== sub));
    return new Response(null, { status: 204 });
  }
  return problem(405, 'Method not allowed', 'Unsupported method.');
}
