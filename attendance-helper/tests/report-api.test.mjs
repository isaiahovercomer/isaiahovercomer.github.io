// 週報表（/api/report/*）後端測試：node --test tests/report-api.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequest } from '../functions/api/report/[[path]].js';
import { SEED } from '../functions/api/_lib/report-seed.js';
import { parseGrid, textToGrid, tableToImport, parsePeriod } from '../functions/api/_lib/report-table.js';
import { makeEnv, makeReq, login } from './report-mock.mjs';

const call = async (env, path, opts) => {
  const res = await onRequest({ request: makeReq(path, opts), env, waitUntil() {} });
  return { status: res.status, data: await res.json() };
};
const sum = (week, prefix, key) =>
  Object.keys(week.values).filter((id) => id.startsWith(prefix)).reduce((a, id) => a + (week.values[id][key] || 0), 0);

test('內建資料：各會所加總與原報表「加總」列一致', () => {
  const [w0, w1, w2] = SEED.weeks;
  const keys = ['福音出訪', '家聚會', '家聚會/出訪', '家聚會/受訪', '家聚會/青職', '家聚會/新人', '小排', '兒童排', '主日/基數', '主日/目標', '主日', '主日/青職', '主日/新人', '主日/兒童', '禱告聚會', '晨興', '生命讀經', '受浸/目標', '受浸/今年'];
  const expect = (week, hall, totals) => keys.forEach((k, i) => assert.equal(sum(week, hall + '/', k), totals[i], `${week.start} ${hall} ${k}`));
  expect(w1, '二十會所', [16, 145, 48, 97, 12, 6, 97, 43, 147, 156, 126, 5, 3, 21, 44, 78, 28, 40, 18]);
  expect(w1, '二十一會所', [21, 134, 56, 78, 19, 8, 86, 52, 128, 136, 144, 18, 9, 28, 28, 63, 61, 34, 19]);
  expect(w2, '二十會所', [9, 161, 51, 110, 13, 6, 93, 39, 147, 156, 149, 11, 6, 24, 50, 83, 32, 40, 19]);
  expect(w2, '二十一會所', [31, 124, 59, 65, 19, 8, 84, 23, 128, 136, 117, 15, 6, 28, 27, 63, 65, 34, 19]);
  const main = ['福音出訪', '家聚會', '小排', '兒童排', '主日', '禱告聚會', '晨興', '生命讀經'];
  [['二十會所', [9, 162, 120, 30, 181, 47, 84, 23]], ['二十一會所', [29, 134, 81, 23, 144, 26, 63, 72]]].forEach(([hall, totals]) =>
    main.forEach((k, i) => assert.equal(sum(w0, hall + '/', k), totals[i], `12/07 ${hall} ${k}`)));
  // 家聚會＝出訪＋受訪
  [w1, w2].forEach((w) => Object.values(w.values).forEach((v) => assert.equal(v['家聚會'], v['家聚會/出訪'] + v['家聚會/受訪'])));
});

test('日期解析：中文數字、斜線、跨年', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  assert.deepEqual(parsePeriod('十二月十四日至十二月二十日(12/21 12：00)', now), { start: '2026-12-14', end: '2026-12-20', asOf: '2026-12-21T12:00' });
  assert.deepEqual(parsePeriod('12/21-12/27', now), { start: '2026-12-21', end: '2026-12-27', asOf: null });
  assert.deepEqual(parsePeriod('2026/12/28～2027/1/3', now), { start: '2026-12-28', end: '2027-01-03', asOf: null });
  assert.deepEqual(parsePeriod('十二月二十八日至一月三日', new Date('2027-01-05T00:00:00Z')), { start: '2026-12-28', end: '2027-01-03', asOf: null });
  assert.equal(parsePeriod('沒有日期', now), null);
});

// 依內建資料排出一張和原試算表同樣版面的表（含合併儲存格留白、小計、加總、占比欄）
function sheetText(week, prevWeek, hall) {
  const groups = [['福音出訪', ['上週', '本週', '占比']], ['家聚會', ['上週', '本週', '占比', '出訪', '受訪', '青職', '新人']], ['小排', ['上週', '本週', '占比']], ['兒童排', ['上週', '本週']],
    ['主日', ['基數', '目標', '上週', '本週', '青職', '新人', '兒童']], ['禱告聚會', ['上週', '本週', '占比']], ['晨興', ['上週', '本週', '占比']], ['生命讀經', ['上週', '本週', '占比']], ['受浸', ['目標', '今年']]];
  const top = ['會所', '大區', '小區'];
  const sub = ['', '', ''];
  groups.forEach(([g, cols]) => cols.forEach((c, i) => { top.push(i ? '' : g); sub.push(c); }));
  const cell = (v, p, g, c) => (c === '本週' ? v[g] : c === '上週' ? p[g] : c === '占比' ? ((v[g] / v['主日/基數']) * 100).toFixed(1) + '%' : v[`${g}/${c}`]);
  const lines = [['', '台中市召會西二照顧區'], ['', '十二月二十一日至十二月二十七日(12/28 12:00)'], top, sub];
  const ids = Object.keys(week.values).filter((id) => id.startsWith(hall + '/'));
  const add = (a, b) => { Object.keys(b).forEach((k) => { a[k] = (a[k] || 0) + b[k]; }); return a; };
  let lastArea = '';
  let areaSum = [{}, {}];
  const hallSum = [{}, {}];
  const flush = () => { if (lastArea) lines.push(['', '', '小計', ...groups.flatMap(([g, cols]) => cols.map((c) => cell(areaSum[0], areaSum[1], g, c)))]); areaSum = [{}, {}]; };
  ids.forEach((id, i) => {
    const [h, area, name] = id.split('/');
    if (area !== lastArea) { flush(); }
    const v = week.values[id];
    const p = prevWeek.values[id];
    lines.push([i === 0 ? h : '', area !== lastArea ? area : '', name, ...groups.flatMap(([g, cols]) => cols.map((c) => cell(v, p, g, c)))]);
    lastArea = area;
    add(areaSum[0], v); add(areaSum[1], p); add(hallSum[0], v); add(hallSum[1], p);
  });
  flush();
  lines.push(['', '加總', '', ...groups.flatMap(([g, cols]) => cols.map((c) => cell(hallSum[0], hallSum[1], g, c)))]);
  return lines.map((l) => l.join('\t')).join('\n');
}

test('試算表版面解析：合併儲存格、小計、加總、占比欄都處理正確', () => {
  const [, w1, w2] = SEED.weeks;
  const tables = parseGrid(textToGrid(sheetText(w2, w1, '二十會所')));
  assert.equal(tables.length, 1);
  const imp = tableToImport(tables[0], new Date('2026-12-29T00:00:00Z'));
  assert.equal(imp.title, '台中市召會西二照顧區');
  assert.deepEqual(imp.period, { start: '2026-12-21', end: '2026-12-27', asOf: '2026-12-28T12:00' });
  assert.deepEqual(imp.hierarchy, ['會所', '大區', '小區']);
  assert.equal(imp.rows.length, 8);
  assert.deepEqual(imp.checks, [], '小計驗算應該全部相符');
  const id = '二十會所/三十六大區/南福';
  assert.deepEqual(imp.values[id], w2.values[id]);
  assert.equal(imp.prev[id]['主日'], w1.values[id]['主日']);
  assert.deepEqual(imp.metrics.find((m) => m.key === '受浸'), { key: '受浸', kind: 'goal', subs: ['目標', '今年'] });
  assert.ok(!Object.keys(imp.values[id]).some((k) => /占比/.test(k)), '占比不存，改由本週÷基數計算');
});

test('小計對不上時會列出差異', () => {
  const [, w1, w2] = SEED.weeks;
  const broken = sheetText(w2, w1, '二十會所').split('\n');
  const cells = broken[4].split('\t');
  cells[4] = String(Number(cells[4]) + 3); // 第一列福音出訪本週多 3
  broken[4] = cells.join('\t');
  const imp = tableToImport(parseGrid(textToGrid(broken.join('\n')))[0], new Date('2026-12-29T00:00:00Z'));
  assert.ok(imp.checks.some((c) => c.key === '福音出訪'));
});

test('公開報表：不用登入就能看；第一次呼叫自動建表與內建資料', async () => {
  const env = makeEnv();
  const r = await call(env, '/api/report/public?u=west2');
  assert.equal(r.status, 200);
  assert.equal(r.data.unit.name, '台中市召會西二照顧區');
  assert.equal(r.data.unit.canEdit, false);
  assert.equal(r.data.rows.length, 15);
  assert.deepEqual(r.data.weeks.map((w) => w.start), ['2026-12-07', '2026-12-14', '2026-12-21']);
  assert.equal(r.data.weeks[0].derived, true);
  assert.equal((await call(env, '/api/report/public')).data.unit.slug, 'west2', '沒帶 u 時顯示預設單位');
  assert.equal((await call(env, '/api/report/public?u=nope')).status, 404);
  // 再呼叫一次不會重複建立
  await call(env, '/api/report/public?u=west2');
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM report_units').get().n, 1);
});

test('權限：未登入不能寫；寫入要帶防護標頭；一般人不能改別人的單位', async () => {
  const env = makeEnv();
  assert.equal((await call(env, '/api/report/units', { method: 'POST', body: { name: '測試單位' } })).status, 401);
  const a = await login(env, { email: 'a@example.com' });
  const b = await login(env, { email: 'b@example.com' });
  assert.equal((await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '測試單位' }, csrf: false })).status, 403);
  const made = await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '東一照顧區', slug: 'east1', isPublic: false, rowsText: '一會所/一大區/復興\n一會所/一大區/國城' } });
  assert.equal(made.status, 200);
  assert.equal(made.data.slug, 'east1');
  assert.equal((await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '重複', slug: 'east1' } })).status, 409);
  assert.equal((await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '壞網址', slug: 'Bad Slug!' } })).status, 400);
  // 不公開的單位：未登入 401、別人 403、自己 200
  assert.equal((await call(env, '/api/report/public?u=east1')).status, 401);
  assert.equal((await call(env, '/api/report/public?u=east1', { cookie: b.cookie })).status, 403);
  const mine = await call(env, '/api/report/public?u=east1', { cookie: a.cookie });
  assert.equal(mine.status, 200);
  assert.equal(mine.data.unit.canEdit, true);
  assert.equal(mine.data.rows.length, 2);
  // 別人不能改、不能看管理頁，也不能動內建單位
  assert.equal((await call(env, '/api/report/units/east1', { method: 'POST', cookie: b.cookie, body: { name: '被改了' } })).status, 403);
  assert.equal((await call(env, '/api/report/units/east1/manage', { cookie: b.cookie })).status, 403);
  assert.equal((await call(env, '/api/report/units/west2/weeks', { method: 'POST', cookie: a.cookie, body: { start: '2026-12-28', end: '2027-01-03', values: { x: { 主日: 1 } } } })).status, 403);
  // 單位清單：未登入只看得到公開的
  const anon = await call(env, '/api/report/units');
  assert.deepEqual(anon.data.units.map((u) => u.slug), ['west2']);
  const listA = await call(env, '/api/report/units', { cookie: a.cookie });
  assert.ok(listA.data.units.some((u) => u.slug === 'east1' && u.mine && u.canEdit));
});

test('手動存一週：數字清洗、合併兩次匯入、用上週欄補上一週但不蓋掉真資料', async () => {
  const env = makeEnv();
  const a = await login(env, { email: 'a@example.com' });
  await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '東一照顧區', slug: 'east1' } });
  const save = (body) => call(env, '/api/report/units/east1/weeks', { method: 'POST', cookie: a.cookie, body });
  assert.equal((await save({ start: '2026-12-21', end: '2026-12-20', values: { x: { 主日: 1 } } })).status, 400);
  const r1 = await save({
    start: '2026-12-21', end: '2026-12-27', asOf: '2026-12-28T12:00',
    values: { '一會所/復興': { 主日: 30, '主日/基數': 28, 小排: '12', 壞值: 'abc', 負數: -3 } },
    prev: { '一會所/復興': { 主日: 27, 小排: 10 } },
  });
  assert.equal(r1.status, 200);
  const r2 = await save({ start: '2026-12-21', end: '2026-12-27', values: { '一會所/國城': { 主日: 18, '主日/基數': 20 } } });
  assert.equal(r2.status, 200);
  let pub = await call(env, '/api/report/public?u=east1');
  assert.deepEqual(pub.data.weeks.map((w) => [w.start, w.derived]), [['2026-12-14', true], ['2026-12-21', false]]);
  assert.deepEqual(pub.data.weeks[1].values['一會所/復興'], { 主日: 30, '主日/基數': 28, 小排: 12 });
  assert.equal(pub.data.weeks[1].values['一會所/國城']['主日'], 18, '同一週第二次匯入是合併不是覆蓋');
  assert.equal(pub.data.weeks[1].asOf, '2026-12-28T12:00');
  assert.deepEqual(pub.data.rows.map((r) => r.id), ['一會所/復興', '一會所/國城']);
  assert.ok(pub.data.metrics.some((m) => m.key === '主日' && m.subs.includes('基數')));
  // 之後補上 12/14 的真資料，再匯入 12/21（上週欄＝27）不可蓋掉
  await save({ start: '2026-12-14', end: '2026-12-20', values: { '一會所/復興': { 主日: 29 } } });
  await save({ start: '2026-12-21', end: '2026-12-27', values: { '一會所/復興': { 主日: 30 } }, prev: { '一會所/復興': { 主日: 27 } } });
  pub = await call(env, '/api/report/public?u=east1');
  assert.equal(pub.data.weeks[0].values['一會所/復興']['主日'], 29);
  assert.equal(pub.data.weeks[0].derived, false);
  // 刪除一週
  assert.equal((await call(env, '/api/report/units/east1/weeks/delete', { method: 'POST', cookie: a.cookie, body: { start: '2026-12-14' } })).status, 200);
  assert.equal((await call(env, '/api/report/public?u=east1')).data.weeks.length, 1);
});

test('貼上試算表文字：直接解析不耗 AI 額度，並留下匯入紀錄', async () => {
  const env = makeEnv();
  const a = await login(env, { email: 'a@example.com' });
  const [, w1, w2] = SEED.weeks;
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('不應該呼叫外部 API'); };
  try {
    const r = await call(env, '/api/report/parse', { method: 'POST', cookie: a.cookie, body: { kind: 'text', text: sheetText(w2, w1, '二十一會所'), name: '貼上' } });
    assert.equal(r.status, 200);
    assert.equal(r.data.provider, null);
    assert.equal(r.data.import.rows.length, 7);
    assert.equal(r.data.import.values['二十一會所/二十二大區/育英']['晨興'], 18);
    assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM report_imports WHERE status = 'ok'").get().n, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('管理後台：金鑰只有站長能設、加密保存、不回傳明碼；圖片辨識走已設定的供應商', async () => {
  const env = makeEnv();
  const owner = await login(env, { email: 'isaiah.overcomer@gmail.com', name: '站長' });
  const user = await login(env, { email: 'a@example.com' });
  assert.equal((await call(env, '/api/report/admin/overview', { cookie: user.cookie })).status, 403);
  assert.equal((await call(env, '/api/report/admin/keys', { cookie: user.cookie })).status, 403);
  // 還沒設金鑰：圖片辨識回 503 並說明
  const png = Buffer.from('fake-image-bytes').toString('base64');
  const none = await call(env, '/api/report/parse', { method: 'POST', cookie: user.cookie, body: { kind: 'image', mime: 'image/png', data: png, name: 'a.png' } });
  assert.equal(none.status, 503);
  assert.equal(none.data.error, 'no_api_key');

  const fakeKey = 'fake-fake-fake-1234';
  const saved = await call(env, '/api/report/admin/keys', { method: 'POST', cookie: owner.cookie, body: { provider: 'anthropic', apiKey: fakeKey, model: 'claude-haiku-5-5' } });
  assert.equal(saved.status, 200);
  const cfg = saved.data.providers.find((p) => p.provider === 'anthropic');
  assert.deepEqual([cfg.hasKey, cfg.last4, cfg.model], [true, '1234', 'claude-haiku-5-5']);
  assert.ok(!JSON.stringify(saved.data).includes(fakeKey), 'API 回應不可含金鑰明碼');
  const stored = env.DB.sqlite.prepare("SELECT value FROM report_settings WHERE key = 'ai_providers'").get().value;
  assert.ok(!stored.includes(fakeKey), '資料庫裏不可存明碼');

  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), key: init.headers['x-api-key'], body: JSON.parse(init.body) });
    const table = { tables: [{ title: '東一照顧區', periodText: '12/21-12/27', hierarchy: ['小區'], groups: [{ name: '主日', cols: ['基數', '上週', '本週'] }, { name: '小排', cols: ['本週', '占比'] }],
      rows: [{ path: ['復興'], type: 'row', cells: [28, 27, 30, 12, '42.9%'] }, { path: ['國城'], type: 'row', cells: [20, 19, 18, null, null] }, { path: ['小計'], type: 'subtotal', cells: [48, 46, 48, 12, '25%'] }] }] };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n' + JSON.stringify(table) + '\n```' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const r = await call(env, '/api/report/parse', { method: 'POST', cookie: user.cookie, body: { kind: 'image', mime: 'image/png', data: png, name: 'a.png', slug: 'east1' } });
    assert.equal(r.status, 200);
    assert.equal(seen[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(seen[0].key, fakeKey, '送給供應商的是解密後的金鑰');
    assert.equal(seen[0].body.messages[0].content[0].type, 'image');
    assert.equal(r.data.provider, 'anthropic');
    assert.deepEqual(r.data.import.values['復興'], { '主日/基數': 28, 主日: 30, 小排: 12 });
    assert.deepEqual(r.data.import.prev['復興'], { 主日: 27 });
    assert.deepEqual(r.data.import.checks, []);
  } finally {
    globalThis.fetch = realFetch;
  }
  // 站長看得到每個使用者的軌跡與轉換內容
  const over = await call(env, '/api/report/admin/overview', { cookie: owner.cookie });
  assert.equal(over.status, 200);
  assert.ok(over.data.imports.some((i) => i.status === 'ok' && i.email === 'a@example.com' && i.provider === 'anthropic'));
  assert.ok(over.data.events.some((e) => e.event_type === 'parse' && e.email === 'a@example.com'));
  const trail = await call(env, `/api/report/admin/trail?user=${user.user.id}`, { cookie: owner.cookie });
  assert.ok(trail.data.events.length >= 1 && trail.data.imports.length >= 2);
  const detail = await call(env, `/api/report/admin/import?id=${over.data.imports.find((i) => i.status === 'ok').id}`, { cookie: owner.cookie });
  assert.equal(detail.data.import.result.rows.length, 2);
  // 清除金鑰
  const cleared = await call(env, '/api/report/admin/keys', { method: 'POST', cookie: owner.cookie, body: { provider: 'anthropic', clear: true } });
  assert.equal(cleared.data.providers.find((p) => p.provider === 'anthropic').hasKey, false);
});

test('試算表連結同步：只接受 docs.google.com；兩張表合成同一週', async () => {
  const env = makeEnv();
  const a = await login(env, { email: 'a@example.com' });
  await call(env, '/api/report/units', { method: 'POST', cookie: a.cookie, body: { name: '西二', slug: 'w2copy' } });
  const set = (sheets) => call(env, '/api/report/units/w2copy', { method: 'POST', cookie: a.cookie, body: { sheets } });
  assert.equal((await set(['https://evil.example.com/spreadsheets/d/abc'])).status, 400);
  assert.equal((await set(['https://docs.google.com/spreadsheets/d/SHEET_A/edit#gid=11', 'https://docs.google.com/spreadsheets/d/SHEET_A/edit#gid=22'])).status, 200);
  const [, w1, w2] = SEED.weeks;
  const toCsv = (t) => t.split('\n').map((l) => l.split('\t').map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const hall = String(url).includes('gid=11') ? '二十會所' : '二十一會所';
    return new Response(toCsv(sheetText(w2, w1, hall)), { status: 200, headers: { 'Content-Type': 'text/csv' } });
  };
  try {
    const r = await call(env, '/api/report/units/w2copy/sync', { method: 'POST', cookie: a.cookie, body: {} });
    assert.equal(r.status, 200, r.data.message);
    assert.deepEqual(urls, ['https://docs.google.com/spreadsheets/d/SHEET_A/export?format=csv&gid=11', 'https://docs.google.com/spreadsheets/d/SHEET_A/export?format=csv&gid=22']);
    const pub = await call(env, '/api/report/public?u=w2copy');
    assert.equal(pub.data.rows.length, 15);
    assert.equal(pub.data.weeks.length, 2);
    const latest = pub.data.weeks[1];
    assert.equal(sum(latest, '', '主日'), 266);
    assert.equal(sum(pub.data.weeks[0], '', '主日'), 270, '上一週由「上週」欄補上');
    const manage = await call(env, '/api/report/units/w2copy/manage', { cookie: a.cookie });
    assert.equal(manage.data.source.lastSyncStatus, 'ok');
    // 私人試算表（回登入頁 HTML）要給清楚的說明
    globalThis.fetch = async () => new Response('<html>Sign in</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    const fail = await call(env, '/api/report/units/w2copy/sync', { method: 'POST', cookie: a.cookie, body: {} });
    assert.equal(fail.status, 422);
    assert.match(fail.data.message, /知道連結的任何人/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('使用紀錄：未登入也能記瀏覽，但只收允許的事件種類', async () => {
  const env = makeEnv();
  assert.equal((await call(env, '/api/report/event', { method: 'POST', body: { type: 'view', slug: 'west2' } })).status, 200);
  assert.equal((await call(env, '/api/report/event', { method: 'POST', body: { type: 'hack' } })).status, 400);
  assert.equal((await call(env, '/api/report/event', { method: 'POST', body: { type: 'view' }, csrf: false })).status, 403);
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM report_events').get().n, 1);
});
