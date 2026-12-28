// 點名小幫手 — 寫入型 API 共用防護：CSRF（同源＋自訂標頭＋JSON）、大小限制、安全讀取 JSON
import { jsonResponse } from './auth.js';

export const CSRF_HEADER = 'X-Chlife-Request';

/**
 * 寫入請求必須：
 *  1. 帶自訂標頭 X-Chlife-Request: 1（跨站表單無法帶，跨站 fetch 會觸發 CORS 預檢且本站不放行）
 *  2. Content-Type 為 application/json
 *  3. 若瀏覽器送了 Origin / Sec-Fetch-Site，必須是同源
 * 回傳 null 代表通過；否則回傳 403/415 Response。
 */
export function checkCsrf(request) {
  if (request.headers.get(CSRF_HEADER) !== '1') {
    return jsonResponse({ error: 'csrf_header_required' }, 403);
  }
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ct.startsWith('application/json')) {
    return jsonResponse({ error: 'unsupported_media_type' }, 415);
  }
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return jsonResponse({ error: 'cross_origin_forbidden' }, 403);
  }
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') {
    return jsonResponse({ error: 'cross_site_forbidden' }, 403);
  }
  return null;
}

/** 讀取 JSON（限制大小）；回傳 { ok, data } 或 { ok:false, response } */
export async function readJsonLimited(request, maxBytes) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared && declared > maxBytes) {
    return { ok: false, response: jsonResponse({ error: 'payload_too_large', maxBytes }, 413) };
  }
  let text;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: jsonResponse({ error: 'invalid_body' }, 400) };
  }
  if (new TextEncoder().encode(text).length > maxBytes) {
    return { ok: false, response: jsonResponse({ error: 'payload_too_large', maxBytes }, 413) };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: jsonResponse({ error: 'invalid_json' }, 400) };
  }
}

export function cleanText(val, max = 40) {
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  // 去掉控制字元，避免日誌／CSV 注入
  const s = String(val).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return s.length > max ? '' : s;
}
