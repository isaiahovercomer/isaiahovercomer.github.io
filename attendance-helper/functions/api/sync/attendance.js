// 點名小幫手 — 一鍵同步全區點名資料到點名系統（POST /api/sync/attendance）
// - 只有「已登入、未停權的管理員」可用；示範身分沒有 session cookie，一律 401
// - 防 CSRF（同源＋自訂標頭＋JSON）、限制大小與筆數、後端重新驗證欄位與去重、同一封包不重複建立
// - 沒有設定 CHLIFE_OFFICIAL_API_URL / CHLIFE_OFFICIAL_API_TOKEN：只存進 D1 sync_queue，誠實回報「尚未寫入官方系統」
// - 有設定：由伺服器直接轉送官方系統，回傳實際結果（token 不會出現在回應或紀錄中）
import { jsonResponse, recordUsageEvent, requireAdmin } from '../_lib/auth.js';
import { checkCsrf, cleanText, readJsonLimited } from '../_lib/request.js';
import { HALL_XIAOS, MEETINGS, PAI_RE } from '../_lib/units.js';

export const MAX_BYTES = 1_000_000;
export const MAX_RECORDS = 5000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 6;
const UUID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const BATCH_RE = /^[A-Za-z0-9_-]{1,80}$/;

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 驗證並標準化；回傳 { ok, records, errors, duplicates } */
export function normalizePackage(body) {
  const errors = [];
  const year = Number(body?.year);
  const week = Number(body?.week);
  if (!Number.isInteger(year) || year < 2020 || year > 2100) errors.push('year');
  if (!Number.isInteger(week) || week < 1 || week > 53) errors.push('week');
  if (body?.batchId !== undefined && !BATCH_RE.test(String(body.batchId))) errors.push('batchId');
  const list = Array.isArray(body?.records) ? body.records : null;
  if (!list) errors.push('records');
  if (list && list.length > MAX_RECORDS) errors.push('too_many_records');
  if (errors.length) return { ok: false, errors, records: [], duplicates: 0, year, week };

  const seen = new Set();
  const records = [];
  let duplicates = 0;
  const bad = [];
  list.forEach((r, i) => {
    const uuid = cleanText(r?.uuid, 64);
    const name = cleanText(r?.name, 40);
    const hall = cleanText(r?.hall, 20);
    const xiao = cleanText(r?.xiao, 20);
    const pai = cleanText(r?.pai, 12);
    const meeting = cleanText(r?.meeting, 10);
    const miss = [];
    if (!UUID_RE.test(uuid)) miss.push('uuid');
    if (!name) miss.push('name');
    const xiaos = HALL_XIAOS.get(hall);
    if (!xiaos) miss.push('hall');
    else if (!xiaos.includes(xiao)) miss.push('xiao');
    if (!PAI_RE.test(pai)) miss.push('pai');
    if (!MEETINGS.includes(meeting)) miss.push('meeting');
    if (miss.length) { if (bad.length < 20) bad.push({ index: i, fields: miss }); return; }
    const key = `${uuid}|${meeting}`;
    if (seen.has(key)) { duplicates++; return; }
    seen.add(key);
    records.push({ uuid, name, hall, xiao, pai, meeting });
  });
  if (bad.length) return { ok: false, errors: ['invalid_records'], invalid: bad, records: [], duplicates, year, week };
  records.sort((a, b) => (a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : a.meeting < b.meeting ? -1 : a.meeting > b.meeting ? 1 : 0));
  return { ok: true, errors: [], records, duplicates, year, week };
}

function officialConfig(env) {
  const url = typeof env?.CHLIFE_OFFICIAL_API_URL === 'string' ? env.CHLIFE_OFFICIAL_API_URL.trim() : '';
  const token = typeof env?.CHLIFE_OFFICIAL_API_TOKEN === 'string' ? env.CHLIFE_OFFICIAL_API_TOKEN.trim() : '';
  if (!url || !token) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { url, token };
}

async function forwardOfficial(cfg, row, pkg, fetchImpl) {
  const init = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.token}`,
      'Idempotency-Key': row.id,
    },
    body: JSON.stringify({ source: 'chlife-stat', batchId: row.id, year: pkg.year, week: pkg.week, records: pkg.records }),
  };
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(15000);
  try {
    const res = await fetchImpl(cfg.url, init);
    let text = '';
    try { text = await res.text(); } catch { text = ''; }
    const message = text.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 200).split(cfg.token).join('[redacted]');
    return { ok: res.ok, status: res.status, message };
  } catch (e) {
    return { ok: false, status: 0, message: e && e.name === 'TimeoutError' ? 'timeout' : 'network_error' };
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const csrf = checkCsrf(request);
  if (csrf) return csrf;
  const guard = await requireAdmin(request, env);
  if (!guard.ok) return guard.response;
  const user = guard.auth.user;
  const db = env.DB;

  const body = await readJsonLimited(request, MAX_BYTES);
  if (!body.ok) return body.response;
  const pkg = normalizePackage(body.data);
  if (!pkg.ok) {
    return jsonResponse({ ok: false, error: 'validation_failed', fields: pkg.errors, invalid: pkg.invalid || [], message: '封包欄位驗證沒有通過，沒有寫入任何資料。' }, 422);
  }
  if (!pkg.records.length) {
    return jsonResponse({ ok: false, error: 'empty', message: '沒有可同步的出席紀錄。' }, 422);
  }

  // 頻率限制（同一帳號 1 分鐘內最多 6 批）
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM sync_queue WHERE created_by = ? AND created_at >= ?').bind(user.id, since).first();
  const people = new Set(pkg.records.map((r) => r.uuid));
  const xiaos = new Set(pkg.records.map((r) => `${r.hall}/${r.xiao}`));
  const normalized = JSON.stringify({ year: pkg.year, week: pkg.week, records: pkg.records });
  const hash = await sha256Hex(normalized);
  const counts = { accepted: pkg.records.length, peopleCount: people.size, xiaoCount: xiaos.size, duplicatesRemoved: pkg.duplicates };

  const cfg = officialConfig(env);
  let row = await db.prepare('SELECT id, status FROM sync_queue WHERE payload_hash = ?').bind(hash).first();
  let duplicate = false;
  if (row) {
    duplicate = true;
    if (row.status === 'sending') return jsonResponse({ ok: false, error: 'in_progress', message: '這批資料正在送出中。' }, 409);
    if (row.status === 'sent') return jsonResponse({ ok: true, status: 'sent', duplicate, id: row.id, officialConfigured: !!cfg, ...counts });
    if (!cfg) {
      return jsonResponse({ ok: true, status: 'queued', duplicate, id: row.id, officialConfigured: false, ...counts, message: queuedMessage(counts.accepted) });
    }
  } else {
    if (Number(recent?.n || 0) >= RATE_MAX) {
      return jsonResponse({ ok: false, error: 'rate_limited', message: '送出太頻繁，請稍候再試。' }, 429);
    }
    const now = new Date().toISOString();
    row = { id: `sq_${crypto.randomUUID()}`, status: 'queued' };
    try {
      await db
        .prepare(
          `INSERT INTO sync_queue (id, created_by, year, week, payload_hash, record_count, people_count, xiao_count, payload_json, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`
        )
        .bind(row.id, user.id, pkg.year, pkg.week, hash, counts.accepted, counts.peopleCount, counts.xiaoCount, normalized, now, now)
        .run();
    } catch {
      // 同時按兩次：唯一索引擋下第二筆
      const again = await db.prepare('SELECT id, status FROM sync_queue WHERE payload_hash = ?').bind(hash).first();
      if (!again) return jsonResponse({ ok: false, error: 'queue_failed' }, 500);
      return jsonResponse({ ok: true, status: again.status === 'sent' ? 'sent' : 'queued', duplicate: true, id: again.id, officialConfigured: !!cfg, ...counts, message: queuedMessage(counts.accepted) });
    }
  }

  try {
    await recordUsageEvent(env, user.id, { eventType: 'sync_attendance', route: 'review', target: `${pkg.year}W${pkg.week}`, meta: { ...counts, official: !!cfg, duplicate } });
  } catch { /* 紀錄失敗不影響同步 */ }

  if (!cfg) {
    return jsonResponse({ ok: true, status: 'queued', duplicate, id: row.id, officialConfigured: false, ...counts, message: queuedMessage(counts.accepted) });
  }

  // 已設定官方寫入憑證：由伺服器轉送
  const claimed = await db
    .prepare("UPDATE sync_queue SET status = 'sending', updated_at = ? WHERE id = ? AND status IN ('queued', 'failed')")
    .bind(new Date().toISOString(), row.id)
    .run();
  if (!claimed?.meta?.changes) return jsonResponse({ ok: false, error: 'in_progress', message: '這批資料正在送出中。' }, 409);
  const result = await forwardOfficial(cfg, row, pkg, context.fetchImpl || fetch);
  await db
    .prepare('UPDATE sync_queue SET status = ?, official_status = ?, official_message = ?, updated_at = ? WHERE id = ?')
    .bind(result.ok ? 'sent' : 'failed', result.status, result.message, new Date().toISOString(), row.id)
    .run();
  if (result.ok) {
    return jsonResponse({ ok: true, status: 'sent', duplicate, id: row.id, officialConfigured: true, officialStatus: result.status, ...counts });
  }
  return jsonResponse({ ok: true, status: 'failed', duplicate, id: row.id, officialConfigured: true, officialStatus: result.status, message: `官方系統回應 ${result.status || '無法連線'}；資料仍保存在雲端佇列。`, ...counts });
}

function queuedMessage(n) {
  return `全區同步封包已驗證並暫存於雲端待傳佇列（共 ${n} 筆）；因本環境尚未接上官方點名系統寫入授權，尚未寫入官方系統。`;
}

export async function onRequest(context) {
  if (context.request.method.toUpperCase() === 'POST') return onRequestPost(context);
  return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
}
