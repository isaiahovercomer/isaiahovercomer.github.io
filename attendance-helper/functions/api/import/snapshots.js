// 上傳檔案轉儀表板 — 已存週次（GET 清單／POST 儲存本週報表）
// 只有管理員可用；只存各單位的統計數字。非站長只能讀寫自己範圍內、自己建立的快照。
import { requireAdmin, jsonResponse } from '../_lib/auth.js';
import { checkCsrf, readJsonLimited } from '../_lib/request.js';
import { MAX_SNAPSHOT_BYTES, accessClause, ensureTable, formatSnapshot, rateLimit, scopeFor, validateSnapshot } from '../_lib/dashboard-snapshots.js';

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (!guard.ok) return guard.response;
  await ensureTable(env.DB);
  const scope = await scopeFor(env, guard.auth);
  const url = new URL(request.url);
  const full = url.searchParams.get('full') === '1';
  const limit = Math.max(1, Math.min(full ? 26 : 200, Number(url.searchParams.get('limit')) || (full ? 12 : 100)));
  const access = accessClause(guard.auth, scope);
  let sql = `SELECT * FROM dashboard_snapshots WHERE ${access.sql}`;
  const binds = [...access.binds];
  const wanted = url.searchParams.get('scope');
  if (scope.isOwner && wanted) { sql += ' AND scope_key = ?'; binds.push(wanted.slice(0, 120)); }
  sql += ' ORDER BY week_start DESC, updated_at DESC LIMIT ?';
  binds.push(limit);
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return jsonResponse({ scope: { key: scope.key, label: scope.label }, isOwner: scope.isOwner, snapshots: (results || []).map((r) => formatSnapshot(r, full)) });
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (!guard.ok) return guard.response;
  const csrf = checkCsrf(request);
  if (csrf) return csrf;
  const limited = await rateLimit(env, guard.auth.user.id);
  if (limited) return limited;
  const body = await readJsonLimited(request, MAX_SNAPSHOT_BYTES);
  if (!body.ok) return body.response;
  const check = validateSnapshot(body.data);
  if (!check.ok) return jsonResponse({ error: check.error }, 422);
  const v = check.value;
  await ensureTable(env.DB);
  const scope = await scopeFor(env, guard.auth);
  const now = new Date().toISOString();
  const json = [JSON.stringify(v.metrics), JSON.stringify(v.rows), JSON.stringify(v.values), JSON.stringify(v.hierarchy)];
  let id = v.id;
  if (id) {
    const access = accessClause(guard.auth, scope);
    const existing = await env.DB.prepare(`SELECT id FROM dashboard_snapshots WHERE id = ? AND ${access.sql}`).bind(id, ...access.binds).first();
    if (!existing) return jsonResponse({ error: 'not_found' }, 404);
    await env.DB.prepare('UPDATE dashboard_snapshots SET week_key = ?, week_start = ?, week_end = ?, title = ?, source_kind = ?, metrics_json = ?, rows_json = ?, values_json = ?, hierarchy_json = ?, updated_at = ? WHERE id = ?')
      .bind(v.week.key, v.week.start, v.week.end, v.title, v.sourceKind, ...json, now, id).run();
  } else {
    id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO dashboard_snapshots (id, created_by, scope_key, scope_label, week_key, week_start, week_end, title, source_kind, metrics_json, rows_json, values_json, hierarchy_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, guard.auth.user.id, scope.key, scope.label, v.week.key, v.week.start, v.week.end, v.title, v.sourceKind, ...json, now, now).run();
  }
  const row = await env.DB.prepare('SELECT * FROM dashboard_snapshots WHERE id = ?').bind(id).first();
  return jsonResponse({ ok: true, snapshot: formatSnapshot(row, false) }, v.id ? 200 : 201);
}

export async function onRequest(context) {
  const method = context.request.method.toUpperCase();
  if (method === 'GET') return onRequestGet(context);
  if (method === 'POST') return onRequestPost(context);
  return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
}
