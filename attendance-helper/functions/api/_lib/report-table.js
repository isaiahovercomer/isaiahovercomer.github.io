// 週報表 — 純函式：把「試算表格子／AI 轉錄結果」整理成統一的一週資料。不做任何 I/O，方便測試。
//
// 統一的表格格式（deterministic 解析器與 AI 轉錄都輸出這個）：
//   { title, periodText, hierarchy:[...], groups:[{name, cols:[...]}],
//     rows:[{ path:[...], type:'row'|'subtotal'|'total', cells:[...] }] }

export const TOTAL_RE = /(小計|合計|加總|總計|總和|subtotal|total)/i;
const GRAND_RE = /(加總|總計|總和|grand|total)/i;
const PCT_RE = /(占比|佔比|比例|百分比|比率|％|%)/;
const THIS_RE = /^(本週|本周|this\s*week)$/i;
const PREV_RE = /^(上週|上周|last\s*week)$/i;

export function toNumber(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[,，\s]/g, '').replace(/[％%]$/, '');
  if (s === '' || s === '-' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// 列名、欄名會拿來當鍵（用 / 分層），所以名稱裏的半形斜線改成全形；標題、日期這類純顯示文字則保留原樣
function cleanLabel(v, max = 24, keepSlash = false) {
  if (v === null || v === undefined) return '';
  let s = String(v).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!keepSlash) s = s.replace(/\//g, '／');
  return s.length > max ? s.slice(0, max) : s;
}

/** 逗號或 Tab 分隔文字 → 二維陣列（支援雙引號） */
export function parseDelimited(text, delim) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim()));
}

export function textToGrid(text) {
  const t = String(text || '');
  return parseDelimited(t, t.includes('\t') ? '\t' : ',');
}

/** 在格子裏找出一張或多張「上週／本週」報表 */
export function parseGrid(grid) {
  const tables = [];
  const heads = [];
  grid.forEach((r, i) => { if (r.filter((c) => THIS_RE.test(c)).length >= 2) heads.push(i); });
  heads.forEach((h2, t) => {
    const h1 = h2 - 1;
    if (h1 < 0) return;
    const sub = grid[h2];
    const top = grid[h1];
    const end = t + 1 < heads.length ? heads[t + 1] - 1 : grid.length;
    const width = Math.max(sub.length, top.length);
    const firstData = sub.findIndex((c) => c !== '');
    if (firstData < 1) return;

    // 欄位分組：上層是大欄名稱（合併儲存格往右補齊），下層是小欄
    const groups = [];
    const dataCols = [];
    let current = null;
    for (let c = firstData; c < width; c++) {
      const g = cleanLabel(top[c]);
      const s = cleanLabel(sub[c]);
      if (g) { current = { name: g, cols: [] }; groups.push(current); }
      if (!s && !g) continue;
      if (!current) { current = { name: s || `欄${c + 1}`, cols: [] }; groups.push(current); }
      current.cols.push(s);
      dataCols.push(c);
    }

    // 階層欄：資料欄左邊、真的有文字的欄
    const body = grid.slice(h2 + 1, end);
    const hierCols = [];
    for (let c = 0; c < firstData; c++) {
      if (body.some((r) => (r[c] || '') !== '' && toNumber(r[c]) === null)) hierCols.push(c);
    }
    if (!hierCols.length) return;
    const hierarchy = hierCols.map((c, k) => cleanLabel(top[c]) || cleanLabel(sub[c]) || ['會所', '大區', '小區'][k + Math.max(0, 3 - hierCols.length)] || `層${k + 1}`);

    // 表頭上方的文字：第一段是標題、第二段是日期
    const above = [];
    const startAbove = t > 0 ? heads[t - 1] + 1 : 0;
    for (let i = Math.max(startAbove, h1 - 6); i < h1; i++) {
      const txt = (grid[i] || []).filter((c) => c !== '' && toNumber(c) === null);
      if (txt.length === 1 || (txt.length > 1 && i >= h1 - 3)) above.push(txt.join(' '));
    }
    const periodLine = above.find((a) => /[月\/]/.test(a) && /\d|[一二三四五六七八九十]/.test(a) && a !== above[0]) || above.find((a) => /\d+\s*[\/月]/.test(a)) || '';
    const title = above.find((a) => a !== periodLine) || '';

    const carry = hierCols.map(() => '');
    const rows = [];
    body.forEach((r) => {
      const own = hierCols.map((c) => cleanLabel(r[c]));
      const cells = dataCols.map((c) => toNumber(r[c]));
      let deepest = -1;
      own.forEach((v, k) => { if (v) deepest = k; });
      if (deepest < 0 || cells.every((x) => x === null)) {
        own.forEach((v, k) => { if (v && !TOTAL_RE.test(v)) carry[k] = v; });
        return;
      }
      const label = own[deepest];
      if (TOTAL_RE.test(label)) {
        const parent = carry.slice(0, deepest).filter(Boolean);
        rows.push({ path: parent.concat(label), type: GRAND_RE.test(label) ? 'total' : 'subtotal', cells });
        return;
      }
      own.forEach((v, k) => { if (v) carry[k] = v; });
      rows.push({ path: carry.slice(0, deepest + 1).filter(Boolean), type: 'row', cells });
    });
    if (rows.some((r) => r.type === 'row')) tables.push({ title, periodText: periodLine, hierarchy, groups, rows });
  });
  return tables;
}

const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cnToInt(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
  if (s.length === 1 && s in CN) return CN[s];
  return NaN;
}
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const validMD = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** 「十二月十四日至十二月二十日(12/21 12：00)」「12/14-12/20」「2026/12/14～2026/12/20」→ { start, end, asOf } */
export function parsePeriod(text, now = new Date()) {
  let t = String(text || '');
  const found = [];
  t = t.replace(/(\d{4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})\s*日?/g, (all, y, m, d, at) => {
    if (validMD(+m, +d)) found.push({ y: +y, m: +m, d: +d, at });
    return ' '.repeat(all.length);
  });
  const re = /([0-9一二三四五六七八九十〇零兩]{1,3})\s*月\s*([0-9一二三四五六七八九十〇零兩]{1,3})\s*日?|(\d{1,2})\s*\/\s*(\d{1,2})/g;
  let m;
  while ((m = re.exec(t))) {
    const mo = m[1] ? cnToInt(m[1]) : Number(m[3]);
    const da = m[1] ? cnToInt(m[2]) : Number(m[4]);
    if (validMD(mo, da)) found.push({ y: null, m: mo, d: da, at: m.index });
  }
  found.sort((a, b) => a.at - b.at);
  if (found.length < 2) return null;
  const limit = now.getTime() + 14 * 86400000;
  const guessYear = (mo, da) => {
    const y = now.getUTCFullYear();
    return Date.UTC(y, mo - 1, da) <= limit ? y : y - 1;
  };
  const s = found[0];
  const e = found[1];
  const sy = s.y || (e.y ? e.y - (s.m > e.m ? 1 : 0) : guessYear(e.m, e.d) - (s.m > e.m ? 1 : 0));
  const ey = e.y || sy + (s.m > e.m ? 1 : 0);
  const out = { start: iso(sy, s.m, s.d), end: iso(ey, e.m, e.d), asOf: null };
  if (out.end < out.start) return null;
  const a = found[2];
  if (a) {
    const ay = a.y || (a.m < e.m ? ey + 1 : ey);
    const hm = t.slice(a.at).match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
    out.asOf = iso(ay, a.m, a.d) + (hm ? `T${pad(+hm[1])}:${hm[2]}` : '');
  }
  return out;
}

export function rowId(path) {
  return path.join('/');
}

/** 統一表格 → 一週資料（本週值、上週值、欄位結構、小計驗算） */
export function tableToImport(table, now = new Date()) {
  const groups = Array.isArray(table?.groups) ? table.groups : [];
  const plan = [];
  const metrics = [];
  groups.forEach((g) => {
    const name = cleanLabel(g?.name);
    const cols = Array.isArray(g?.cols) && g.cols.length ? g.cols.map((c) => cleanLabel(c)) : [''];
    if (!name) { cols.forEach(() => plan.push(null)); return; }
    const hasThis = cols.some((c) => THIS_RE.test(c)) || (cols.length === 1 && !cols[0]);
    const subs = [];
    cols.forEach((c) => {
      if (THIS_RE.test(c) || (!c && cols.length === 1)) plan.push({ key: name, to: 'values' });
      else if (PREV_RE.test(c)) plan.push({ key: name, to: 'prev' });
      else if (!c || PCT_RE.test(c)) plan.push(null);
      else { plan.push({ key: `${name}/${c}`, to: 'values' }); subs.push(c); }
    });
    const existing = metrics.find((x) => x.key === name);
    if (existing) subs.forEach((s) => { if (!existing.subs.includes(s)) existing.subs.push(s); });
    else metrics.push({ key: name, kind: hasThis ? 'weekly' : 'goal', subs });
  });

  const rows = [];
  const values = {};
  const prev = {};
  const totals = [];
  (Array.isArray(table?.rows) ? table.rows : []).forEach((r) => {
    const path = (Array.isArray(r?.path) ? r.path : []).map((p) => cleanLabel(p)).filter(Boolean);
    const cells = Array.isArray(r?.cells) ? r.cells : [];
    if (!path.length) return;
    const v = {};
    const p = {};
    plan.forEach((slot, i) => {
      if (!slot) return;
      const n = toNumber(cells[i]);
      if (n === null) return;
      (slot.to === 'values' ? v : p)[slot.key] = n;
    });
    const last = path[path.length - 1];
    if (r.type === 'subtotal' || r.type === 'total' || TOTAL_RE.test(last)) {
      totals.push({ path, values: v });
      return;
    }
    const id = rowId(path);
    if (values[id]) return;
    rows.push({ id, path });
    values[id] = v;
    if (Object.keys(p).length) prev[id] = p;
  });

  // 小計／加總驗算：把同一層底下的列加起來，和報表上的小計比對
  const checks = [];
  totals.forEach((tot) => {
    const parent = tot.path.slice(0, -1).join('/');
    const members = rows.filter((r) => !parent || r.id === parent || r.id.startsWith(parent + '/'));
    if (!members.length) return;
    Object.keys(tot.values).forEach((key) => {
      const sum = members.reduce((a, r) => a + (values[r.id][key] || 0), 0);
      if (sum !== tot.values[key]) checks.push({ where: tot.path.join(' '), key, expected: tot.values[key], got: sum });
    });
  });

  return {
    title: cleanLabel(table?.title, 60, true),
    periodText: cleanLabel(table?.periodText, 80, true),
    period: parsePeriod(table?.periodText, now),
    hierarchy: (Array.isArray(table?.hierarchy) ? table.hierarchy : []).map((x) => cleanLabel(x)).filter(Boolean).slice(0, 4),
    rows,
    metrics,
    values,
    prev,
    checks: checks.slice(0, 60),
  };
}

/** 多張表（例如兩個會所各一張）合成一份匯入結果；以第一張的日期為準 */
export function mergeImports(list) {
  const out = { title: '', periodText: '', period: null, hierarchy: [], rows: [], metrics: [], values: {}, prev: {}, checks: [] };
  list.forEach((imp) => {
    if (!out.title && imp.title) out.title = imp.title;
    if (!out.period && imp.period) { out.period = imp.period; out.periodText = imp.periodText; }
    if (imp.hierarchy.length > out.hierarchy.length) out.hierarchy = imp.hierarchy;
    imp.rows.forEach((r) => {
      if (!out.values[r.id]) { out.rows.push(r); out.values[r.id] = {}; }
      Object.assign(out.values[r.id], imp.values[r.id]);
      if (imp.prev[r.id]) out.prev[r.id] = Object.assign(out.prev[r.id] || {}, imp.prev[r.id]);
    });
    out.metrics = mergeMetrics(out.metrics, imp.metrics);
    out.checks = out.checks.concat(imp.checks);
  });
  return out;
}

export function mergeMetrics(a, b) {
  const out = (a || []).map((m) => ({ key: m.key, kind: m.kind, subs: (m.subs || []).slice() }));
  (b || []).forEach((m) => {
    const hit = out.find((x) => x.key === m.key);
    if (!hit) out.push({ key: m.key, kind: m.kind, subs: (m.subs || []).slice() });
    else (m.subs || []).forEach((s) => { if (!hit.subs.includes(s)) hit.subs.push(s); });
  });
  return out;
}

/** 把單位既有結構與新匯入的列、欄合併（既有順序優先） */
export function mergeSchema(schema, imp) {
  const base = schema && typeof schema === 'object' ? schema : {};
  const rows = (base.rows || []).slice();
  (imp.rows || []).forEach((r) => { if (!rows.some((x) => x.id === r.id)) rows.push({ id: r.id, path: r.path }); });
  return {
    hierarchy: (base.hierarchy && base.hierarchy.length >= (imp.hierarchy || []).length ? base.hierarchy : imp.hierarchy) || [],
    rows,
    metrics: mergeMetrics(base.metrics, imp.metrics),
  };
}

/** 驗證前端送來的一週數字：只收有限的非負數字，鍵與列數都有上限 */
export function sanitizeValues(input, maxRows = 400, maxKeys = 80) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  Object.keys(input).slice(0, maxRows).forEach((id) => {
    const rid = String(id).split('/').map((p) => cleanLabel(p)).filter(Boolean).join('/');
    const row = input[id];
    if (!rid || !row || typeof row !== 'object') return;
    const v = {};
    Object.keys(row).slice(0, maxKeys).forEach((k) => {
      const key = String(k).split('/').map((p) => cleanLabel(p)).filter(Boolean).slice(0, 2).join('/');
      const n = toNumber(row[k]);
      if (key && n !== null && n >= 0 && n <= 1e7) v[key] = n;
    });
    out[rid] = v;
  });
  return out;
}

export function isIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
}

export function addDays(isoDate, n) {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
