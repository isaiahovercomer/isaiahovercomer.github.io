import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { SITE, recordLoginGeo } from '../functions/api/_lib/login-geo.js';

const MIGRATION_SQL = readFileSync(new URL('../migrations/0004_login_geo.sql', import.meta.url), 'utf8');

/**
 * 藉著 node:sqlite 模擬 Cloudflare D1，供 login_geo 單元測試使用。
 */
function createMockD1({ applyMigration = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  if (applyMigration) sqlite.exec(MIGRATION_SQL);

  function wrapStatement(sql, bound = []) {
    return {
      bind(...params) {
        return wrapStatement(sql, params.map(v => (v === undefined ? null : v)));
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...bound);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        return { results: stmt.all(...bound).map(r => ({ ...r })), success: true };
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sql);
    },
  };
}

test('1. 有效國家代碼會寫入一筆 login_geo 記錄（並轉成大寫）', async () => {
  assert.equal(SITE, 'chlife-stat');
  const db = createMockD1();
  const before = Date.now();
  await recordLoginGeo({ cf: { country: 'tw' } }, { DB: db }, 'google');
  const after = Date.now();

  const rows = db.sqlite.prepare('SELECT site, provider, country, at FROM login_geo').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].site, 'chlife-stat');
  assert.equal(rows[0].provider, 'google');
  assert.equal(rows[0].country, 'TW');
  assert.ok(rows[0].at >= before && rows[0].at <= after);
});

test('2. 缺少 cf、非兩碼格式、XX 或 T1 不會寫入記錄', async () => {
  const db = createMockD1();
  const invalidRequests = [
    null,
    {},
    { cf: {} },
    { cf: { country: '' } },
    { cf: { country: 'XX' } },
    { cf: { country: 'xx' } },
    { cf: { country: 'T1' } },
    { cf: { country: 't1' } },
    { cf: { country: 'USA' } },
    { cf: { country: '12' } },
  ];

  for (const req of invalidRequests) {
    await recordLoginGeo(req, { DB: db }, 'line');
  }

  const rows = db.sqlite.prepare('SELECT * FROM login_geo').all();
  assert.equal(rows.length, 0);
});

test('3. env.DB 不存在、資料表未建立或 DB 拋出例外時皆不拋錯', async () => {
  // 缺少 DB
  await assert.doesNotReject(() => recordLoginGeo({ cf: { country: 'JP' } }, {}, 'google'));
  await assert.doesNotReject(() => recordLoginGeo({ cf: { country: 'JP' } }, null, 'google'));

  // 資料表不存在
  const dbNoTable = createMockD1({ applyMigration: false });
  await assert.doesNotReject(() =>
    recordLoginGeo({ cf: { country: 'JP' } }, { DB: dbNoTable }, 'google')
  );

  // Mock DB 主動丟出例外
  const throwingDb = {
    prepare() {
      throw new Error('simulated D1 failure');
    },
  };
  await assert.doesNotReject(() =>
    recordLoginGeo({ cf: { country: 'US' } }, { DB: throwingDb }, 'line')
  );
});

test('4. migration SQL 可重複執行且不影響資料表運作', async () => {
  const db = createMockD1();
  assert.doesNotThrow(() => db.sqlite.exec(MIGRATION_SQL));

  await recordLoginGeo({ cf: { country: 'SG' } }, { DB: db }, 'line');
  const rows = db.sqlite.prepare('SELECT site, provider, country FROM login_geo').all();
  assert.equal(rows.length, 1);
  assert.deepEqual(
    { site: rows[0].site, provider: rows[0].provider, country: rows[0].country },
    { site: 'chlife-stat', provider: 'line', country: 'SG' }
  );
});
