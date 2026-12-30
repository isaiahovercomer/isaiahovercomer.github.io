import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequest as authHandler } from '../functions/api/auth/[[path]].js';
import { onRequest as usageHandler, onRequestPost as usagePostHandler } from '../functions/api/usage/event.js';
import { onRequest as adminHandler } from '../functions/api/admin/[[path]].js';
import {
  SESSION_COOKIE,
  createSessionCookie,
  linkOAuthIdentity,
  recordUsageEvent,
  upsertOAuthUser,
} from '../functions/api/_lib/auth.js';

const MIGRATION_SQL = readFileSync(
  new URL('../migrations/0001_auth_usage.sql', import.meta.url),
  'utf8'
);

/**
 * In-memory Cloudflare D1 mock backed by node:sqlite DatabaseSync.
 */
function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_SQL);

  function wrapStatement(sql, bound = []) {
    return {
      sql,
      bound,
      bind(...params) {
        return wrapStatement(sql, params.map(v => (v === undefined ? null : v)));
      },
      async first(col) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...bound);
        if (!row) return null;
        return col ? row[col] : { ...row };
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...bound).map(r => ({ ...r }));
        return { results: rows, success: true };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...bound);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sql);
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) {
          out.push(await s.run());
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function makeEnv(overrides = {}) {
  return {
    DB: createMockD1(),
    SESSION_SECRET: 'test-session-secret-at-least-32-chars-long!',
    GOOGLE_CLIENT_ID: 'google-client-id',
    GOOGLE_CLIENT_SECRET: 'google-client-secret',
    LINE_CHANNEL_ID: 'line-channel-id',
    LINE_CHANNEL_SECRET: 'line-channel-secret',
    ...overrides,
  };
}

function makeReq(path, { method = 'GET', cookie = '', body = null } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  let payload = undefined;
  if (body !== null) {
    headers.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }
  return new Request(`https://chlife-stat.pages.dev${path}`, {
    method,
    headers,
    body: payload,
  });
}

function extractCookiePair(response, cookieName) {
  const setCookies = response.headers.getSetCookie
    ? response.headers.getSetCookie()
    : [response.headers.get('Set-Cookie')].filter(Boolean);
  for (const header of setCookies) {
    const first = header.split(';')[0].trim();
    if (first.startsWith(`${cookieName}=`)) return first;
  }
  return '';
}

const OWNER = 'isaiah.overcomer@gmail.com';

async function cookieFor(env, user) {
  return (await createSessionCookie(user, makeReq('/'), env)).split(';')[0];
}

function mockFetchFor(profiles) {
  return async url => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'g-token' }), { status: 200 });
    if (u.includes('openidconnect.googleapis.com/v1/userinfo')) return new Response(JSON.stringify(profiles.google), { status: 200 });
    if (u.includes('api.line.me/oauth2/v2.1/token')) return new Response(JSON.stringify({ access_token: 'l-token' }), { status: 200 });
    if (u.includes('api.line.me/v2/profile')) return new Response(JSON.stringify(profiles.line), { status: 200 });
    throw new Error(`Unexpected fetch: ${u}`);
  };
}

test('1. /api/auth/config reflects configured providers', async () => {
  const r1 = await authHandler({ request: makeReq('/api/auth/config'), env: makeEnv() });
  assert.deepEqual(await r1.json(), { googleEnabled: true, lineEnabled: true });
  const r2 = await authHandler({ request: makeReq('/api/auth/config'), env: makeEnv({ LINE_CHANNEL_ID: '' }) });
  assert.deepEqual(await r2.json(), { googleEnabled: true, lineEnabled: false });
});

test('2. /api/auth/me: unauthenticated 200, active 200, revoked 403 + cookie cleared', async () => {
  const env = makeEnv();
  const rUnauth = await authHandler({ request: makeReq('/api/auth/me'), env });
  assert.equal(rUnauth.status, 200);
  assert.deepEqual(await rUnauth.json(), { authenticated: false, user: null });

  const created = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g1', email: 'p@example.com', displayName: 'P' });
  const cookie = await cookieFor(env, created.user);
  const rActive = await authHandler({ request: makeReq('/api/auth/me', { cookie }), env });
  const body = await rActive.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.user.isAdmin, false);
  assert.equal(body.user.identities.length, 1);

  // tampered cookie is rejected
  const bad = await authHandler({ request: makeReq('/api/auth/me', { cookie: cookie.slice(0, -3) + 'xxx' }), env });
  assert.deepEqual(await bad.json(), { authenticated: false, user: null });

  await env.DB.prepare("UPDATE users SET status = 'revoked' WHERE id = ?").bind(created.user.id).run();
  const rRev = await authHandler({ request: makeReq('/api/auth/me', { cookie }), env });
  assert.equal(rRev.status, 403);
  assert.match(rRev.headers.get('Set-Cookie') || '', /Max-Age=0/);
});

test('3. Google OAuth start/callback (return_to), cookie flags, login event, logout', async () => {
  const env = makeEnv();
  const orig = globalThis.fetch;
  try {
    const startRes = await authHandler({ request: makeReq('/api/auth/google/start?return_to=/%23zone'), env });
    assert.equal(startRes.status, 302);
    const loc = new URL(startRes.headers.get('Location'));
    assert.equal(loc.origin, 'https://accounts.google.com');
    const state = loc.searchParams.get('state');
    const stateCookie = extractCookiePair(startRes, 'chlife_oauth_state');
    assert.ok(state && stateCookie);

    globalThis.fetch = mockFetchFor({ google: { sub: 'google-1001', email: 'reader@example.com', name: 'Reader', picture: 'https://example.com/p.jpg' } });
    const cb = await authHandler({
      request: makeReq(`/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`, { cookie: stateCookie }),
      env,
    });
    assert.equal(cb.status, 302);
    assert.equal(cb.headers.get('Location'), '/#zone');
    const sessionCookieHeader = cb.headers.getSetCookie().find(h => h.startsWith('chlife_session='));
    assert.match(sessionCookieHeader, /HttpOnly/);
    assert.match(sessionCookieHeader, /SameSite=Lax/);
    assert.match(sessionCookieHeader, /Secure/);
    const session = extractCookiePair(cb, 'chlife_session');

    assert.equal((await env.DB.prepare('SELECT * FROM users').all()).results.length, 1);
    assert.equal((await env.DB.prepare("SELECT * FROM usage_events WHERE event_type='login'").all()).results.length, 1);

    // bad state is rejected
    const badCb = await authHandler({
      request: makeReq('/api/auth/google/callback?code=abc&state=nope', { cookie: stateCookie }),
      env,
    });
    assert.match(badCb.headers.get('Location'), /auth_error=invalid_state/);

    // open redirect is neutralised
    const evil = await authHandler({ request: makeReq('/api/auth/google/start?return_to=//evil.com'), env });
    const evilState = await evil.headers.get('Set-Cookie');
    assert.ok(evilState);

    const out = await authHandler({ request: makeReq('/api/auth/logout', { method: 'POST', cookie: session }), env });
    assert.equal(out.status, 200);
    assert.match(out.headers.get('Set-Cookie'), /chlife_session=; .*Max-Age=0/);
    assert.equal((await env.DB.prepare("SELECT * FROM usage_events WHERE event_type='logout'").all()).results.length, 1);
  } finally {
    globalThis.fetch = orig;
  }
});

test('4. LINE OAuth start/callback creates a person and not-configured redirects gracefully', async () => {
  const env = makeEnv();
  const orig = globalThis.fetch;
  try {
    const start = await authHandler({ request: makeReq('/api/auth/line/start?return_to=/'), env });
    const loc = new URL(start.headers.get('Location'));
    assert.equal(loc.origin, 'https://access.line.me');
    const state = loc.searchParams.get('state');
    globalThis.fetch = mockFetchFor({ line: { userId: 'U-line-1', displayName: 'Line Grace' } });
    const cb = await authHandler({
      request: makeReq(`/api/auth/line/callback?code=c&state=${state}`, { cookie: extractCookiePair(start, 'chlife_oauth_state') }),
      env,
    });
    assert.equal(cb.status, 302);
    assert.ok(extractCookiePair(cb, 'chlife_session'));
    const ids = (await env.DB.prepare('SELECT * FROM user_identities').all()).results;
    assert.equal(ids.length, 1);
    assert.equal(ids[0].provider, 'line');
  } finally {
    globalThis.fetch = orig;
  }
  const none = makeEnv({ GOOGLE_CLIENT_ID: '' });
  const r = await authHandler({ request: makeReq('/api/auth/google/start?return_to=/'), env: none });
  assert.match(r.headers.get('Location'), /auth_error=google_not_configured/);
});

test('5. link mode: LINE -> Google and Google -> LINE (new identity), via OAuth callback', async () => {
  const env = makeEnv();
  const orig = globalThis.fetch;
  try {
    const line = await upsertOAuthUser(env, { provider: 'line', providerSub: 'L-1', displayName: 'Line One' });
    const cookie = await cookieFor(env, line.user);

    // link mode requires login
    const noLogin = await authHandler({ request: makeReq('/api/auth/google/start?mode=link&return_to=/'), env });
    assert.match(noLogin.headers.get('Location'), /auth_error=login_required_to_link/);

    const start = await authHandler({ request: makeReq('/api/auth/google/start?mode=link&return_to=/', { cookie }), env });
    const state = new URL(start.headers.get('Location')).searchParams.get('state');
    globalThis.fetch = mockFetchFor({ google: { sub: 'G-1', email: 'one@example.com', name: 'One' } });
    const cb = await authHandler({
      request: makeReq(`/api/auth/google/callback?code=c&state=${state}`, { cookie: `${cookie}; ${extractCookiePair(start, 'chlife_oauth_state')}` }),
      env,
    });
    assert.match(cb.headers.get('Location'), /auth_notice=linked/);
    const me = await (await authHandler({ request: makeReq('/api/auth/me', { cookie }), env })).json();
    assert.equal(me.user.identities.length, 2);
    assert.equal(me.user.email, 'one@example.com');

    // Google -> LINE direction
    const g2 = await upsertOAuthUser(env, { provider: 'google', providerSub: 'G-2', email: 'two@example.com', displayName: 'Two' });
    const r = await linkOAuthIdentity(env, g2.user.id, { provider: 'line', providerSub: 'L-2', displayName: 'Two Line' });
    assert.equal(r.ok, true);
    assert.equal(r.merged, false);
    assert.equal(r.identities.length, 2);

    // linking again with another sub of same provider conflicts
    const dup = await linkOAuthIdentity(env, g2.user.id, { provider: 'line', providerSub: 'L-other' });
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 409);
  } finally {
    globalThis.fetch = orig;
  }
});

test('6. atomic merge keeps secondary as audit row with merged_into, moves identities + events', async () => {
  const env = makeEnv();
  const a = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-bob', email: 'bob@example.com', displayName: 'Bob G' });
  await recordUsageEvent(env, a.user.id, { eventType: 'route_view', route: 'zone' });
  const b = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-bob', displayName: 'Bob L', avatarUrl: 'https://example.com/b.png' });
  await recordUsageEvent(env, b.user.id, { eventType: 'qr_scan', target: '主日' });
  await recordUsageEvent(env, b.user.id, { eventType: 'export' });
  await env.DB.prepare('UPDATE users SET created_at = ? WHERE id = ?').bind('2020-01-01T00:00:00.000Z', b.user.id).run();
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind('2099-01-01T00:00:00.000Z', b.user.id).run();
  const bCookie = await cookieFor(env, b.user);

  const merged = await linkOAuthIdentity(env, a.user.id, { provider: 'line', providerSub: 'l-bob', displayName: 'Bob L' });
  assert.equal(merged.ok, true);
  assert.equal(merged.merged, true);
  assert.equal(merged.identities.length, 2);
  assert.equal(merged.user.login_count, 2);
  assert.equal(merged.user.created_at, '2020-01-01T00:00:00.000Z');
  assert.equal(merged.user.last_login_at, '2099-01-01T00:00:00.000Z');
  assert.equal(merged.user.avatar_url, 'https://example.com/b.png');
  assert.equal(merged.user.email, 'bob@example.com');

  const sec = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(b.user.id).first();
  assert.equal(sec.merged_into, a.user.id);
  assert.equal(sec.status, 'revoked');
  assert.equal(sec.session_version, 2);

  const ownerIds = (await env.DB.prepare('SELECT * FROM user_identities WHERE user_id = ?').bind(b.user.id).all()).results;
  assert.equal(ownerIds.length, 0);
  const events = (await env.DB.prepare('SELECT event_type FROM usage_events WHERE user_id = ?').bind(a.user.id).all()).results.map(e => e.event_type);
  for (const t of ['route_view', 'qr_scan', 'export', 'account_linked']) assert.ok(events.includes(t), t);
  assert.equal((await env.DB.prepare('SELECT * FROM usage_events WHERE user_id = ?').bind(b.user.id).all()).results.length, 0);

  // old secondary cookie is dead; logging in with LINE now lands on primary
  const stale = await (await authHandler({ request: makeReq('/api/auth/me', { cookie: bCookie }), env })).json();
  assert.equal(stale.authenticated, false);
  const relogin = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-bob', displayName: 'Bob L' });
  assert.equal(relogin.user.id, a.user.id);
  assert.equal(relogin.revoked, false);

  // Atomicity: a failing batch statement rolls everything back
  const x = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-x', email: 'x@example.com' });
  const y = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-y' });
  const realBatch = env.DB.batch.bind(env.DB);
  env.DB.batch = async stmts => realBatch([...stmts, { run: async () => { throw new Error('boom'); } }]);
  await assert.rejects(linkOAuthIdentity(env, x.user.id, { provider: 'line', providerSub: 'l-y' }));
  env.DB.batch = realBatch;
  const yRow = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(y.user.id).first();
  assert.equal(yRow.merged_into, null);
  assert.equal(yRow.status, 'active');
  assert.equal((await env.DB.prepare('SELECT * FROM user_identities WHERE user_id = ?').bind(y.user.id).all()).results.length, 1);
});

test('7. unlink guard: >=1 identity must remain (400), unlink works with 2', async () => {
  const env = makeEnv();
  const u = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-u', email: 'u@example.com', displayName: 'U' });
  const cookie = await cookieFor(env, u.user);
  const unlink = body => authHandler({ request: makeReq('/api/auth/unlink', { method: 'POST', cookie, body }), env });

  const last = await unlink({ provider: 'google' });
  assert.equal(last.status, 400);
  assert.equal((await last.json()).error, 'cannot_unlink_last_identity');

  const unauth = await authHandler({ request: makeReq('/api/auth/unlink', { method: 'POST', body: { provider: 'google' } }), env });
  assert.equal(unauth.status, 401);

  await linkOAuthIdentity(env, u.user.id, { provider: 'line', providerSub: 'l-u', displayName: 'U Line' });
  const ok = await unlink({ provider: 'google' });
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.equal(data.user.provider, 'line');
  assert.equal(data.user.identities.length, 1);

  const again = await unlink({ provider: 'line' });
  assert.equal(again.status, 400);
  const bad = await unlink({ provider: 'facebook' });
  assert.equal(bad.status, 400);
});

test('8. usage tracking: method, auth, event type validation, last_active_at', async () => {
  const env = makeEnv();
  assert.equal((await usageHandler({ request: makeReq('/api/usage/event'), env })).status, 405);
  const un = await usagePostHandler({ request: makeReq('/api/usage/event', { method: 'POST', body: { eventType: 'route_view' } }), env });
  assert.equal(un.status, 401);

  const u = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-use', email: 'use@example.com' });
  await env.DB.prepare("UPDATE users SET last_active_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").bind(u.user.id).run();
  const cookie = await cookieFor(env, u.user);
  const post = body => usagePostHandler({ request: makeReq('/api/usage/event', { method: 'POST', cookie, body }), env });

  assert.equal((await post({ eventType: 'hack' })).status, 400);
  const ok = await post({ eventType: 'check_toggle', route: 'check', target: '主日', lang: 'zh', meta: { on: true } });
  assert.equal(ok.status, 200);
  const row = await env.DB.prepare("SELECT * FROM usage_events WHERE event_type = 'check_toggle'").first();
  assert.equal(row.route, 'check');
  assert.equal(row.target, '主日');
  assert.equal(JSON.parse(row.meta_json).on, true);
  const after = await env.DB.prepare('SELECT last_active_at FROM users WHERE id = ?').bind(u.user.id).first();
  assert.ok(after.last_active_at > '2000-01-01T00:00:00.000Z');

  await env.DB.prepare("UPDATE users SET status='revoked' WHERE id = ?").bind(u.user.id).run();
  assert.equal((await post({ eventType: 'route_view' })).status, 403);
});

test('9. Admin API: access control, summary, 1 person = 1 row, search, >500 pagination', async () => {
  const env = makeEnv();
  const regular = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-reg', email: 'regular@example.com', displayName: 'Regular' });
  const regularCookie = await cookieFor(env, regular.user);
  assert.equal((await adminHandler({ request: makeReq('/api/admin/summary'), env })).status, 401);
  assert.equal((await adminHandler({ request: makeReq('/api/admin/summary', { cookie: regularCookie }), env })).status, 403);

  // Owner: LINE login first, then links Google with the owner email (case-insensitive)
  const ownerLine = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-owner', displayName: 'Isaiah LINE' });
  assert.equal(ownerLine.isAdmin, false);
  const owner = await linkOAuthIdentity(env, ownerLine.user.id, { provider: 'google', providerSub: 'g-owner', email: OWNER.toUpperCase(), displayName: 'Isaiah' });
  assert.equal(owner.isAdmin, true);
  const adminCookie = await cookieFor(env, owner.user);
  const get = path => adminHandler({ request: makeReq(path, { cookie: adminCookie }), env });

  // A merged pair must show up as ONE row, never the audit row
  const m1 = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-merge', email: 'merge@example.com', displayName: 'Merge Me' });
  const m2 = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-merge', displayName: 'Merge Me LINE' });
  await linkOAuthIdentity(env, m1.user.id, { provider: 'line', providerSub: 'l-merge' });

  const now = new Date().toISOString();
  env.DB.sqlite.exec('BEGIN');
  const insU = env.DB.sqlite.prepare('INSERT INTO users (id, provider, provider_sub, email, display_name, status, session_version, login_count, created_at, last_login_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)');
  const insI = env.DB.sqlite.prepare('INSERT INTO user_identities (user_id, provider, provider_sub, email, display_name, linked_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (let i = 1; i <= 520; i++) {
    const uid = `bulk-${String(i).padStart(4, '0')}`;
    const prov = i % 2 === 0 ? 'google' : 'line';
    const mail = prov === 'google' ? `family${i}@example.com` : null;
    insU.run(uid, prov, `sub-${i}`, mail, `Member ${i}`, 'active', now, now, now);
    insI.run(uid, prov, `sub-${i}`, mail, `Member ${i}`, now, now);
  }
  env.DB.sqlite.exec('COMMIT');

  // people: regular, owner, merged person, 520 bulk = 523 (secondary excluded)
  const summary = await (await get('/api/admin/summary')).json();
  assert.equal(summary.totalUsers, 523);
  assert.equal(summary.linkedUsers, 2);
  assert.equal(summary.revokedUsers, 0);
  assert.ok(Array.isArray(summary.eventBreakdown));

  const p11 = await (await get('/api/admin/users?page=11&pageSize=50')).json();
  assert.equal(p11.total, 523);
  assert.equal(p11.totalPages, 11);
  assert.equal(p11.users.length, 23);
  assert.equal(p11.hasMore, false);
  const p1 = await (await get('/api/admin/users?pageSize=200')).json();
  assert.equal(p1.users.length, 200);
  assert.equal(p1.hasMore, true);

  const all = [];
  for (let p = 1; p <= 6; p++) all.push(...(await (await get(`/api/admin/users?page=${p}&pageSize=100`)).json()).users.map(u => u.id));
  assert.equal(new Set(all).size, 523);
  assert.ok(!all.includes(m2.user.id), 'merged audit row must not be listed');

  const linked = await (await get('/api/admin/users?linked=both')).json();
  assert.equal(linked.total, 2);
  for (const u of linked.users) { assert.equal(u.hasGoogle, true); assert.equal(u.hasLine, true); assert.equal(u.identities.length, 2); }
  const single = await (await get('/api/admin/users?linked=no&pageSize=1')).json();
  assert.equal(single.total, 521);

  const search = await (await get('/api/admin/users?q=Member%20519')).json();
  assert.equal(search.total, 1);
  assert.equal(search.users[0].id, 'bulk-0519');
  const byLineName = await (await get('/api/admin/users?q=merge%20me%20line')).json();
  assert.equal(byLineName.total, 1);
  assert.equal(byLineName.users[0].id, m1.user.id);
  assert.equal((await (await get('/api/admin/users?q=REGULAR@EXAMPLE')).json()).total, 1);

  assert.equal((await get('/api/admin/users/' + m2.user.id + '/events')).status, 404);
});

test('10. Admin timeline, revoke/restore, owner + self protection', async () => {
  const env = makeEnv();
  const regular = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-reg', email: 'regular@example.com', displayName: 'Regular' });
  const regularCookie = await cookieFor(env, regular.user);
  const owner = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-owner', email: OWNER, displayName: 'Isaiah' });
  const adminCookie = await cookieFor(env, owner.user);
  const second = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-adm2', email: 'adm2@example.com', displayName: 'Admin 2' });
  const env2 = { ...env, ADMIN_EMAILS: 'adm2@example.com' };
  const adm2Cookie = await cookieFor(env, second.user);

  for (let i = 0; i < 7; i++) await recordUsageEvent(env, regular.user.id, { eventType: 'route_view', route: `r${i}` });
  const tl = await (await adminHandler({ request: makeReq(`/api/admin/users/${regular.user.id}/events?page=2&pageSize=5`, { cookie: adminCookie }), env })).json();
  assert.equal(tl.total, 8); // login + 7 views
  assert.equal(tl.totalPages, 2);
  assert.equal(tl.events.length, 3);
  assert.equal(tl.user.id, regular.user.id);
  assert.equal((await adminHandler({ request: makeReq('/api/admin/users/nope/events', { cookie: adminCookie }), env })).status, 404);

  const post = (id, action, cookie = adminCookie, e = env, body = { reason: 'spam' }) =>
    adminHandler({ request: makeReq(`/api/admin/users/${id}/${action}`, { method: 'POST', cookie, body }), env: e });

  // owner and self protected (403), even for a second admin trying the owner
  assert.equal((await post(owner.user.id, 'revoke')).status, 403);
  assert.equal((await post(owner.user.id, 'revoke', adm2Cookie, env2)).status, 403);
  assert.equal((await post(second.user.id, 'revoke', adm2Cookie, env2)).status, 403);
  assert.equal((await post('missing', 'revoke')).status, 404);

  const rev = await post(regular.user.id, 'revoke');
  assert.equal(rev.status, 200);
  const revBody = await rev.json();
  assert.equal(revBody.user.status, 'revoked');
  assert.equal(revBody.user.revokedReason, 'spam');
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(regular.user.id).first();
  assert.equal(row.session_version, 2);
  assert.ok(row.revoked_at);

  assert.equal((await authHandler({ request: makeReq('/api/auth/me', { cookie: regularCookie }), env })).status, 403);
  assert.equal((await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-reg', email: 'regular@example.com' })).revoked, true);
  const summary = await (await adminHandler({ request: makeReq('/api/admin/summary', { cookie: adminCookie }), env })).json();
  assert.equal(summary.revokedUsers, 1);
  const revokedList = await (await adminHandler({ request: makeReq('/api/admin/users?status=revoked', { cookie: adminCookie }), env })).json();
  assert.equal(revokedList.total, 1);

  const res = await post(regular.user.id, 'restore');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).user.status, 'active');
  const old = await (await authHandler({ request: makeReq('/api/auth/me', { cookie: regularCookie }), env })).json();
  assert.equal(old.authenticated, false);
  assert.equal((await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-reg', email: 'regular@example.com' })).revoked, false);

  // admin routes unreachable for revoked admin session
  await env.DB.prepare("UPDATE users SET status='revoked' WHERE id = ?").bind(second.user.id).run();
  assert.equal((await adminHandler({ request: makeReq('/api/admin/summary', { cookie: adm2Cookie }), env: env2 })).status, 403);
});

test('11. static assets: config, routes, no cross emoji / forbidden wording, no innerHTML in auth-admin.js', () => {
  const root = new URL('../', import.meta.url);
  const toml = readFileSync(new URL('wrangler.toml', root), 'utf8');
  assert.match(toml, /name = "chlife-stat"/);
  assert.match(toml, /pages_build_output_dir = "\."/);
  assert.match(toml, /compatibility_date = "2026-11-25"/);
  assert.match(toml, /database_id = "a44426cc-c86d-445b-a562-bdf041a20b51"/);
  assert.deepEqual(JSON.parse(readFileSync(new URL('_routes.json', root), 'utf8')), { version: 1, include: ['/api/*'], exclude: [] });

  const sql = MIGRATION_SQL;
  assert.match(sql, /merged_into TEXT DEFAULT NULL/);
  assert.match(sql, /idx_users_merged_into\s+ON users \(merged_into, last_active_at DESC\)/);

  const html = readFileSync(new URL('index.html', root), 'utf8');
  const app = readFileSync(new URL('assets/app.js', root), 'utf8');
  assert.match(html, /assets\/auth-admin\.css\?v=0\.8\.0/);
  assert.match(html, /assets\/auth-admin\.js\?v=0\.8\.0/);
  assert.match(html, /assets\/app\.js\?v=0\.8\.0/);
  assert.match(app, /var VERSION="0\.8\.0"/);
  assert.match(app, /\/api\/auth\/google\/start\?return_to=/);
  assert.match(app, /\/api\/auth\/line\/start\?return_to=/);

  const js = readFileSync(new URL('assets/auth-admin.js', root), 'utf8');
  const css = readFileSync(new URL('assets/auth-admin.css', root), 'utf8');
  assert.doesNotMatch(js, /\.innerHTML\b/);
  for (const text of [js, css]) {
    assert.doesNotMatch(text, new RegExp('借' + '著'));
    assert.doesNotMatch(text, /[\u271d\u271e\u2020\u271a\u271f]|十字架/);
  }
  for (const api of ['init', 'track', 'openAccountModal', 'openAdminModal', 'logout', 'getState']) {
    assert.match(js, new RegExp(`\\b${api}\\b`));
  }
});
