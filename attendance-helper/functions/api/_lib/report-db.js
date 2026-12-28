// 週報表 — D1 存取。資料表在第一次請求時自動建立（CREATE TABLE IF NOT EXISTS），不必另外跑 migration。
import { SEED } from './report-seed.js';

const DDL = [
  `CREATE TABLE IF NOT EXISTS report_units (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    owner_id TEXT,
    is_public INTEGER NOT NULL DEFAULT 1,
    schema_json TEXT NOT NULL DEFAULT '{}',
    source_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_report_units_owner ON report_units (owner_id, updated_at DESC)',
  `CREATE TABLE IF NOT EXISTS report_weeks (
    unit_id TEXT NOT NULL,
    week_start TEXT NOT NULL,
    week_end TEXT NOT NULL,
    as_of TEXT,
    derived INTEGER NOT NULL DEFAULT 0,
    values_json TEXT NOT NULL,
    source TEXT,
    updated_by TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (unit_id, week_start)
  )`,
  `CREATE TABLE IF NOT EXISTS report_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS report_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    unit_slug TEXT,
    event_type TEXT NOT NULL,
    detail_json TEXT,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_report_events_created ON report_events (created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_report_events_user ON report_events (user_id, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS report_imports (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    unit_slug TEXT,
    kind TEXT NOT NULL,
    file_name TEXT,
    provider TEXT,
    model TEXT,
    status TEXT NOT NULL,
    message TEXT,
    result_json TEXT,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_report_imports_created ON report_imports (created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_report_imports_user ON report_imports (user_id, created_at DESC)',
];

const ready = new WeakMap();

export function parseJson(text, fallback) {
  if (typeof text !== 'string' || !text) return fallback;
  try {
    const v = JSON.parse(text);
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export function newId(prefix = '') {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function seed(db) {
  const now = new Date().toISOString();
  const id = newId('u_');
  const stmts = [
    db.prepare('INSERT OR IGNORE INTO report_units (id, slug, name, owner_id, is_public, schema_json, source_json, created_at, updated_at) VALUES (?, ?, ?, NULL, 1, ?, ?, ?, ?)')
      .bind(id, SEED.slug, SEED.name, JSON.stringify(SEED.schema), '{}', now, now),
  ];
  SEED.weeks.forEach((w) => {
    stmts.push(
      db.prepare('INSERT OR IGNORE INTO report_weeks (unit_id, week_start, week_end, as_of, derived, values_json, source, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)')
        .bind(id, w.start, w.end, w.asOf, w.derived ? 1 : 0, JSON.stringify(w.values), 'seed', now)
    );
  });
  stmts.push(db.prepare("INSERT OR IGNORE INTO report_settings (key, value, updated_by, updated_at) VALUES ('seeded', '1', NULL, ?)").bind(now));
  await db.batch(stmts);
}

export async function ensureSchema(env) {
  const db = env?.DB;
  if (!db) throw new Error('DB binding is not configured');
  let p = ready.get(db);
  if (!p) {
    p = (async () => {
      await db.batch(DDL.map((sql) => db.prepare(sql)));
      const done = await db.prepare("SELECT value FROM report_settings WHERE key = 'seeded'").first();
      if (!done) await seed(db);
    })();
    ready.set(db, p);
    p.catch(() => ready.delete(db));
  }
  return p;
}

export async function getUnit(db, slug) {
  if (!slug) return null;
  const row = await db.prepare('SELECT * FROM report_units WHERE slug = ?').bind(slug).first();
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    ownerId: row.owner_id || null,
    isPublic: Number(row.is_public) === 1,
    schema: parseJson(row.schema_json, {}),
    source: parseJson(row.source_json, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadWeeks(db, unitId, limit = 104) {
  const res = await db
    .prepare('SELECT week_start, week_end, as_of, derived, values_json, source, updated_at FROM report_weeks WHERE unit_id = ? ORDER BY week_start DESC LIMIT ?')
    .bind(unitId, limit)
    .all();
  return (res.results || [])
    .map((r) => ({
      start: r.week_start,
      end: r.week_end,
      asOf: r.as_of || null,
      derived: Number(r.derived) === 1,
      source: r.source || null,
      updatedAt: r.updated_at,
      values: parseJson(r.values_json, {}),
    }))
    .reverse();
}

/**
 * 寫入一週。mode：
 *   'merge' — 送來的列／欄蓋掉舊值，其他保留（兩個會所各傳一張圖時會合在同一週）
 *   'fill'  — 只補還沒有的格子（用「上週」欄回推上一週時用，不蓋掉真正的資料）
 */
export async function upsertWeek(db, unitId, week, { mode = 'merge', userId = null, source = null } = {}) {
  const now = new Date().toISOString();
  const old = await db.prepare('SELECT * FROM report_weeks WHERE unit_id = ? AND week_start = ?').bind(unitId, week.start).first();
  const values = old ? parseJson(old.values_json, {}) : {};
  let changed = 0;
  Object.keys(week.values || {}).forEach((id) => {
    const target = values[id] || (values[id] = {});
    Object.keys(week.values[id]).forEach((k) => {
      if (mode === 'fill' && target[k] !== undefined && target[k] !== null) return;
      if (target[k] !== week.values[id][k]) changed++;
      target[k] = week.values[id][k];
    });
  });
  if (old && !changed && mode === 'fill') return { created: false, changed: 0 };
  // 只靠「上週」欄回推出來的新一週標成 derived；真正匯入過就不再是 derived
  const derived = mode === 'fill' ? (old ? Number(old.derived) : 1) : 0;
  const end = mode === 'fill' && old ? old.week_end : week.end;
  const asOf = mode === 'fill' ? (old ? old.as_of : null) : week.asOf || (old ? old.as_of : null);
  await db
    .prepare(
      `INSERT INTO report_weeks (unit_id, week_start, week_end, as_of, derived, values_json, source, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (unit_id, week_start) DO UPDATE SET
         week_end = excluded.week_end, as_of = excluded.as_of, derived = excluded.derived,
         values_json = excluded.values_json, source = excluded.source, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(unitId, week.start, end, asOf, derived, JSON.stringify(values), source, userId, now)
    .run();
  return { created: !old, changed };
}

export async function saveUnitFields(db, unitId, fields) {
  const sets = [];
  const binds = [];
  if (fields.name !== undefined) { sets.push('name = ?'); binds.push(fields.name); }
  if (fields.isPublic !== undefined) { sets.push('is_public = ?'); binds.push(fields.isPublic ? 1 : 0); }
  if (fields.schema !== undefined) { sets.push('schema_json = ?'); binds.push(JSON.stringify(fields.schema)); }
  if (fields.source !== undefined) { sets.push('source_json = ?'); binds.push(JSON.stringify(fields.source)); }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  binds.push(new Date().toISOString(), unitId);
  await db.prepare(`UPDATE report_units SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
}

export async function logEvent(db, { userId = null, slug = null, type, detail = null }) {
  try {
    let json = null;
    if (detail !== null && detail !== undefined) {
      json = JSON.stringify(detail);
      if (json.length > 1500) json = json.slice(0, 1500);
    }
    await db
      .prepare('INSERT INTO report_events (user_id, unit_slug, event_type, detail_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(userId, slug, String(type).slice(0, 40), json, new Date().toISOString())
      .run();
  } catch {
    /* 紀錄失敗不影響主要功能 */
  }
}

export async function getSetting(db, key) {
  const row = await db.prepare('SELECT value FROM report_settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

export async function setSetting(db, key, value, userId = null) {
  await db
    .prepare(
      `INSERT INTO report_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(key, value, userId, new Date().toISOString())
    .run();
}
