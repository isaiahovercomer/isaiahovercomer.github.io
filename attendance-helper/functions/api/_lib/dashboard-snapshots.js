// 上傳檔案轉儀表板 v0.9.0 — 儀表板快照（只存各單位的統計數字，不存個人姓名或原始檔欄位）
import { isUserOwner, jsonResponse } from './auth.js';
import { CHURCH, HALL_XIAOS, PAI_RE } from './units.js';

export const MAX_SNAPSHOT_BYTES = 512 * 1024;
export const MAX_UNITS = 500;
export const MAX_METRICS = 60;
const MAX_DEPTH = 6;
const SUBS = ['基數', '目標'];
const SOURCE_KINDS = new Set(['excel', 'csv', 'word', 'pdf', 'photo', 'manual']);
const TOP_KEYS = new Set(['id', 'title', 'weekStart', 'sourceKind', 'hierarchy', 'metrics', 'rows']);
const AGE_GROUPS = new Set(['學齡前', '國小', '國中', '高中', '大學', '大專', '青職', '青壯', '中壯', '年長', '兒童', '青少年', '新人']);
const UNIT_SUFFIX = /(召會|會所|大區|小區|區|排|組|隊|班|群|部|團|所|處|站|堂|中心|全區|合計)$/;
const KNOWN_UNITS = new Set([CHURCH, ...HALL_XIAOS.keys(), ...[...HALL_XIAOS.values()].flat()]);

const DDL = [
  `CREATE TABLE IF NOT EXISTS dashboard_snapshots (
    id TEXT PRIMARY KEY,
    created_by TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    scope_label TEXT NOT NULL,
    week_key TEXT NOT NULL,
    week_start TEXT NOT NULL,
    week_end TEXT NOT NULL,
    title TEXT NOT NULL,
    source_kind TEXT NOT NULL,
    metrics_json TEXT NOT NULL,
    rows_json TEXT NOT NULL,
    values_json TEXT NOT NULL,
    hierarchy_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_dashboard_snapshots_scope ON dashboard_snapshots (scope_key, week_start DESC)',
  'CREATE INDEX IF NOT EXISTS idx_dashboard_snapshots_user ON dashboard_snapshots (created_by, created_at DESC)',
];
const ready = new WeakSet();
export async function ensureTable(db) {
  if (ready.has(db)) return;
  for (const sql of DDL) await db.prepare(sql).run();
  ready.add(db);
}

/** 使用者的權限範圍：取自 user_settings.unit_json（召會／會所／小區／小排） */
export async function scopeFor(env, auth) {
  let unit = null;
  try {
    const row = await env.DB.prepare('SELECT unit_json FROM user_settings WHERE user_id = ?').bind(auth.user.id).first();
    unit = row?.unit_json ? JSON.parse(row.unit_json) : null;
  } catch { unit = null; }
  const hall = typeof unit?.hall === 'string' && HALL_XIAOS.has(unit.hall) ? unit.hall : '';
  const xiao = hall && typeof unit?.xiao === 'string' && HALL_XIAOS.get(hall).includes(unit.xiao) ? unit.xiao : '';
  const pai = xiao && typeof unit?.pai === 'string' && PAI_RE.test(unit.pai) ? unit.pai : '';
  const isOwner = isUserOwner(auth.user, auth.identities || []);
  if (!hall) return { key: 'unset', label: '未設定單位', isOwner };
  return { key: [CHURCH, hall, xiao, pai].filter(Boolean).join('/'), label: [hall, xiao, pai].filter(Boolean).join(' '), isOwner };
}

/** 每分鐘每人最多 max 次寫入（與照片辨識共用計數表，鍵值加前綴區分） */
export async function rateLimit(env, userId, max = 20) {
  const bucket = Math.floor(Date.now() / 60000);
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS import_rate_limits (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(user_id,bucket))').run();
    const row = await env.DB.prepare('INSERT INTO import_rate_limits (user_id,bucket,count) VALUES (?,?,1) ON CONFLICT(user_id,bucket) DO UPDATE SET count=count+1 WHERE count<? RETURNING count').bind('snapshots:' + userId, bucket, max).first();
    if (!row) return jsonResponse({ error: 'rate_limited' }, 429);
    await env.DB.prepare('DELETE FROM import_rate_limits WHERE bucket < ?').bind(bucket - 2).run();
  } catch { return jsonResponse({ error: 'rate_limit_unavailable' }, 503); }
  return null;
}

function clean(value, max) {
  if (typeof value !== 'string') return '';
  const s = value.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
  return s && s.length <= max ? s : '';
}
/** 2～4 個中文字、又不像任何單位名稱：視為疑似個人姓名（與 assets/import-core.js 同一規則） */
export function looksLikePersonName(label) {
  const s = String(label || '').normalize('NFKC').trim();
  if (!/^[一-鿿]{2,4}$/.test(s)) return false;
  return !(KNOWN_UNITS.has(s) || AGE_GROUPS.has(s) || UNIT_SUFFIX.test(s));
}
export function weekInfo(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.toISOString().slice(0, 10) !== m[0]) return null;
  const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  const thu = new Date(mon); thu.setUTCDate(mon.getUTCDate() + 3);
  const week = 1 + Math.floor((thu - Date.UTC(thu.getUTCFullYear(), 0, 1)) / 86400000 / 7);
  return { key: `${thu.getUTCFullYear()}-W${String(week).padStart(2, '0')}`, start: mon.toISOString().slice(0, 10), end: sun.toISOString().slice(0, 10) };
}

/** 只收乾淨的單位名稱與數字；任何多出來的欄位（姓名、原始檔內容）一律拒絕 */
export function validateSnapshot(body) {
  const fail = (error) => ({ ok: false, error });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('invalid_body');
  if (Object.keys(body).some((k) => !TOP_KEYS.has(k))) return fail('unexpected_field');
  const title = clean(body.title, 60);
  if (!title) return fail('invalid_title');
  const week = weekInfo(body.weekStart);
  if (!week) return fail('invalid_week');
  const sourceKind = SOURCE_KINDS.has(body.sourceKind) ? body.sourceKind : 'manual';
  if (!Array.isArray(body.metrics) || !body.metrics.length) return fail('invalid_metrics');
  if (body.metrics.length > MAX_METRICS) return fail('too_many_metrics');
  const metrics = [], allowed = new Set();
  for (const m of body.metrics) {
    if (!m || typeof m !== 'object' || Object.keys(m).some((k) => k !== 'key' && k !== 'subs')) return fail('unexpected_field');
    const key = clean(m.key, 20);
    if (!key || key.includes('/') || allowed.has(key)) return fail('invalid_metrics');
    const subs = Array.isArray(m.subs) ? [...new Set(m.subs.filter((s) => SUBS.includes(s)))] : [];
    if (m.subs !== undefined && (!Array.isArray(m.subs) || subs.length !== m.subs.length)) return fail('invalid_metrics');
    metrics.push({ key, subs });
    allowed.add(key);
    subs.forEach((s) => allowed.add(`${key}/${s}`));
  }
  if (!Array.isArray(body.rows) || !body.rows.length) return fail('invalid_rows');
  if (body.rows.length > MAX_UNITS) return fail('too_many_units');
  const rows = [], values = {}, ids = new Set();
  for (const r of body.rows) {
    if (!r || typeof r !== 'object' || Object.keys(r).some((k) => k !== 'path' && k !== 'values')) return fail('unexpected_field');
    if (!Array.isArray(r.path) || !r.path.length || r.path.length > MAX_DEPTH) return fail('invalid_rows');
    const path = r.path.map((x) => clean(x, 30));
    if (path.some((x) => !x || /[\/／]/.test(x))) return fail('invalid_rows');
    if (path.some(looksLikePersonName)) return fail('suspected_personal_name');
    const id = path.join('/');
    if (ids.has(id)) return fail('duplicate_unit');
    ids.add(id);
    if (!r.values || typeof r.values !== 'object' || Array.isArray(r.values)) return fail('invalid_rows');
    const v = {};
    for (const [k, n] of Object.entries(r.values)) {
      if (!allowed.has(k)) return fail('unexpected_field');
      if (n === null) continue;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e6) return fail('invalid_number');
      v[k] = Math.round(n * 100) / 100;
    }
    rows.push({ id, path });
    values[id] = v;
  }
  for (const id of ids) if ([...ids].some((o) => o.startsWith(id + '/'))) return fail('nested_unit');
  let hierarchy = Array.isArray(body.hierarchy) ? body.hierarchy.map((x) => clean(x, 20)).filter(Boolean).slice(0, MAX_DEPTH) : [];
  if (hierarchy.some(looksLikePersonName)) hierarchy = [];
  const id = body.id === undefined || body.id === null ? null : (typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : false);
  if (id === false) return fail('invalid_id');
  return { ok: true, value: { id, title, week, sourceKind, metrics, rows, values, hierarchy } };
}

export function formatSnapshot(row, full) {
  const out = {
    id: row.id, title: row.title, scopeKey: row.scope_key, scopeLabel: row.scope_label, weekKey: row.week_key, weekStart: row.week_start, weekEnd: row.week_end,
    sourceKind: row.source_kind, createdAt: row.created_at, updatedAt: row.updated_at,
  };
  let rows = [], metrics = [], values = {}, hierarchy = [];
  try { rows = JSON.parse(row.rows_json); metrics = JSON.parse(row.metrics_json); values = JSON.parse(row.values_json); hierarchy = JSON.parse(row.hierarchy_json); } catch { /* 損毀的快照只回傳摘要 */ }
  out.unitCount = Array.isArray(rows) ? rows.length : 0;
  out.metricCount = Array.isArray(metrics) ? metrics.length : 0;
  if (full) {
    out.metrics = metrics;
    out.hierarchy = hierarchy;
    out.rows = (Array.isArray(rows) ? rows : []).map((r) => ({ path: r.path, values: (values && values[r.id]) || {} }));
  }
  return out;
}

/** 非站長只能看自己建立、且屬於自己目前範圍的快照；站長可看全部 */
export function accessClause(auth, scope) {
  if (scope.isOwner) return { sql: '1 = 1', binds: [] };
  return { sql: 'created_by = ? AND scope_key = ?', binds: [auth.user.id, scope.key] };
}
