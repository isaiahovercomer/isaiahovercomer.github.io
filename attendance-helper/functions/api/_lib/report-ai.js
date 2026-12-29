// 週報表 — AI 轉錄（圖片／PDF／文字 → 統一表格 JSON）與 API 金鑰加密保存
// 金鑰由站長在管理後台輸入，AES-GCM 加密後存在 D1；任何 API 都不會把明碼回傳給瀏覽器。
import { getSetting, setSetting, parseJson } from './report-db.js';

export const PROVIDERS = {
  anthropic: { label: 'Anthropic Claude', defaultModel: 'claude-haiku-5-5', pdf: true },
  openai: { label: 'OpenAI', defaultModel: '', pdf: true },
  gemini: { label: 'Google Gemini', defaultModel: '', pdf: true },
  xai: { label: 'xAI Grok', defaultModel: '', pdf: false },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS);

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function aesKey(env) {
  const secret = env?.SESSION_SECRET || env?.AUTH_SECRET;
  if (!secret || typeof secret !== 'string' || secret.length < 16) throw new Error('SESSION_SECRET is not configured');
  const digest = await crypto.subtle.digest('SHA-256', enc.encode('chlife-report-keys:v1:' + secret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(env, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return b64(out);
}

export async function decryptSecret(env, packed) {
  const raw = unb64(packed);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await aesKey(env), raw.slice(12));
  return dec.decode(pt);
}

/** 讀出設定（不含明碼）：[{ provider, label, hasKey, last4, model, pdf }] */
export async function listProviderConfig(env) {
  const cfg = parseJson(await getSetting(env.DB, 'ai_providers'), {});
  return PROVIDER_IDS.map((id) => ({
    provider: id,
    label: PROVIDERS[id].label,
    hasKey: Boolean(cfg[id]?.key),
    last4: cfg[id]?.last4 || '',
    model: cfg[id]?.model || PROVIDERS[id].defaultModel,
    pdf: PROVIDERS[id].pdf,
  }));
}

export async function saveProviderConfig(env, provider, { apiKey, model, clear }, userId) {
  if (!PROVIDERS[provider]) throw new Error('unknown_provider');
  const cfg = parseJson(await getSetting(env.DB, 'ai_providers'), {});
  const cur = cfg[provider] || {};
  if (clear) { delete cur.key; delete cur.last4; }
  if (typeof apiKey === 'string' && apiKey.trim()) {
    const k = apiKey.trim();
    cur.key = await encryptSecret(env, k);
    cur.last4 = k.slice(-4);
  }
  if (typeof model === 'string') cur.model = model.trim().slice(0, 80);
  cfg[provider] = cur;
  await setSetting(env.DB, 'ai_providers', JSON.stringify(cfg), userId);
}

async function loadKeys(env) {
  const cfg = parseJson(await getSetting(env.DB, 'ai_providers'), {});
  const out = [];
  for (const id of PROVIDER_IDS) {
    if (!cfg[id]?.key) continue;
    try {
      out.push({ provider: id, key: await decryptSecret(env, cfg[id].key), model: cfg[id].model || PROVIDERS[id].defaultModel });
    } catch {
      /* SESSION_SECRET 換過，舊金鑰解不開：當作沒設定 */
    }
  }
  return out;
}

export const TRANSCRIBE_PROMPT = [
  '你是表格轉錄員。請把這份「召會生活人數統計報表」逐格轉成 JSON。只輸出 JSON，不要任何說明或 Markdown。',
  '格式：',
  '{"tables":[{"title":"表頭第一行原文","periodText":"日期那一行原文","hierarchy":["會所","大區","小區"],',
  '"groups":[{"name":"福音出訪","cols":["上週","本週","占比"]}],',
  '"rows":[{"path":["二十會所","二十大區","沙鹿"],"type":"row","cells":[5,5,"11.4%"]}]}]}',
  '規則：',
  '1. groups 依表頭由左到右；cols 是該大欄底下每個小欄的原文。只有一欄的大欄，cols 給 [""]。',
  '2. 每一列的 cells 依全部 cols 由左到右攤平，數量必須等於 cols 的總數；空白格填 null；百分比保留原字串。',
  '3. 小計列 type 用 "subtotal"，加總／總計列用 "total"，一般列用 "row"。',
  '4. path 由外層到內層（直向合併的儲存格要往下補齊），最後一個是該列自己的名稱；階層欄（會所、大區、小區等）不算在 groups 裏。',
  '5. 數字必須逐格照抄，不可推算、補值或更正。看不清楚的格子填 null。',
  '6. 一份檔案有多張表就輸出多個 tables。',
].join('\n');

function extractJson(text) {
  if (typeof text !== 'string') return null;
  const t = text.replace(/```(?:json)?/gi, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
}

async function postJson(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  const data = parseJson(text, null);
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || text.slice(0, 200);
    throw new Error(`HTTP ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200)}`);
  }
  return data;
}

/** 呼叫單一供應商。input：{ text } 或 { mime, data(base64), name }；回傳模型的文字輸出 */
export async function callProvider({ provider, key, model }, prompt, input) {
  if (!model) throw new Error('尚未設定模型名稱');
  const isPdf = input?.mime === 'application/pdf';
  const hasFile = Boolean(input?.data);
  const userText = input?.text ? `${prompt}\n\n以下是報表內容：\n${input.text}` : prompt;

  if (provider === 'anthropic') {
    const content = [];
    if (hasFile) content.push({ type: isPdf ? 'document' : 'image', source: { type: 'base64', media_type: input.mime, data: input.data } });
    content.push({ type: 'text', text: userText });
    const data = await postJson(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: 8000, messages: [{ role: 'user', content }] }
    );
    return (data?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  }

  if (provider === 'openai' || provider === 'xai') {
    if (isPdf && !PROVIDERS[provider].pdf) throw new Error('這個供應商不支援 PDF');
    const content = [{ type: 'text', text: userText }];
    if (hasFile) {
      const dataUrl = `data:${input.mime};base64,${input.data}`;
      content.push(isPdf ? { type: 'file', file: { filename: input.name || 'report.pdf', file_data: dataUrl } } : { type: 'image_url', image_url: { url: dataUrl } });
    }
    const base = provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.x.ai/v1';
    const data = await postJson(`${base}/chat/completions`, { Authorization: `Bearer ${key}` }, { model, messages: [{ role: 'user', content }] });
    return data?.choices?.[0]?.message?.content || '';
  }

  if (provider === 'gemini') {
    const parts = [];
    if (hasFile) parts.push({ inline_data: { mime_type: input.mime, data: input.data } });
    parts.push({ text: userText });
    const data = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      { contents: [{ parts }] }
    );
    return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  }

  throw new Error('unknown_provider');
}

/** 依序試已設定金鑰的供應商，回傳 { provider, model, tables } */
export async function transcribe(env, input) {
  const keys = await loadKeys(env);
  if (!keys.length) return { ok: false, error: 'no_api_key', message: '管理後台還沒有設定任何 AI 金鑰' };
  const errors = [];
  for (const k of keys) {
    try {
      const text = await callProvider(k, TRANSCRIBE_PROMPT, input);
      const json = extractJson(text);
      const tables = Array.isArray(json?.tables) ? json.tables : json?.groups ? [json] : null;
      if (!tables || !tables.length) throw new Error('模型沒有回傳可用的表格');
      return { ok: true, provider: k.provider, model: k.model, tables: tables.slice(0, 8) };
    } catch (err) {
      errors.push(`${k.provider}: ${String(err?.message || err).slice(0, 240)}`);
    }
  }
  return { ok: false, error: 'ai_failed', message: errors.join('；') };
}

/** 管理後台「測試連線」：送一句極短的文字，確認金鑰與模型可用 */
export async function testProvider(env, provider) {
  const keys = await loadKeys(env);
  const k = keys.find((x) => x.provider === provider);
  if (!k) return { ok: false, message: '尚未設定金鑰' };
  try {
    const text = await callProvider(k, '請只回覆兩個字：正常', null);
    return { ok: true, message: String(text).trim().slice(0, 40) || '（有回應）', model: k.model };
  } catch (err) {
    return { ok: false, message: String(err?.message || err).slice(0, 300), model: k.model };
  }
}

/** 管理後台「讀取模型清單」：直接問供應商這把金鑰能用哪些模型 */
export async function listModels(env, provider) {
  const keys = await loadKeys(env);
  const k = keys.find((x) => x.provider === provider);
  if (!k) return { ok: false, message: '尚未設定金鑰', models: [] };
  try {
    let url;
    let headers;
    if (provider === 'anthropic') { url = 'https://api.anthropic.com/v1/models?limit=100'; headers = { 'x-api-key': k.key, 'anthropic-version': '2023-06-01' }; }
    else if (provider === 'openai') { url = 'https://api.openai.com/v1/models'; headers = { Authorization: `Bearer ${k.key}` }; }
    else if (provider === 'xai') { url = 'https://api.x.ai/v1/models'; headers = { Authorization: `Bearer ${k.key}` }; }
    else { url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200'; headers = { 'x-goog-api-key': k.key }; }
    const res = await fetch(url, { headers });
    const data = parseJson(await res.text(), null);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${data?.error?.message || ''}`);
    const list = (data?.data || data?.models || [])
      .map((m) => String(m.id || m.name || '').replace(/^models\//, ''))
      .filter((id) => id && !/embed|tts|whisper|audio|image|dall|moderation|realtime|aqa|imagen|veo/i.test(id));
    return { ok: true, models: list.slice(0, 120) };
  } catch (err) {
    return { ok: false, message: String(err?.message || err).slice(0, 300), models: [] };
  }
}
