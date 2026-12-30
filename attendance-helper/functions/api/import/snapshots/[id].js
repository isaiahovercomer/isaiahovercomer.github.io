// 上傳檔案轉儀表板 — 單一快照（GET 載入／DELETE 刪除）
import { requireAdmin, jsonResponse } from '../../_lib/auth.js';
import { checkCsrf } from '../../_lib/request.js';
import { accessClause, ensureTable, formatSnapshot, rateLimit, scopeFor } from '../../_lib/dashboard-snapshots.js';

function snapshotId(params) {
  const id = String(params?.id || '');
  return /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

export async function onRequestGet({ request, env, params }) {
  const guard = await requireAdmin(request, env);
  if (!guard.ok) return guard.response;
  const id = snapshotId(params);
  if (!id) return jsonResponse({ error: 'not_found' }, 404);
  await ensureTable(env.DB);
  const scope = await scopeFor(env, guard.auth);
  const access = accessClause(guard.auth, scope);
  const row = await env.DB.prepare(`SELECT * FROM dashboard_snapshots WHERE id = ? AND ${access.sql}`).bind(id, ...access.binds).first();
  if (!row) return jsonResponse({ error: 'not_found' }, 404);
  return jsonResponse({ snapshot: formatSnapshot(row, true) });
}

export async function onRequestDelete({ request, env, params }) {
  const guard = await requireAdmin(request, env);
  if (!guard.ok) return guard.response;
  const csrf = checkCsrf(request);
  if (csrf) return csrf;
  const limited = await rateLimit(env, guard.auth.user.id);
  if (limited) return limited;
  const id = snapshotId(params);
  if (!id) return jsonResponse({ error: 'not_found' }, 404);
  await ensureTable(env.DB);
  const scope = await scopeFor(env, guard.auth);
  const access = accessClause(guard.auth, scope);
  const res = await env.DB.prepare(`DELETE FROM dashboard_snapshots WHERE id = ? AND ${access.sql}`).bind(id, ...access.binds).run();
  if (!res?.meta?.changes) return jsonResponse({ error: 'not_found' }, 404);
  return jsonResponse({ ok: true });
}

export async function onRequest(context) {
  const method = context.request.method.toUpperCase();
  if (method === 'GET') return onRequestGet(context);
  if (method === 'DELETE') return onRequestDelete(context);
  return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, DELETE' });
}
