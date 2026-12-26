// GEM28 owner lock: unlinking Google must not strip owner status from the unified owner row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const ROOT = new URL('../', import.meta.url);
const LIB = '';
const auth = await import(new URL(LIB + 'functions/api/_lib/auth.js', ROOT));
const { onRequest: adminHandler } = await import(new URL(LIB + 'functions/api/admin/[[path]].js', ROOT));
const { unlinkOAuthIdentity, upsertOAuthUser, linkOAuthIdentity, createSessionCookie, isUserAdmin } = auth;

function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  const dir = new URL(LIB + 'migrations/', ROOT);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try { sqlite.exec(readFileSync(new URL(f, dir), 'utf8')); } catch (e) { /* later migrations may repeat */ }
  }
  const wrap = (sql, bound = []) => ({
    bind(...p) { return wrap(sql, p.map((v) => (v === undefined ? null : v))); },
    async first(col) { const r = sqlite.prepare(sql).get(...bound); return r ? (col ? r[col] : { ...r }) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...bound).map((r) => ({ ...r })), success: true }; },
    async run() { const i = sqlite.prepare(sql).run(...bound); return { success: true, meta: { changes: i.changes } }; },
  });
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    async batch(st) { sqlite.exec('BEGIN'); try { const o = []; for (const s of st) o.push(await s.run()); sqlite.exec('COMMIT'); return o; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
  };
}

test('GEM28: owner keeps owner status after unlinking Google, and cannot be revoked', async () => {
  const env = { DB: createMockD1(), SESSION_SECRET: 'test-session-secret-at-least-32-chars-long!' };
  // Owner signs in with LINE first using a different LINE email, then links Google.
  const line = await upsertOAuthUser(env, { provider: 'line', providerSub: 'l-owner', email: 'line-owner@example.com', displayName: 'Owner LINE' });
  const linked = await linkOAuthIdentity(env, line.user.id, { provider: 'google', providerSub: 'g-owner', email: 'Isaiah.Overcomer@gmail.com', displayName: 'Isaiah' });
  assert.equal(linked.ok, true);
  const ids = async () => (await env.DB.prepare('SELECT * FROM user_identities WHERE user_id = ?').bind(line.user.id).all()).results;
  let row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(line.user.id).first();
  assert.equal(isUserAdmin(row, await ids(), env), true, 'owner is admin before unlink');

  const res = await unlinkOAuthIdentity(env, line.user.id, 'google');
  assert.equal(res.ok, true);
  row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(line.user.id).first();
  assert.equal(isUserAdmin(row, await ids(), env), true, 'owner is still admin after unlinking Google');

  // Another admin (via ADMIN_EMAILS) or the owner cannot revoke the owner row.
  const other = await upsertOAuthUser(env, { provider: 'google', providerSub: 'g-other', email: 'other-admin@example.com', displayName: 'Other' });
  env.ADMIN_EMAILS = 'other-admin@example.com';
  const cookie = (await createSessionCookie(other.user, new Request('https://x.test/'), env)).split(';')[0];
  const rv = await adminHandler({ request: new Request(`https://x.test/api/admin/users/${line.user.id}/revoke`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' }), env, params: { path: ['users', line.user.id, 'revoke'] } });
  assert.equal(rv.status, 403, 'revoking owner is rejected');
  row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(line.user.id).first();
  assert.notEqual(row.status, 'revoked');
});
