// 點名小幫手 — 每個帳號自己的「我的召會單位」（GET / PUT /api/settings/unit）
// - 只讀寫「目前登入者本人」的設定（依 session 的 user.id），不能讀寫別人的
// - 寫入需通過 CSRF 檢查；單位名稱必須在白名單內（召會／會所／小區）
import {
  SESSION_COOKIE,
  authenticateRequest,
  clearCookie,
  isSecureRequest,
  jsonResponse,
  recordUsageEvent,
} from '../_lib/auth.js';
import { checkCsrf, cleanText, readJsonLimited } from '../_lib/request.js';
import { CHURCH, HALL_XIAOS, PAI_RE } from '../_lib/units.js';

async function activeUser(request, env) {
  const auth = await authenticateRequest(request, env);
  if (auth.status === 'revoked') {
    return { response: jsonResponse({ error: 'account_revoked', revoked: true }, 403, { 'Set-Cookie': clearCookie(SESSION_COOKIE, { secure: isSecureRequest(request) }) }) };
  }
  if (auth.status !== 'active') return { response: jsonResponse({ error: 'unauthorized' }, 401) };
  return { user: auth.user };
}

export function normalizeUnit(body) {
  const hall = cleanText(body?.hall, 20);
  const xiaos = HALL_XIAOS.get(hall);
  if (!xiaos) return null;
  const xiao = cleanText(body?.xiao, 20);
  const out = { church: CHURCH, hall, xiao: '', pai: '' };
  if (xiao) {
    if (!xiaos.includes(xiao)) return null;
    out.xiao = xiao;
    const pai = cleanText(body?.pai, 12);
    if (pai) {
      if (!PAI_RE.test(pai)) return null;
      out.pai = pai;
    }
  }
  return out;
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  if (method === 'GET') {
    const a = await activeUser(request, env);
    if (a.response) return a.response;
    const row = await env.DB.prepare('SELECT unit_json, updated_at FROM user_settings WHERE user_id = ?').bind(a.user.id).first();
    let unit = null;
    try { unit = row?.unit_json ? normalizeUnit(JSON.parse(row.unit_json)) : null; } catch { unit = null; }
    return jsonResponse({ unit, updatedAt: row?.updated_at || null });
  }
  if (method === 'PUT' || method === 'POST') {
    const csrf = checkCsrf(request);
    if (csrf) return csrf;
    const a = await activeUser(request, env);
    if (a.response) return a.response;
    const body = await readJsonLimited(request, 2048);
    if (!body.ok) return body.response;
    const unit = normalizeUnit(body.data);
    if (!unit) return jsonResponse({ error: 'invalid_unit' }, 422);
    const now = new Date().toISOString();
    await env.DB
      .prepare('INSERT INTO user_settings (user_id, unit_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET unit_json = excluded.unit_json, updated_at = excluded.updated_at')
      .bind(a.user.id, JSON.stringify(unit), now)
      .run();
    try { await recordUsageEvent(env, a.user.id, { eventType: 'unit_save', route: 'me', target: unit.hall }); } catch { /* ignore */ }
    return jsonResponse({ ok: true, unit, updatedAt: now });
  }
  return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, PUT' });
}
