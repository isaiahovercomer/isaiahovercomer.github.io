// 週報表 API（/api/report/*）— 公開報表、單位管理、資料匯入、管理後台
// 沿用點名小幫手的登入（chlife_session）與寫入防護（X-Chlife-Request＋JSON＋同源）
import { authenticateRequest, isUserOwner, jsonResponse } from '../_lib/auth.js';
import { checkCsrf, readJsonLimited } from '../_lib/request.js';
import { ensureSchema, getUnit, loadWeeks, upsertWeek, saveUnitFields, logEvent, newId, parseJson } from '../_lib/report-db.js';
import {
  parseGrid, textToGrid, tableToImport, mergeImports, mergeSchema, mergeMetrics, sanitizeValues, isIsoDate, addDays, rowId,
} from '../_lib/report-table.js';
import { transcribe, listProviderConfig, saveProviderConfig, testProvider, listModels, PROVIDERS } from '../_lib/report-ai.js';
import { SEED } from '../_lib/report-seed.js';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const RESERVED = new Set(['admin', 'api', 'new', 'units', 'public', 'report', 'assets']);
const EVENT_TYPES = new Set(['view', 'shot', 'cast', 'copy', 'share', 'detail', 'install']);
const SYNC_EVERY_MS = 3 * 60 * 60 * 1000;
const MAX_UNITS_PER_USER = 20;
const MAX_AI_PER_DAY = 40;

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const bad = (error, status = 400, extra = {}) => jsonResponse({ ok: false, error, ...extra }, status);

function canEdit(unit, auth) {
  return auth.status === 'active' && (auth.isAdmin || (unit.ownerId && unit.ownerId === auth.user.id));
}
function canView(unit, auth) {
  return unit.isPublic || canEdit(unit, auth);
}

function publicPayload(unit, weeks, auth) {
  return {
    ok: true,
    unit: { slug: unit.slug, name: unit.name, isPublic: unit.isPublic, updatedAt: unit.updatedAt, canEdit: canEdit(unit, auth) },
    hierarchy: unit.schema.hierarchy || [],
    rows: unit.schema.rows || [],
    metrics: unit.schema.metrics || [],
    weeks: weeks.map((w) => ({ start: w.start, end: w.end, asOf: w.asOf, derived: w.derived, values: w.values })),
  };
}

/* ---------- 匯入共用 ---------- */

/** 把一份整理好的匯入結果寫進單位：更新欄位結構、寫本週、用「上週」欄補上一週 */
async function applyImport(db, unit, imp, { userId, source, fillPrev = true }) {
  const schema = mergeSchema(unit.schema, imp);
  if (schema.rows.length > 400) return { ok: false, error: 'too_many_rows' };
  await saveUnitFields(db, unit.id, { schema });
  unit.schema = schema;
  const res = await upsertWeek(db, unit.id, { start: imp.period.start, end: imp.period.end, asOf: imp.period.asOf || null, values: imp.values }, { mode: 'merge', userId, source });
  let filled = 0;
  if (fillPrev && imp.prev && Object.keys(imp.prev).length) {
    const r = await upsertWeek(db, unit.id, { start: addDays(imp.period.start, -7), end: addDays(imp.period.end, -7), asOf: null, values: imp.prev }, { mode: 'fill', userId, source });
    filled = r.changed;
  }
  return { ok: true, week: imp.period.start, created: res.created, changed: res.changed, prevFilled: filled };
}

function sheetCsvUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const gid = (u.hash.match(/gid=(\d+)/) || u.search.match(/gid=(\d+)/) || [])[1];
  let m = u.pathname.match(/^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]+)/);
  if (m) return `https://docs.google.com/spreadsheets/d/e/${m[1]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`;
  m = u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (m) return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
  return null;
}

/** 讀取單位設定的試算表連結 → 解析 → 寫入。回傳 { ok, weeks:[...], message } */
async function syncUnit(env, unit, userId) {
  const db = env.DB;
  const sheets = Array.isArray(unit.source?.sheets) ? unit.source.sheets : [];
  const stamp = (status, message) =>
    saveUnitFields(db, unit.id, { source: { ...unit.source, lastSyncAt: new Date().toISOString(), lastSyncStatus: status, lastSyncMessage: message } });
  if (!sheets.length) return { ok: false, message: '尚未設定試算表連結' };
  const imports = [];
  const problems = [];
  for (const raw of sheets.slice(0, 6)) {
    const url = sheetCsvUrl(raw);
    if (!url) { problems.push('連結格式不對（需為 docs.google.com 的試算表連結）'); continue; }
    try {
      const res = await fetch(url, { redirect: 'follow' });
      const type = res.headers.get('Content-Type') || '';
      const body = await res.text();
      if (!res.ok || /text\/html/i.test(type)) { problems.push('讀不到試算表：請把共用設定改成「知道連結的任何人」可檢視'); continue; }
      if (body.length > 2_000_000) { problems.push('試算表太大'); continue; }
      const tables = parseGrid(textToGrid(body));
      if (!tables.length) { problems.push('找不到「上週／本週」格式的報表'); continue; }
      tables.forEach((t) => imports.push(tableToImport(t)));
    } catch (err) {
      problems.push(`連線失敗：${String(err?.message || err).slice(0, 80)}`);
    }
  }
  // 依日期分組：同一週的多張表（例如兩個會所）合成一份
  const byWeek = new Map();
  imports.forEach((imp) => {
    if (!imp.period) { problems.push(`「${imp.title || '報表'}」讀不出日期`); return; }
    if (!byWeek.has(imp.period.start)) byWeek.set(imp.period.start, []);
    byWeek.get(imp.period.start).push(imp);
  });
  const weeks = [];
  for (const list of byWeek.values()) {
    const r = await applyImport(db, unit, mergeImports(list), { userId, source: 'sheet' });
    if (r.ok) weeks.push(r); else problems.push(r.error);
  }
  const ok = weeks.length > 0;
  const message = ok ? `已同步 ${weeks.map((w) => w.week).join('、')}${problems.length ? `；${problems.join('；')}` : ''}` : problems.join('；') || '沒有可同步的資料';
  unit.source = (await getUnit(db, unit.slug))?.source || unit.source;
  await stamp(ok ? 'ok' : 'error', message.slice(0, 300));
  return { ok, weeks, message };
}

/* ---------- 各路由 ---------- */

async function handlePublic(context, auth, url) {
  const { env } = context;
  const slug = text(url.searchParams.get('u'), 40) || SEED.slug;
  const unit = await getUnit(env.DB, slug);
  if (!unit) return bad('unit_not_found', 404);
  if (!canView(unit, auth)) return bad(auth.status === 'active' ? 'forbidden' : 'login_required', auth.status === 'active' ? 403 : 401);
  // 有設定試算表連結的單位：超過 3 小時沒同步就在背景更新（下次開頁就是新資料）
  const last = Date.parse(unit.source?.lastSyncAt || '') || 0;
  if (Array.isArray(unit.source?.sheets) && unit.source.sheets.length && Date.now() - last > SYNC_EVERY_MS) {
    const job = (async () => {
      await saveUnitFields(env.DB, unit.id, { source: { ...unit.source, lastSyncAt: new Date().toISOString() } });
      await syncUnit(env, { ...unit }, null);
    })().catch(() => {});
    if (typeof context.waitUntil === 'function') context.waitUntil(job);
  }
  const weeks = await loadWeeks(env.DB, unit.id);
  return jsonResponse(publicPayload(unit, weeks, auth), 200, { 'Cache-Control': unit.isPublic ? 'no-cache' : 'private, no-store' });
}

async function handleUnitList(env, auth) {
  const res = await env.DB
    .prepare(
      `SELECT u.slug, u.name, u.owner_id, u.is_public, u.updated_at,
              (SELECT COUNT(*) FROM report_weeks w WHERE w.unit_id = u.id) AS weeks,
              (SELECT MAX(week_start) FROM report_weeks w WHERE w.unit_id = u.id) AS latest
       FROM report_units u ORDER BY u.updated_at DESC LIMIT 300`
    )
    .all();
  const me = auth.status === 'active' ? auth.user.id : null;
  const units = (res.results || [])
    .filter((u) => Number(u.is_public) === 1 || (me && (auth.isAdmin || u.owner_id === me)))
    .map((u) => ({
      slug: u.slug,
      name: u.name,
      isPublic: Number(u.is_public) === 1,
      mine: Boolean(me && u.owner_id === me),
      canEdit: Boolean(me && (auth.isAdmin || u.owner_id === me)),
      weeks: Number(u.weeks || 0),
      latest: u.latest || null,
    }));
  return jsonResponse({
    ok: true,
    units,
    me: { authenticated: auth.status === 'active', isAdmin: Boolean(auth.isAdmin), isOwner: auth.status === 'active' && isUserOwner(auth.user, auth.identities) },
  });
}

async function handleCreateUnit(env, auth, body) {
  const name = text(body?.name, 40);
  if (name.length < 2) return bad('name_required');
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM report_units WHERE owner_id = ?').bind(auth.user.id).first();
  if (!auth.isAdmin && Number(count?.n || 0) >= MAX_UNITS_PER_USER) return bad('too_many_units');
  let slug = text(body?.slug, 40).toLowerCase();
  if (slug) {
    if (!SLUG_RE.test(slug) || RESERVED.has(slug)) return bad('invalid_slug');
    if (await getUnit(env.DB, slug)) return bad('slug_taken', 409);
  } else {
    do { slug = 'u' + newId().slice(0, 7); } while (await getUnit(env.DB, slug));
  }
  // 可先貼上小區名單（每行一個，用 / 分層）並套用標準欄位，之後就能手動填
  const rows = [];
  String(typeof body?.rowsText === 'string' ? body.rowsText : '').slice(0, 6000).split(/\r?\n/).forEach((line) => {
    const path = line.split(/[\/／>]/).map((p) => text(p, 24)).filter(Boolean).slice(0, 4);
    if (path.length && !rows.some((r) => r.id === rowId(path))) rows.push({ id: rowId(path), path });
  });
  const depth = rows.reduce((a, r) => Math.max(a, r.path.length), 0);
  const schema = {
    hierarchy: ['會所', '大區', '小區'].slice(3 - Math.min(3, depth || 1)),
    rows: rows.slice(0, 400),
    metrics: body?.template === 'standard' || rows.length ? SEED.schema.metrics : [],
  };
  const now = new Date().toISOString();
  await env.DB
    .prepare('INSERT INTO report_units (id, slug, name, owner_id, is_public, schema_json, source_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(newId('u_'), slug, name, auth.user.id, body?.isPublic === false ? 0 : 1, JSON.stringify(schema), '{}', now, now)
    .run();
  await logEvent(env.DB, { userId: auth.user.id, slug, type: 'unit_create', detail: { name } });
  return jsonResponse({ ok: true, slug });
}

async function handleUpdateUnit(env, auth, unit, body) {
  const fields = {};
  if (body?.name !== undefined) {
    const name = text(body.name, 40);
    if (name.length < 2) return bad('name_required');
    fields.name = name;
  }
  if (body?.isPublic !== undefined) fields.isPublic = Boolean(body.isPublic);
  if (body?.sheets !== undefined) {
    const list = (Array.isArray(body.sheets) ? body.sheets : String(body.sheets).split(/\s+/)).map((s) => text(s, 400)).filter(Boolean).slice(0, 6);
    if (list.some((s) => !sheetCsvUrl(s))) return bad('invalid_sheet_url');
    fields.source = { ...unit.source, sheets: list };
  }
  await saveUnitFields(env.DB, unit.id, fields);
  await logEvent(env.DB, { userId: auth.user.id, slug: unit.slug, type: 'unit_update', detail: { fields: Object.keys(fields) } });
  return jsonResponse({ ok: true });
}

async function handleManage(env, unit) {
  const weeks = await loadWeeks(env.DB, unit.id);
  return jsonResponse({
    ok: true,
    unit: { slug: unit.slug, name: unit.name, isPublic: unit.isPublic },
    hierarchy: unit.schema.hierarchy || [],
    rows: unit.schema.rows || [],
    metrics: unit.schema.metrics || [],
    source: {
      sheets: unit.source?.sheets || [],
      lastSyncAt: unit.source?.lastSyncAt || null,
      lastSyncStatus: unit.source?.lastSyncStatus || null,
      lastSyncMessage: unit.source?.lastSyncMessage || null,
    },
    weeks: weeks.map((w) => ({ start: w.start, end: w.end, asOf: w.asOf, derived: w.derived, source: w.source, updatedAt: w.updatedAt, values: w.values })),
  });
}

async function handleSaveWeek(env, auth, unit, body) {
  if (!isIsoDate(body?.start) || !isIsoDate(body?.end) || body.end < body.start) return bad('invalid_period');
  if (Date.parse(body.end) - Date.parse(body.start) > 13 * 86400000) return bad('invalid_period');
  const values = sanitizeValues(body.values);
  if (!Object.keys(values).length) return bad('empty_values');
  const rows = Object.keys(values).map((id) => ({ id, path: id.split('/') }));
  const metrics = (Array.isArray(body.metrics) ? body.metrics : []).slice(0, 60).map((m) => ({
    key: text(m?.key, 24).replace(/\//g, '／'),
    kind: m?.kind === 'goal' ? 'goal' : 'weekly',
    subs: (Array.isArray(m?.subs) ? m.subs : []).map((s) => text(s, 24).replace(/\//g, '／')).filter(Boolean).slice(0, 12),
  })).filter((m) => m.key);
  // 沒附欄位結構時，從數字的鍵推回來
  const inferred = [];
  Object.values(values).forEach((v) => Object.keys(v).forEach((k) => {
    const [g, s] = k.split('/');
    let hit = inferred.find((x) => x.key === g);
    if (!hit) { hit = { key: g, kind: 'weekly', subs: [], seen: false }; inferred.push(hit); }
    if (s) { if (!hit.subs.includes(s)) hit.subs.push(s); } else hit.seen = true;
  }));
  inferred.forEach((m) => { if (!m.seen) m.kind = 'goal'; delete m.seen; });
  const asOf = typeof body.asOf === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(body.asOf) ? body.asOf : null;
  const imp = {
    period: { start: body.start, end: body.end, asOf },
    hierarchy: (Array.isArray(body.hierarchy) ? body.hierarchy : []).map((x) => text(x, 12)).filter(Boolean).slice(0, 4),
    rows,
    metrics: mergeMetrics(metrics, inferred.filter((m) => !metrics.some((x) => x.key === m.key))),
    values,
    prev: body.fillPrev === false ? {} : sanitizeValues(body.prev),
  };
  const source = ['manual', 'image', 'pdf', 'text', 'docx', 'sheet'].includes(body.source) ? body.source : 'manual';
  const r = await applyImport(env.DB, unit, imp, { userId: auth.user.id, source });
  if (!r.ok) return bad(r.error);
  await logEvent(env.DB, { userId: auth.user.id, slug: unit.slug, type: 'week_save', detail: { week: body.start, source, rows: rows.length } });
  return jsonResponse(r);
}

async function handleParse(env, auth, body) {
  const db = env.DB;
  const kind = ['text', 'image', 'pdf'].includes(body?.kind) ? body.kind : null;
  if (!kind) return bad('invalid_kind');
  const slug = text(body.slug, 40) || null;
  const name = text(body.name, 120) || null;
  const record = async (status, message, extra = {}) => {
    const id = newId('i_');
    await db
      .prepare('INSERT INTO report_imports (id, user_id, unit_slug, kind, file_name, provider, model, status, message, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, auth.user.id, slug, kind, name, extra.provider || null, extra.model || null, status, message ? String(message).slice(0, 400) : null, extra.result ? JSON.stringify(extra.result).slice(0, 200000) : null, new Date().toISOString())
      .run();
    return id;
  };
  const finish = async (tables, extra) => {
    const imports = tables.map((t) => tableToImport(t)).filter((i) => i.rows.length);
    if (!imports.length) {
      await record('empty', '沒有讀到任何資料列', extra);
      return bad('no_rows', 422, { message: '沒有讀到任何資料列' });
    }
    const imp = mergeImports(imports);
    const id = await record('ok', null, { ...extra, result: imp });
    await logEvent(db, { userId: auth.user.id, slug, type: 'parse', detail: { kind, name, rows: imp.rows.length, provider: extra.provider || 'rule' } });
    return jsonResponse({ ok: true, importId: id, provider: extra.provider || null, import: imp });
  };

  let input;
  if (kind === 'text') {
    const raw = typeof body.text === 'string' ? body.text.slice(0, 300000) : '';
    if (raw.trim().length < 10) return bad('empty_text');
    // 從試算表複製貼上的內容（Tab 分隔）可直接解析，不必用 AI 額度
    const tables = parseGrid(textToGrid(raw));
    if (tables.length) return finish(tables, {});
    input = { text: raw.slice(0, 60000) };
  } else {
    const mime = text(body.mime, 60).toLowerCase();
    const okMime = kind === 'pdf' ? mime === 'application/pdf' : /^image\/(png|jpeg|webp|gif)$/.test(mime);
    if (!okMime || typeof body.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(body.data.slice(0, 200))) return bad('invalid_file');
    if (body.data.length > 8_400_000) return bad('file_too_large', 413);
    input = { mime, data: body.data, name };
  }

  if (!auth.isAdmin) {
    const since = new Date(Date.now() - 86400000).toISOString();
    const used = await db.prepare("SELECT COUNT(*) AS n FROM report_imports WHERE user_id = ? AND provider IS NOT NULL AND created_at >= ?").bind(auth.user.id, since).first();
    if (Number(used?.n || 0) >= MAX_AI_PER_DAY) return bad('daily_limit', 429, { message: '今天的 AI 辨識次數已用完，請明天再試或改用貼上文字／手動填寫' });
  }
  const ai = await transcribe(env, input);
  if (!ai.ok) {
    await record('error', ai.message, {});
    return bad(ai.error, ai.error === 'no_api_key' ? 503 : 502, { message: ai.message });
  }
  return finish(ai.tables, { provider: ai.provider, model: ai.model });
}

async function handleAdmin(env, auth, sub, method, url, body) {
  const db = env.DB;
  const owner = isUserOwner(auth.user, auth.identities);

  if (method === 'GET' && sub === 'overview') {
    const since7 = new Date(Date.now() - 7 * 86400000).toISOString();
    const counts = await db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM report_units) AS units,
                (SELECT COUNT(*) FROM report_weeks) AS weeks,
                (SELECT COUNT(*) FROM report_events WHERE created_at >= ?) AS events7d,
                (SELECT COUNT(*) FROM report_events WHERE event_type = 'view' AND created_at >= ?) AS views7d,
                (SELECT COUNT(*) FROM report_imports WHERE created_at >= ?) AS imports7d`
      )
      .bind(since7, since7, since7)
      .first();
    const units = await db
      .prepare(
        `SELECT u.slug, u.name, u.is_public, u.owner_id, u.created_at, u.updated_at, o.display_name AS owner_name, o.email AS owner_email,
                (SELECT COUNT(*) FROM report_weeks w WHERE w.unit_id = u.id) AS weeks
         FROM report_units u LEFT JOIN users o ON o.id = u.owner_id ORDER BY u.updated_at DESC LIMIT 200`
      )
      .all();
    const people = await db
      .prepare(
        `SELECT e.user_id, u.display_name, u.email, COUNT(*) AS events, MAX(e.created_at) AS last_at
         FROM report_events e LEFT JOIN users u ON u.id = e.user_id
         WHERE e.user_id IS NOT NULL GROUP BY e.user_id ORDER BY last_at DESC LIMIT 100`
      )
      .all();
    const events = await db
      .prepare(
        `SELECT e.id, e.user_id, e.unit_slug, e.event_type, e.detail_json, e.created_at, u.display_name, u.email
         FROM report_events e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.id DESC LIMIT 150`
      )
      .all();
    const imports = await db
      .prepare(
        `SELECT i.id, i.user_id, i.unit_slug, i.kind, i.file_name, i.provider, i.model, i.status, i.message, i.created_at, u.display_name, u.email
         FROM report_imports i LEFT JOIN users u ON u.id = i.user_id ORDER BY i.created_at DESC LIMIT 60`
      )
      .all();
    return jsonResponse({
      ok: true,
      isOwner: owner,
      counts: counts || {},
      units: units.results || [],
      people: people.results || [],
      events: (events.results || []).map((e) => ({ ...e, detail: parseJson(e.detail_json, null), detail_json: undefined })),
      imports: imports.results || [],
    });
  }

  if (method === 'GET' && sub === 'trail') {
    const uid = text(url.searchParams.get('user'), 80);
    if (!uid) return bad('user_required');
    const events = await db.prepare('SELECT id, unit_slug, event_type, detail_json, created_at FROM report_events WHERE user_id = ? ORDER BY id DESC LIMIT 200').bind(uid).all();
    const imports = await db.prepare('SELECT id, unit_slug, kind, file_name, provider, model, status, message, created_at FROM report_imports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(uid).all();
    const units = await db.prepare('SELECT slug, name, is_public, updated_at FROM report_units WHERE owner_id = ? ORDER BY updated_at DESC').bind(uid).all();
    return jsonResponse({
      ok: true,
      events: (events.results || []).map((e) => ({ ...e, detail: parseJson(e.detail_json, null), detail_json: undefined })),
      imports: imports.results || [],
      units: units.results || [],
    });
  }

  if (method === 'GET' && sub === 'import') {
    const row = await db.prepare('SELECT * FROM report_imports WHERE id = ?').bind(text(url.searchParams.get('id'), 60)).first();
    if (!row) return bad('not_found', 404);
    return jsonResponse({ ok: true, import: { ...row, result: parseJson(row.result_json, null), result_json: undefined } });
  }

  // API 金鑰只給站長本人看與改（其他管理員看得到使用紀錄，看不到金鑰設定）
  if (sub.startsWith('keys')) {
    if (!owner) return bad('owner_only', 403);
    if (method === 'GET' && sub === 'keys') return jsonResponse({ ok: true, providers: await listProviderConfig(env) });
    if (method === 'POST') {
      const provider = text(body?.provider, 20);
      if (!PROVIDERS[provider]) return bad('unknown_provider');
      if (sub === 'keys') {
        if (body.apiKey !== undefined && (typeof body.apiKey !== 'string' || body.apiKey.length > 400)) return bad('invalid_key');
        await saveProviderConfig(env, provider, { apiKey: body.apiKey, model: body.model, clear: body.clear === true }, auth.user.id);
        await logEvent(db, { userId: auth.user.id, type: 'admin_keys', detail: { provider, action: body.clear ? 'clear' : body.apiKey ? 'set_key' : 'set_model' } });
        return jsonResponse({ ok: true, providers: await listProviderConfig(env) });
      }
      if (sub === 'keys/test') return jsonResponse({ ...(await testProvider(env, provider)) });
      if (sub === 'keys/models') return jsonResponse({ ...(await listModels(env, provider)) });
    }
  }
  return bad('not_found', 404);
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const sub = url.pathname.replace(/^\/api\/report\/?/, '').replace(/\/+$/, '');

  try {
    await ensureSchema(env);
  } catch (err) {
    return bad('storage_unavailable', 503, { message: String(err?.message || err).slice(0, 120) });
  }

  let auth;
  try {
    auth = await authenticateRequest(request, env);
  } catch {
    auth = { status: 'none', user: null, identities: [], isAdmin: false };
  }

  try {
    if (method === 'GET') {
      if (sub === 'public') return await handlePublic(context, auth, url);
      if (sub === 'units') return await handleUnitList(env, auth);
    }

    let body = null;
    if (method === 'POST') {
      const csrf = checkCsrf(request);
      if (csrf) return csrf;
      if (sub === 'parse') {
        // 上傳檔案的請求比較大：只讀一次、只解析一次，省 CPU 時間（Functions 每次請求的運算時間有限）
        const raw = await request.text();
        if (raw.length > 8_500_000) return bad('file_too_large', 413);
        try { body = JSON.parse(raw); } catch { return bad('invalid_json'); }
      } else {
        const parsed = await readJsonLimited(request, 600_000);
        if (!parsed.ok) return parsed.response;
        body = parsed.data;
      }
      if (!body || typeof body !== 'object') return bad('invalid_json');
    } else if (method !== 'GET') {
      return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
    }

    // 使用紀錄：未登入也可記（只記事件種類與單位，不含任何個人資料）
    if (method === 'POST' && sub === 'event') {
      const type = text(body.type, 20);
      if (!EVENT_TYPES.has(type)) return bad('invalid_event_type');
      const detail = body.detail && typeof body.detail === 'object' ? body.detail : null;
      await logEvent(env.DB, { userId: auth.status === 'active' ? auth.user.id : null, slug: text(body.slug, 40) || null, type, detail });
      return jsonResponse({ ok: true });
    }

    if (auth.status !== 'active') return bad(auth.status === 'revoked' ? 'account_revoked' : 'login_required', auth.status === 'revoked' ? 403 : 401);

    if (sub.startsWith('admin/')) {
      if (!auth.isAdmin) return bad('forbidden', 403);
      return await handleAdmin(env, auth, sub.slice(6), method, url, body);
    }

    if (method === 'POST' && sub === 'units') return await handleCreateUnit(env, auth, body);
    if (method === 'POST' && sub === 'parse') return await handleParse(env, auth, body);

    const m = sub.match(/^units\/([a-z0-9][a-z0-9-]{1,30})(?:\/(manage|weeks|weeks\/delete|sync))?$/);
    if (m) {
      const unit = await getUnit(env.DB, m[1]);
      if (!unit) return bad('unit_not_found', 404);
      if (!canEdit(unit, auth)) return bad('forbidden', 403);
      const action = m[2] || '';
      if (method === 'GET' && action === 'manage') return await handleManage(env, unit);
      if (method === 'POST' && action === '') return await handleUpdateUnit(env, auth, unit, body);
      if (method === 'POST' && action === 'weeks') return await handleSaveWeek(env, auth, unit, body);
      if (method === 'POST' && action === 'weeks/delete') {
        if (!isIsoDate(body.start)) return bad('invalid_period');
        await env.DB.prepare('DELETE FROM report_weeks WHERE unit_id = ? AND week_start = ?').bind(unit.id, body.start).run();
        await logEvent(env.DB, { userId: auth.user.id, slug: unit.slug, type: 'week_delete', detail: { week: body.start } });
        return jsonResponse({ ok: true });
      }
      if (method === 'POST' && action === 'sync') {
        const r = await syncUnit(env, unit, auth.user.id);
        await logEvent(env.DB, { userId: auth.user.id, slug: unit.slug, type: 'sheet_sync', detail: { ok: r.ok, message: r.message.slice(0, 200) } });
        return jsonResponse({ ok: r.ok, message: r.message, weeks: r.weeks || [] }, r.ok ? 200 : 422);
      }
    }
    return bad('not_found', 404);
  } catch (err) {
    return bad('server_error', 500, { message: String(err?.message || err).slice(0, 160) });
  }
}
