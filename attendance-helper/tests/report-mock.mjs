// 週報表測試共用：以 node:sqlite 模擬 Cloudflare D1（與 auth-admin.test.mjs 同一種做法）
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { SESSION_COOKIE, createSessionCookie, upsertOAuthUser } from '../functions/api/_lib/auth.js';

const MIGRATION_SQL = readFileSync(new URL('../migrations/0001_auth_usage.sql', import.meta.url), 'utf8');

export function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_SQL);
  function wrap(sql, bound = []) {
    return {
      bind: (...params) => wrap(sql, params.map((v) => (v === undefined ? null : v))),
      async first(col) {
        const row = sqlite.prepare(sql).get(...bound);
        if (!row) return null;
        return col ? row[col] : { ...row };
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...bound).map((r) => ({ ...r })), success: true };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...bound);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
    };
  }
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

export function makeEnv(overrides = {}) {
  return { DB: createMockD1(), SESSION_SECRET: 'test-session-secret-at-least-32-chars-long!', ...overrides };
}

export function makeReq(path, { method = 'GET', cookie = '', body = null, csrf = true } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  let payload;
  if (body !== null) {
    headers.set('Content-Type', 'application/json');
    if (csrf) headers.set('X-Chlife-Request', '1');
    payload = JSON.stringify(body);
  }
  return new Request(`https://chlife-stat.pages.dev${path}`, { method, headers, body: payload });
}

/** 建立一個已登入的使用者，回傳 { user, cookie } */
export async function login(env, { email = 'user@example.com', name = '測試弟兄', provider = 'google', sub = 'sub-' + Math.random().toString(36).slice(2) } = {}) {
  const res = await upsertOAuthUser(env, { provider, providerSub: sub, email, displayName: name, avatarUrl: null });
  const user = res.user || res;
  const setCookie = await createSessionCookie(user, makeReq('/'), env);
  const token = String(setCookie).split(';')[0].split('=').slice(1).join('=');
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}
