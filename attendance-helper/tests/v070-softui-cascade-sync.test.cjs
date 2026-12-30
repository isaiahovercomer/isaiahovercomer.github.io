// 點名小幫手 v0.7.0：Soft UI、四層聯動單位選單、「我的」預存單位、自己點名 vs 全區點名、
// 底部兩按鈕不同色調、覆核頁無重複 QR、一鍵同步（前端預檢＋後端驗證／CSRF／去重／誠實狀態）、XSS、局部更新 ≥10x、文案檢查
// 執行：node --test attendance-helper/tests/v070-softui-cascade-sync.test.cjs
// 只用假資料：瀏覽器端 /api/* 全部 mock；後端測試用記憶體 SQLite 模擬 D1，官方系統以假 fetch 取代（不連任何外部系統）
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/workspace/lc-integ/hub/node_modules/playwright');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

let server, base, browser;
before(async () => {
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
});
after(async () => { await browser?.close(); server?.close(); });

const ADMIN = { id: 'u-v7-admin', provider: 'google', email: 'admin@example.test', displayName: '測試管理員', status: 'active', isAdmin: true, identities: [] };
const MEMBER = { id: 'u-v7-member', provider: 'line', email: null, displayName: '測試成員', status: 'active', isAdmin: false, identities: [] };

/** 開 390×844 頁面；opts.me: 'anon' | user；opts.demo: 示範帳號 id；opts.sync: 同步端點回應 */
async function open(opts = {}) {
  const context = await browser.newContext({ locale: opts.locale || 'zh-TW', viewport: opts.viewport || { width: 390, height: 844 } });
  const mock = { me: opts.me || 'anon', syncCalls: [], unitPuts: [], unit: opts.serverUnit || null };
  await context.addInitScript((o) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    if (o.demo) localStorage.setItem('att_session', JSON.stringify(o.demo));
    for (const [k, v] of Object.entries(o.storage || {})) localStorage.setItem(k, JSON.stringify(v));
  }, { demo: opts.demo ? DEMO[opts.demo] : null, storage: opts.storage });
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p === '/api/auth/me') return mock.me === 'anon' ? json(200, { authenticated: false, user: null }) : json(200, { authenticated: true, user: mock.me });
    if (p === '/api/usage/event') return route.fulfill({ status: 204, body: '' });
    if (p === '/api/settings/unit') {
      if (mock.me === 'anon') return json(401, { error: 'unauthorized' });
      if (req.method() === 'PUT') { mock.unitPuts.push({ headers: req.headers(), body: JSON.parse(req.postData() || '{}') }); mock.unit = JSON.parse(req.postData()); return json(200, { ok: true, unit: mock.unit }); }
      return json(200, { unit: mock.unit, updatedAt: null });
    }
    if (p === '/api/sync/attendance') {
      mock.syncCalls.push({ headers: req.headers(), body: JSON.parse(req.postData() || '{}') });
      if (mock.me === 'anon') return json(401, { error: 'unauthorized' });
      const n = JSON.parse(req.postData()).records.length;
      return json(200, opts.sync || { ok: true, status: 'queued', officialConfigured: false, accepted: n, peopleCount: 1, xiaoCount: 1, id: 'sq_test' });
    }
    return json(403, { error: 'forbidden' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 401/.test(m.text())) errors.push(m.text()); });
  await page.goto(base + (opts.hash || ''));
  return { context, page, errors, mock };
}
const DEMO = {
  a1: { id: 'a1', name: '簡晨光（會所管理員）', level: 'church', scopeId: 'c1', role: 'admin' },
  a2: { id: 'a2', name: '大區負責（一會所）', level: 'hall', scopeId: 'h1', role: 'admin' },
  a3: { id: 'a3', name: '小區負責（復興1）', level: 'xiao', scopeId: 'h1x1', role: 'admin' },
  a4: { id: 'a4', name: '陳恩典（弟兄，只點自己）', level: 'member', scopeId: null, role: 'member' },
};
const ls = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);
const waitHash = (page, h) => page.waitForFunction((x) => location.hash === x, h, { timeout: 5000 });
const opts = (page, level) => page.locator(`[data-cascade] select[data-level="${level}"] option`).allTextContents();
const selVal = (page, level) => page.locator(`[data-cascade] select[data-level="${level}"]`).inputValue();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const HALLS_22 = ['一會所', '二會所', '三會所', '四會所', '五會所', '六會所', '七會所', '八會所', '九會所', '十會所', '十一會所', '十二會所', '十三會所', '十四會所', '十五會所', '十六會所', '十七會所', '十八會所', '十九會所', '二十會所', '二十一會所', '二十二會所'];

test('四層聯動選單（全區點名）：召會 → 會所 → 小區 → 小排，下層只跟著上層變化，名單同步更新、空單位有空狀態', async () => {
  const { context, page, errors } = await open({ demo: 'a1', hash: '#group' });
  await page.locator('[data-page="group"]').waitFor();
  assert.deepStrictEqual(await opts(page, 'church'), ['台中市召會']);
  assert.deepStrictEqual(await opts(page, 'hall'), ['全部會所', ...HALLS_22], '22 個會所');
  assert.ok(await page.locator('select[data-level="xiao"]').isDisabled(), '未選會所時小區不可選');
  await page.selectOption('select[data-level="hall"]', '一會所');
  assert.deepStrictEqual(await opts(page, 'xiao'), ['全部小區', '復興1', '國城', '長春', '聽障']);
  await page.selectOption('select[data-level="xiao"]', '復興1');
  const pais = await opts(page, 'pai');
  assert.strictEqual(pais[0], '全部小排');
  assert.ok(pais.includes('1排') && pais.includes('2排'));
  const names1 = await page.locator('[data-roll-list] .tile .tname').allTextContents();
  const ids1 = await page.locator('[data-roll-list] .tile').evaluateAll((a) => a.map((e) => e.dataset.mid));
  assert.ok(names1.length > 0, '復興1 有名單');
  const ok1 = await page.evaluate((names) => {
    const ms = JSON.parse(localStorage.getItem('att_members'));
    return names.every((n) => ms.some((m) => m.name === n && m.hall === '一會所' && m.xiao === '復興1'));
  }, names1);
  assert.ok(ok1, '名單只顯示復興1 的人');
  assert.match(await page.locator('[data-roll-count]').textContent(), new RegExp(`/ ${names1.length} 人`));
  // 小排
  await page.selectOption('select[data-level="pai"]', '2排');
  const subs = await page.locator('[data-roll-list] .tile').count();
  assert.ok(subs > 0 && subs < names1.length, '選 2排 後名單變少');
  // 沒有名單的單位：清楚空狀態，不顯示別單位的人
  await page.selectOption('select[data-level="xiao"]', '長春');
  assert.strictEqual(await selVal(page, 'pai'), '', '換小區後小排重設為全部');
  assert.strictEqual(await page.locator('[data-roll-list] .tile').count(), 0);
  assert.ok(await page.locator('[data-roll-empty]').isVisible());
  assert.match(await page.locator('[data-roll-count]').textContent(), /已點 0 \/ 0 人/);
  // 換會所：小區選項整組換掉並重設
  await page.selectOption('select[data-level="hall"]', '四會所');
  assert.deepStrictEqual(await opts(page, 'xiao'), ['全部小區', '樂群', '貴倫', '烏日', '仁德']);
  assert.strictEqual(await selVal(page, 'xiao'), '');
  const ids4 = await page.locator('[data-roll-list] .tile').evaluateAll((a) => a.map((e) => e.dataset.mid));
  assert.ok(ids4.length > 0 && ids4.every((n) => !ids1.includes(n)), '四會所名單與復興1 不重疊');
  const in4 = await page.evaluate((ids) => ids.every((id) => JSON.parse(localStorage.getItem('att_members')).find((m) => m.id === id).hall === '四會所'), ids4);
  assert.ok(in4, '只顯示四會所的人');
  // 每一個會所的小區清單都只屬於該會所
  for (const h of ['十一會所', '二十一會所']) {
    await page.selectOption('select[data-level="hall"]', h);
    const xs = (await opts(page, 'xiao')).slice(1);
    const expect = await page.evaluate((hn) => window.CHLIFE_UNITS.halls.find((x) => x.name === hn).xiaos.slice(), h);
    assert.deepStrictEqual(xs, expect);
  }
  // 篩選會保留；重整後仍在
  await page.reload();
  await page.locator('[data-page="group"]').waitFor();
  assert.strictEqual(await selVal(page, 'hall'), '二十一會所');
  assert.ok(await noHScroll(page));
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('權限鎖定：大區負責只能在自己的會所內切換；小區負責會所與小區都鎖定', async () => {
  let r = await open({ demo: 'a2', hash: '#group' });
  await r.page.locator('[data-page="group"]').waitFor();
  assert.ok(await r.page.locator('select[data-level="hall"]').isDisabled());
  assert.strictEqual(await selVal(r.page, 'hall'), '一會所');
  assert.deepStrictEqual(await opts(r.page, 'xiao'), ['全部小區', '復興1', '國城', '長春', '聽障']);
  const halls = await r.page.evaluate(() => [...new Set(JSON.parse(localStorage.getItem('att_members')).map((m) => m.hall))]);
  assert.ok(halls.length > 1, '名單含其他會所（測試前提）');
  const shown = await r.page.locator('[data-roll-list] .tile .tname').allTextContents();
  const inHall = await r.page.evaluate((names) => names.every((n) => JSON.parse(localStorage.getItem('att_members')).some((m) => m.name === n && m.hall === '一會所')), shown);
  assert.ok(inHall, '只看到一會所的人');
  assert.deepStrictEqual(r.errors, []);
  await r.context.close();
  r = await open({ demo: 'a3', hash: '#group' });
  await r.page.locator('[data-page="group"]').waitFor();
  assert.ok(await r.page.locator('select[data-level="hall"]').isDisabled());
  assert.ok(await r.page.locator('select[data-level="xiao"]').isDisabled());
  assert.strictEqual(await selVal(r.page, 'xiao'), '復興1');
  assert.deepStrictEqual(r.errors, []);
  await r.context.close();
});

test('「我的」頁：我的召會單位四層設定、儲存後自動帶入點名頁；依帳號隔離', async () => {
  const { context, page, errors } = await open({ demo: 'a1', hash: '#me' });
  const card = page.locator('[data-my-unit]');
  await card.waitFor();
  assert.deepStrictEqual(await card.locator('select[data-level="church"] option').allTextContents(), ['台中市召會']);
  assert.strictEqual((await card.locator('select[data-level="hall"] option').allTextContents())[0], '請選擇會所');
  await card.locator('select[data-level="hall"]').selectOption('十五會所');
  // 選上層：下層立即重算並重設為該層第一個有效選項
  assert.deepStrictEqual(await card.locator('select[data-level="xiao"] option').allTextContents(), ['松勇', '南興', '潭子', '新美', '東美']);
  assert.strictEqual(await card.locator('select[data-level="xiao"]').inputValue(), '松勇');
  await card.locator('select[data-level="xiao"]').selectOption('潭子');
  assert.strictEqual(await card.locator('select[data-level="pai"]').inputValue(), '1排');
  await card.locator('select[data-level="pai"]').selectOption('3排');
  await page.locator('[data-unit-save]').click();
  assert.deepStrictEqual(await ls(page, 'att_unit:demo:a1'), { church: '台中市召會', hall: '十五會所', xiao: '潭子', pai: '3排' });
  assert.match(await page.locator('[data-unit-status]').textContent(), /十五會所 · 潭子 · 3排/);
  // 自己點名頁帶入
  await page.evaluate(() => { location.hash = 'check'; });
  await page.locator('[data-page="self"]').waitFor();
  assert.match(await page.locator('[data-self-unit]').textContent(), /十五會所 · 潭子 · 3排/);
  assert.strictEqual(await page.locator('[data-unit-missing]').count(), 0);
  // 全區點名預設帶入
  await page.evaluate(() => { location.hash = 'group'; });
  await page.locator('[data-page="group"]').waitFor();
  assert.strictEqual(await selVal(page, 'hall'), '十五會所');
  assert.strictEqual(await selVal(page, 'xiao'), '潭子');
  assert.strictEqual(await selVal(page, 'pai'), '3排');
  assert.ok(await page.locator('[data-roll-empty]').isVisible(), '潭子沒有示範名單 → 空狀態');
  // 換成另一個示範帳號：不沿用 a1 的單位
  await page.evaluate(() => { localStorage.setItem('att_session', JSON.stringify({ id: 'a3', name: 'x', level: 'xiao', scopeId: 'h1x1', role: 'admin' })); location.hash = 'me'; });
  await page.reload();
  await page.locator('[data-my-unit]').waitFor();
  assert.match(await page.locator('[data-unit-status]').textContent(), /還沒設定所屬單位/);
  assert.strictEqual(await ls(page, 'att_unit:demo:a3'), null);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('真實帳號：單位存到帳號設定（PUT 帶 CSRF 標頭），換帳號不沿用', async () => {
  const { context, page, errors, mock } = await open({ me: ADMIN, hash: '#me' });
  const card = page.locator('[data-my-unit]');
  await card.waitFor();
  await card.locator('select[data-level="hall"]').selectOption('七會所');
  await card.locator('select[data-level="xiao"]').selectOption('大坑');
  await page.locator('[data-unit-save]').click();
  await page.waitForFunction(() => document.querySelector('.toast') && /已同步到帳號/.test(document.querySelector('.toast').textContent));
  assert.strictEqual(mock.unitPuts.length, 1);
  assert.strictEqual(mock.unitPuts[0].headers['x-chlife-request'], '1');
  assert.deepStrictEqual(mock.unitPuts[0].body, { church: '台中市召會', hall: '七會所', xiao: '大坑', pai: '1排' });
  assert.ok(await ls(page, 'att_unit:auth:' + ADMIN.id));
  // 換成另一個真實帳號（伺服器上沒有設定）
  mock.me = MEMBER; mock.unit = null;
  await page.reload();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('att_session') || '{}').userId === 'u-v7-member');
  await page.evaluate(() => { location.hash = 'check'; });
  await page.locator('[data-page="self"]').waitFor();
  assert.strictEqual(await page.locator('[data-self-unit]').count(), 0, '不可沿用前一帳號的單位');
  assert.ok(await page.locator('[data-unit-missing]').isVisible());
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('伺服器上的單位設定會帶回新裝置', async () => {
  const { context, page, errors } = await open({ me: ADMIN, hash: '#check', serverUnit: { church: '台中市召會', hall: '九會所', xiao: '榮總', pai: '2排' } });
  await page.waitForFunction(() => document.querySelector('[data-self-unit]') && /九會所 · 榮總 · 2排/.test(document.querySelector('[data-self-unit]').textContent));
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('第 1 頁自己點名（每個人都有）與第 2 頁全區點名：同一人同一聚會是同一筆紀錄，不重複計算', async () => {
  const { context, page, errors } = await open({ demo: 'a1', hash: '#check' });
  await page.locator('[data-page="self"]').waitFor();
  // 管理員先配對自己的名字
  await page.locator('[data-page="self"]').getByRole('button', { name: '去配對名字' }).click();
  await waitHash(page, '#pair');
  await page.getByRole('button', { name: '就是我，送出確認' }).click();
  await waitHash(page, '#check');
  const meId = await ls(page, 'att_me_member');
  const me = await page.evaluate((id) => JSON.parse(localStorage.getItem('att_members')).find((m) => m.id === id), meId);
  assert.strictEqual(await page.locator('[data-self-name]').textContent(), me.name);
  const tile = page.locator('[data-self-list] .tile[data-type="小排"]');
  await tile.click();
  assert.strictEqual(await tile.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('[data-self-count]').textContent(), /本週已點 1 項/);
  // 全區點名：同一個人的小排已經點上
  await page.evaluate((u) => { localStorage.setItem('att_group_filter:demo:a1', JSON.stringify({ hall: u.hall, xiao: u.xiao, pai: u.pai })); localStorage.setItem('att_roll_type', JSON.stringify('小排')); location.hash = 'group'; }, me);
  await page.locator('[data-page="group"]').waitFor();
  const gtile = page.locator(`[data-roll-list] .tile[data-mid="${meId}"]`);
  assert.strictEqual(await gtile.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('[data-roll-count]').textContent(), /已點 1 \//);
  // 在全區點名取消 → 自己點名也取消（同一筆）
  await gtile.click();
  assert.strictEqual(await gtile.getAttribute('aria-pressed'), 'false');
  // 只看非種子資料（種子是上週的示範紀錄 by:'seed'）
  const keys = await page.evaluate((id) => { const a = JSON.parse(localStorage.getItem('att_att')); return Object.keys(a).filter((k) => k.startsWith(id + '|小排|') && a[k].by !== 'seed'); }, meId);
  assert.deepStrictEqual(keys, []);
  await page.evaluate(() => { location.hash = 'check'; });
  await page.locator('[data-page="self"]').waitFor();
  assert.strictEqual(await page.locator('[data-self-list] .tile[data-type="小排"]').getAttribute('aria-pressed'), 'false');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('未配對時自己點名先記在帳號上，配對後合併到名單名字，不重複', async () => {
  const { context, page, errors } = await open({ demo: 'a2', hash: '#check' });
  await page.locator('[data-page="self"]').waitFor();
  await page.locator('[data-self-list] .tile[data-type="主日"]').click();
  await page.locator('[data-self-list] .tile[data-type="禱告"]').click();
  const before = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('att_att'))).filter((k) => k.startsWith('acct:demo:a2|')));
  assert.strictEqual(before.length, 2);
  await page.evaluate(() => { location.hash = 'pair'; });
  await page.getByRole('button', { name: '就是我，送出確認' }).click();
  await waitHash(page, '#check');
  const meId = await ls(page, 'att_me_member');
  const after = await page.evaluate((id) => { const a = JSON.parse(localStorage.getItem('att_att')); return { acct: Object.keys(a).filter((k) => k.startsWith('acct:demo:a2|')).length, mine: Object.keys(a).filter((k) => k.startsWith(id + '|主日|') || k.startsWith(id + '|禱告|')).length }; }, meId);
  assert.strictEqual(after.acct, 0);
  assert.ok(after.mine >= 2);
  assert.match(await page.locator('[data-self-count]').textContent(), /本週已點 2 項/);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('底部兩個前往其他頁的按鈕：合照（暖琥珀）與聚會 QR（靛紫）不同色；一般成員是「掃描聚會 QR」', async () => {
  let r = await open({ demo: 'a1', hash: '#check' });
  await r.page.locator('[data-page="self"]').waitFor();
  for (const route of ['check', 'group']) {
    await r.page.evaluate((h) => { location.hash = h; }, route);
    await r.page.locator(`[data-page="${route === 'check' ? 'self' : 'group'}"]`).waitFor();
    const photo = r.page.locator('[data-action="photo"]');
    const qr = r.page.locator('[data-action="qr"]');
    assert.match(await photo.getAttribute('class'), /\bamber\b/);
    assert.match(await qr.getAttribute('class'), /\bindigo\b/);
    assert.match(await qr.textContent(), /產生聚會 QR/);
    const [bp, bq] = await Promise.all([photo, qr].map((l) => l.evaluate((e) => getComputedStyle(e).backgroundImage + '|' + getComputedStyle(e).color)));
    assert.notStrictEqual(bp, bq, '兩個按鈕的色調必須不同');
    for (const l of [photo, qr]) { const b = await l.boundingBox(); assert.ok(b.height >= 44, '觸控區 ≥ 44px'); }
  }
  await r.page.locator('[data-action="qr"]').click();
  await waitHash(r.page, '#qr');
  assert.deepStrictEqual(r.errors, []);
  await r.context.close();
  r = await open({ demo: 'a4', hash: '#check' });
  await r.page.locator('[data-page="self"]').waitFor();
  assert.match(await r.page.locator('[data-action="scan"]').textContent(), /掃描聚會 QR/);
  const navText = (await r.page.locator('nav.tab a').allTextContents()).map((x) => x.trim());
  assert.deepStrictEqual(navText, ['自己點名', '掃聚會QR', '我的']);
  await r.page.locator('[data-action="scan"]').click();
  await waitHash(r.page, '#scan');
  // 一般成員不可進全區點名（未配對的成員被導回落點：配對名字）
  await r.page.evaluate(() => { location.hash = 'group'; });
  await waitHash(r.page, '#pair');
  assert.deepStrictEqual(r.errors, []);
  await r.context.close();
});

test('底部導覽 5 格：390px 與 430px 不擠、不換行、不溢出（中英文）', async () => {
  for (const [locale, vp] of [['zh-TW', 390], ['zh-TW', 430], ['en-US', 390]]) {
    const { context, page, errors } = await open({ demo: 'a1', hash: '#group', locale, viewport: { width: vp, height: 900 } });
    await page.locator('nav.tab a').first().waitFor();
    const bad = await page.evaluate(() => [...document.querySelectorAll('nav.tab a span')].filter((s) => s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().height > 16).map((s) => s.textContent));
    assert.deepStrictEqual(bad, [], `${locale} ${vp}px 導覽文字溢出或換行`);
    assert.strictEqual(await page.locator('nav.tab a').count(), 5);
    assert.ok(await noHScroll(page));
    assert.deepStrictEqual(errors, []);
    await context.close();
  }
});

test('覆核匯出：沒有重複的「聚會 QR code」按鈕；一鍵同步預檢＋誠實回報「尚未寫入官方系統」', async () => {
  const { context, page, errors, mock } = await open({ me: ADMIN, hash: '#review' });
  await page.locator('[data-page="review"]').waitFor();
  assert.strictEqual(await page.locator('[data-page="review"] button', { hasText: /聚會\s*QR/ }).count(), 0, '覆核頁不可再放 QR 按鈕');
  const syncBtn = page.locator('[data-sync-btn]');
  assert.match(await syncBtn.getAttribute('class'), /\bemerald\b/);
  assert.match(await syncBtn.getAttribute('aria-label'), /一鍵同步全區資料到點名系統（免下載上傳）/);
  assert.ok(await page.locator('[data-export]').isVisible(), '仍保留 Excel 備援');
  // 同步按鈕在匯出按鈕上方
  const [ys, ye] = await Promise.all([syncBtn.boundingBox(), page.locator('[data-export]').boundingBox()]);
  assert.ok(ys.y < ye.y);
  // 先點幾個人（本週）
  await page.evaluate(() => {
    const ms = JSON.parse(localStorage.getItem('att_members'));
    const att = JSON.parse(localStorage.getItem('att_att'));
    const d = new Date(); const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3);
    const ft = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); ft.setUTCDate(ft.getUTCDate() - ((ft.getUTCDay() + 6) % 7) + 3);
    const w = 1 + Math.round((t - ft) / 604800000); const y = t.getUTCFullYear();
    ms.slice(0, 3).forEach((m) => { att[`${m.id}|主日|${y}|${w}`] = { status: 'done', by: 'test', ts: 1 }; att[`${m.id}|禱告|${y}|${w}`] = { status: 'wait', by: 'test', ts: 1 }; });
    // 重複 UUID（同一人兩筆名單）：預檢要去重
    ms.push(Object.assign({}, ms[0], { id: 'dup-row' }));
    att[`dup-row|主日|${y}|${w}`] = { status: 'done', by: 'test', ts: 1 };
    // 缺欄位：不送出
    ms.push({ id: 'bad-row', uuid: '', name: '缺欄位測試', hall: '一會所', xiao: '復興1', pai: '1排', group: '青職', identity: '聖徒' });
    att[`bad-row|主日|${y}|${w}`] = { status: 'done', by: 'test', ts: 1 };
    localStorage.setItem('att_members', JSON.stringify(ms));
    localStorage.setItem('att_att', JSON.stringify(att));
  });
  await page.reload();
  await page.locator('[data-page="review"]').waitFor();
  const summary = await page.locator('[data-sync-summary]').textContent();
  assert.match(summary, /共 \d+ 個小區、3 人、6 筆出席紀錄通過檢查/);
  assert.match(await page.locator('[data-sync-preview]').textContent(), /已去除重複 1 筆/);
  assert.match(await page.locator('[data-sync-preview]').textContent(), /缺欄位測試/);
  await syncBtn.click();
  await page.locator('[data-sync-result].queued').waitFor();
  const res = await page.locator('[data-sync-result]').textContent();
  assert.match(res, /全區同步封包已驗證並暫存於雲端待傳佇列（共 6 筆）/);
  assert.match(res, /尚未寫入官方系統/);
  assert.doesNotMatch(res, /已同步到點名系統/, '不可假造已寫入');
  assert.strictEqual(mock.syncCalls.length, 1);
  const call = mock.syncCalls[0];
  assert.strictEqual(call.headers['x-chlife-request'], '1');
  assert.match(call.headers['content-type'], /application\/json/);
  assert.strictEqual(call.body.records.length, 6);
  assert.strictEqual(new Set(call.body.records.map((r) => r.uuid + '|' + r.meeting)).size, 6, '送出前已去重');
  assert.ok(call.body.records.every((r) => r.uuid && r.name && r.hall && r.xiao && r.pai && r.meeting));
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('一鍵同步：示範身分會被後端拒絕（不可繞過權限），畫面誠實說明', async () => {
  const { context, page, errors, mock } = await open({ demo: 'a1', hash: '#review' });
  await page.locator('[data-page="review"]').waitFor();
  await page.evaluate(() => { location.hash = 'group'; });
  await page.locator('[data-roll-list] .tile').first().click();
  await page.evaluate(() => { location.hash = 'review'; });
  await page.locator('[data-sync-btn]').click();
  await page.locator('[data-sync-result].err').waitFor();
  assert.match(await page.locator('[data-sync-result]').textContent(), /需要用真實帳號登入（管理員）才能同步/);
  assert.strictEqual(mock.syncCalls.length, 1, '仍交給後端判斷權限');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('一鍵同步：已接上官方系統時顯示真正的同步結果', async () => {
  const { context, page, errors } = await open({ me: ADMIN, hash: '#group', sync: { ok: true, status: 'sent', officialConfigured: true, accepted: 1, peopleCount: 1, xiaoCount: 1 } });
  await page.locator('[data-roll-list] .tile').first().click();
  await page.evaluate(() => { location.hash = 'review'; });
  await page.locator('[data-sync-btn]').click();
  await page.locator('[data-sync-result].ok').waitFor();
  assert.match(await page.locator('[data-sync-result]').textContent(), /已同步到點名系統（共 1 筆）/);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('XSS：名單姓名、配對來源、帳號名稱含 HTML 也只會當文字顯示', async () => {
  const evil = '<img src=x onerror="window.__xss=1">';
  const { context, page, errors } = await open({
    demo: 'a1', hash: '#group',
    storage: { att_seed_v: 0 },
  });
  await page.locator('[data-page="group"]').waitFor();
  await page.evaluate((e) => {
    const ms = JSON.parse(localStorage.getItem('att_members'));
    ms.unshift({ id: 'evil', uuid: 'U-evil', name: e, sex: '弟兄', hall: '一會所', xiao: '復興1', pai: e, group: '青職', identity: '聖徒', bound: true, face: 0 });
    localStorage.setItem('att_members', JSON.stringify(ms));
    const pend = JSON.parse(localStorage.getItem('att_pending'));
    pend.push({ kind: 'pair', memberId: 'evil', memberName: e, pai: e, from: e, ts: 1 });
    pend.push({ kind: 'newinfo', memberName: e, ts: 1 });
    localStorage.setItem('att_pending', JSON.stringify(pend));
    localStorage.setItem('att_group_filter:demo:a1', JSON.stringify({ hall: '一會所', xiao: '復興1', pai: '' }));
    const s = JSON.parse(localStorage.getItem('att_session')); s.name = e; localStorage.setItem('att_session', JSON.stringify(s));
  }, evil);
  await page.reload();
  for (const h of ['group', 'review', 'pair', 'photo', 'me', 'zone', 'check', 'add']) {
    await page.evaluate((x) => { location.hash = x; }, h);
    await page.waitForTimeout(80);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#app img').length), 0, `${h}: 出現注入的 <img>`);
  }
  await page.evaluate(() => { location.hash = 'group'; });
  await page.locator('[data-roll-search]').fill('<img');
  assert.strictEqual(await page.locator('[data-roll-list] .tile:not(.hide)').count(), 1);
  assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('效能：全區點名局部更新比整頁重建快 10 倍以上（600 人名單實測），且不跳回頂端', async () => {
  const { context, page, errors } = await open({ demo: 'a1', hash: '#group' });
  await page.locator('[data-page="group"]').waitFor();
  await page.evaluate(() => {
    const ms = JSON.parse(localStorage.getItem('att_members'));
    for (let i = 0; i < 600; i++) ms.push({ id: 'perf-' + i, uuid: 'P' + i, name: '效能' + i, sex: '弟兄', hall: '一會所', xiao: '復興1', pai: '1排', group: '青職', identity: '聖徒', bound: true, face: 0 });
    localStorage.setItem('att_members', JSON.stringify(ms));
    localStorage.setItem('att_group_filter:demo:a1', JSON.stringify({ hall: '一會所', xiao: '復興1', pai: '1排' }));
  });
  await page.reload();
  await page.locator('[data-roll-list] .tile').nth(500).waitFor({ state: 'attached' });
  await page.evaluate(() => window.scrollTo(0, 4000));
  const r = await page.evaluate(async () => {
    const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const local = [];
    for (let i = 0; i < 30; i++) {
      const tiles = document.querySelectorAll('[data-roll-list] .tile');
      const t = performance.now(); tiles[100 + i].click(); void document.body.offsetHeight; local.push(performance.now() - t);
      await new Promise((r) => requestAnimationFrame(r));
    }
    const y = window.scrollY;
    const full = [];
    for (let i = 0; i < 10; i++) { const t = performance.now(); window.render(); void document.body.offsetHeight; full.push(performance.now() - t); }
    return { local: med(local), full: med(full), y, tiles: document.querySelectorAll('[data-roll-list] .tile').length };
  });
  console.log(`# 局部更新中位數 ${r.local.toFixed(2)}ms；整頁重建中位數 ${r.full.toFixed(2)}ms；倍數 ${(r.full / r.local).toFixed(1)}x；名單 ${r.tiles} 人`);
  assert.ok(r.tiles >= 600);
  assert.ok(r.full / Math.max(r.local, 0.05) >= 10, `局部更新需快 10 倍以上（實測 ${(r.full / r.local).toFixed(1)}x）`);
  assert.ok(r.y >= 3000, '點名後不跳回頂端');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('Soft UI：底色、雙向陰影、大圓角、按壓凹陷；所有關鍵畫面 390px 零水平溢位、按鈕文字不截斷', async () => {
  const css = fs.readFileSync(path.join(root, 'assets/app.css'), 'utf8');
  assert.match(css, /--bg:#eef2f7/);
  assert.match(css, /--raise:7px 7px 16px var\(--lo\),-7px -7px 16px var\(--hi\)/);
  assert.match(css, /\.btn:active\{box-shadow:var\(--press\)/);
  for (const cls of ['primary', 'amber', 'indigo', 'emerald', 'danger']) assert.match(css, new RegExp(`\\.btn\\.${cls}\\{`));
  for (const demo of ['a1', 'a4']) {
    const { context, page, errors } = await open({ demo, hash: '#check' });
    await page.locator('[data-page="self"]').waitFor();
    const routes = demo === 'a1' ? ['check', 'group', 'zone', 'review', 'me', 'qr', 'add', 'photo', 'pair'] : ['check', 'scan', 'me', 'photo', 'pair'];
    for (const h of routes) {
      await page.evaluate((x) => { location.hash = x; }, h);
      await page.waitForTimeout(60);
      assert.ok(await noHScroll(page), `${demo} ${h}: 水平溢位`);
      const over = await page.evaluate(() => [...document.querySelectorAll('button, .tile, nav.tab a, .pill, select')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 30)));
      assert.deepStrictEqual(over, [], `${demo} ${h}: 文字溢出`);
      const radius = await page.evaluate(() => { const c = document.querySelector('.card,.tile'); return c ? parseFloat(getComputedStyle(c).borderTopLeftRadius) : 18; });
      assert.ok(radius >= 18 && radius <= 22, `${h}: 圓角 ${radius}`);
    }
    assert.deepStrictEqual(errors, []);
    await context.close();
  }
});

/* ===================== 後端：/api/sync/attendance、/api/settings/unit ===================== */
const { DatabaseSync } = require('node:sqlite');
function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  const dir = path.join(root, 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  const wrap = (sql, bound = []) => ({
    bind(...p) { return wrap(sql, p.map((v) => (v === undefined ? null : v))); },
    async first(col) { const r = sqlite.prepare(sql).get(...bound); return r ? (col ? r[col] : { ...r }) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...bound).map((r) => ({ ...r })), success: true }; },
    async run() { const i = sqlite.prepare(sql).run(...bound); return { success: true, meta: { changes: Number(i.changes) } }; },
  });
  return { sqlite, prepare: (sql) => wrap(sql) };
}
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
async function backend() {
  const auth = await imp('functions/api/_lib/auth.js');
  const sync = await imp('functions/api/sync/attendance.js');
  const unit = await imp('functions/api/settings/unit.js');
  const env = { DB: createMockD1(), SESSION_SECRET: 'test-session-secret-at-least-32-chars-long!', ADMIN_EMAILS: 'admin@example.test' };
  const admin = (await auth.upsertOAuthUser(env, { provider: 'google', providerSub: 'g-admin', email: 'admin@example.test', displayName: '測試管理員' })).user;
  const member = (await auth.upsertOAuthUser(env, { provider: 'line', providerSub: 'l-member', email: 'member@example.test', displayName: '測試成員' })).user;
  const cookieOf = async (u) => (await auth.createSessionCookie(u, new Request('https://chlife.test/'), env)).split(';')[0];
  return { auth, sync, unit, env, admin, member, cookieOf };
}
const REC = (i, extra = {}) => ({ uuid: 'U' + (10000 + i), name: '測試' + i, hall: '一會所', xiao: '復興1', pai: '1排', meeting: '主日', ...extra });
function req(url, { method = 'POST', cookie, body, headers = {} } = {}) {
  const h = { 'Content-Type': 'application/json', 'X-Chlife-Request': '1', Origin: 'https://chlife.test', ...headers };
  if (cookie) h.Cookie = cookie;
  for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
  return new Request('https://chlife.test' + url, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
}

test('後端 /api/sync/attendance：權限（未登入 401、非管理員 403）、CSRF、大小、欄位驗證', async () => {
  const { sync, env, admin, member, cookieOf } = await backend();
  const call = (r, extra = {}) => sync.onRequest({ request: r, env, ...extra });
  const body = { batchId: 'b1', year: 2026, week: 52, records: [REC(1)] };
  assert.strictEqual((await call(req('/api/sync/attendance', { body }))).status, 401, '示範身分／未登入');
  assert.strictEqual((await call(req('/api/sync/attendance', { body, cookie: await cookieOf(member) }))).status, 403, '一般成員');
  const ac = await cookieOf(admin);
  assert.strictEqual((await call(req('/api/sync/attendance', { body, cookie: ac, headers: { 'X-Chlife-Request': null } }))).status, 403, '缺 CSRF 標頭');
  assert.strictEqual((await call(req('/api/sync/attendance', { body, cookie: ac, headers: { Origin: 'https://evil.example' } }))).status, 403, '跨站 Origin');
  assert.strictEqual((await call(req('/api/sync/attendance', { body, cookie: ac, headers: { 'Sec-Fetch-Site': 'cross-site' } }))).status, 403, '跨站 Sec-Fetch-Site');
  assert.strictEqual((await call(req('/api/sync/attendance', { body: JSON.stringify(body), cookie: ac, headers: { 'Content-Type': 'text/plain' } }))).status, 415);
  const big = 'x'.repeat(sync.MAX_BYTES + 10);
  assert.strictEqual((await call(req('/api/sync/attendance', { body: JSON.stringify({ pad: big }), cookie: ac }))).status, 413, '大小限制');
  for (const bad of [REC(2, { hall: '不存在會所' }), REC(3, { xiao: '國城X' }), REC(4, { meeting: '不明' }), REC(5, { uuid: '<script>' }), REC(6, { name: '' }), REC(7, { pai: '' })]) {
    const r = await call(req('/api/sync/attendance', { body: { ...body, records: [bad] }, cookie: ac }));
    assert.strictEqual(r.status, 422, JSON.stringify(bad));
  }
  assert.strictEqual((await call(req('/api/sync/attendance', { body: { ...body, week: 99 }, cookie: ac }))).status, 422);
  assert.strictEqual((await call(req('/api/sync/attendance', { body: { ...body, records: Array.from({ length: sync.MAX_RECORDS + 1 }, (_, i) => REC(i)) }, cookie: ac }))).status, 422);
  assert.strictEqual((await call(req('/api/sync/attendance', { method: 'GET', cookie: ac, body: undefined }))).status, 405);
  assert.strictEqual(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM sync_queue').get().n, 0, '被拒絕的請求不寫入任何資料');
});

test('後端 /api/sync/attendance：未設定官方憑證 → 驗證、去重後存入佇列並誠實回報；重送不重複建立', async () => {
  const { sync, env, admin, cookieOf } = await backend();
  const ac = await cookieOf(admin);
  let fetched = 0;
  const call = (b) => sync.onRequest({ request: req('/api/sync/attendance', { body: b, cookie: ac }), env, fetchImpl: async () => { fetched++; return new Response('{}'); } });
  const records = [REC(1), REC(1), REC(2), REC(2, { meeting: '禱告' }), REC(3, { hall: '四會所', xiao: '樂群' })];
  const r = await call({ batchId: 'b1', year: 2026, week: 52, records });
  assert.strictEqual(r.status, 200);
  const d = await r.json();
  assert.strictEqual(d.status, 'queued');
  assert.strictEqual(d.officialConfigured, false);
  assert.strictEqual(d.accepted, 4);
  assert.strictEqual(d.duplicatesRemoved, 1);
  assert.strictEqual(d.peopleCount, 3);
  assert.strictEqual(d.xiaoCount, 2);
  assert.match(d.message, /尚未寫入官方系統/);
  assert.strictEqual(fetched, 0, '沒有憑證時絕不呼叫官方系統');
  const row = env.DB.sqlite.prepare('SELECT * FROM sync_queue').get();
  assert.strictEqual(row.status, 'queued');
  assert.strictEqual(row.record_count, 4);
  assert.strictEqual(row.created_by, admin.id);
  // 順序不同、內容相同 → 同一封包，不重複建立
  const r2 = await (await call({ batchId: 'b2', year: 2026, week: 52, records: records.slice().reverse() })).json();
  assert.strictEqual(r2.duplicate, true);
  assert.strictEqual(r2.id, d.id);
  assert.strictEqual(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM sync_queue').get().n, 1);
  const ev = env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM usage_events WHERE event_type = 'sync_attendance'").get().n;
  assert.ok(ev >= 1, '記錄同步事件');
  // 頻率限制
  let last;
  for (let i = 0; i < 8; i++) last = await call({ year: 2026, week: 52, records: [REC(100 + i)] });
  assert.strictEqual(last.status, 429);
});

test('後端 /api/sync/attendance：已設定官方憑證 → 伺服器轉送（Bearer、冪等鍵），token 不外洩；失敗誠實回報', async () => {
  const { sync, env, admin, cookieOf } = await backend();
  const ac = await cookieOf(admin);
  const token = 'fake-token-for-test-only';
  const env2 = { ...env, CHLIFE_OFFICIAL_API_URL: 'https://official.example.test/import', CHLIFE_OFFICIAL_API_TOKEN: token };
  const sent = [];
  const okFetch = async (url, init) => { sent.push({ url, init }); return new Response('{"imported":2}', { status: 200 }); };
  const r = await sync.onRequest({ request: req('/api/sync/attendance', { body: { year: 2026, week: 52, records: [REC(1), REC(2)] }, cookie: ac }), env: env2, fetchImpl: okFetch });
  const txt = await r.text();
  const d = JSON.parse(txt);
  assert.strictEqual(d.status, 'sent');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].url, 'https://official.example.test/import');
  assert.strictEqual(sent[0].init.headers.Authorization, 'Bearer ' + token);
  assert.ok(sent[0].init.headers['Idempotency-Key']);
  assert.strictEqual(JSON.parse(sent[0].init.body).records.length, 2);
  assert.ok(!txt.includes(token), '回應不可含 token');
  // 再送同一批：已送出 → 不再轉送
  const again = await (await sync.onRequest({ request: req('/api/sync/attendance', { body: { year: 2026, week: 52, records: [REC(2), REC(1)] }, cookie: ac }), env: env2, fetchImpl: okFetch })).json();
  assert.strictEqual(again.status, 'sent'); assert.strictEqual(again.duplicate, true); assert.strictEqual(sent.length, 1);
  // 官方系統失敗
  const badFetch = async () => new Response('server error ' + token, { status: 500 });
  const f = await sync.onRequest({ request: req('/api/sync/attendance', { body: { year: 2026, week: 51, records: [REC(9)] }, cookie: ac }), env: env2, fetchImpl: badFetch });
  const ft = await f.text();
  assert.strictEqual(JSON.parse(ft).status, 'failed');
  assert.ok(!ft.includes(token));
  const row = env.DB.sqlite.prepare('SELECT * FROM sync_queue WHERE week = 51').get();
  assert.strictEqual(row.status, 'failed');
  assert.ok(!String(row.official_message).includes(token), 'D1 紀錄不可含 token');
  // http（非 https）的官方網址不接受，視同未設定
  const env3 = { ...env, CHLIFE_OFFICIAL_API_URL: 'http://insecure.example.test', CHLIFE_OFFICIAL_API_TOKEN: token };
  const q = await (await sync.onRequest({ request: req('/api/sync/attendance', { body: { year: 2026, week: 50, records: [REC(8)] }, cookie: ac }), env: env3, fetchImpl: okFetch })).json();
  assert.strictEqual(q.status, 'queued'); assert.strictEqual(sent.length, 1);
});

test('後端 /api/settings/unit：只讀寫本人設定、白名單驗證、CSRF', async () => {
  const { unit, env, admin, member, cookieOf } = await backend();
  const call = (r) => unit.onRequest({ request: r, env });
  assert.strictEqual((await call(req('/api/settings/unit', { method: 'GET' }))).status, 401);
  const ac = await cookieOf(admin);
  const mc = await cookieOf(member);
  assert.strictEqual((await call(req('/api/settings/unit', { method: 'PUT', cookie: ac, body: { hall: '一會所' }, headers: { 'X-Chlife-Request': null } }))).status, 403);
  assert.strictEqual((await call(req('/api/settings/unit', { method: 'PUT', cookie: ac, body: { hall: '假會所' } }))).status, 422);
  assert.strictEqual((await call(req('/api/settings/unit', { method: 'PUT', cookie: ac, body: { hall: '一會所', xiao: '樂群' } }))).status, 422, '小區必須屬於該會所');
  const ok = await call(req('/api/settings/unit', { method: 'PUT', cookie: ac, body: { hall: '一會所', xiao: '國城', pai: '2排', extra: '<x>' } }));
  assert.strictEqual(ok.status, 200);
  assert.deepStrictEqual((await ok.json()).unit, { church: '台中市召會', hall: '一會所', xiao: '國城', pai: '2排' });
  assert.deepStrictEqual((await (await call(req('/api/settings/unit', { method: 'GET', cookie: ac }))).json()).unit, { church: '台中市召會', hall: '一會所', xiao: '國城', pai: '2排' });
  assert.strictEqual((await (await call(req('/api/settings/unit', { method: 'GET', cookie: mc }))).json()).unit, null, '別人讀不到');
});

/* ===================== 靜態檔：快取／安全標頭、單位資料一致、版本、文案 ===================== */
test('_headers：HTML no-cache、版本化資源長快取、安全標頭齊全；所有資源都帶 ?v=版本', () => {
  const h = fs.readFileSync(path.join(root, '_headers'), 'utf8');
  for (const re of [/X-Content-Type-Options: nosniff/, /Referrer-Policy: strict-origin-when-cross-origin/, /Permissions-Policy: /, /X-Frame-Options: SAMEORIGIN/, /frame-ancestors 'self'/]) assert.match(h, re);
  assert.match(h, /\n\/\n  Cache-Control: no-cache/);
  assert.match(h, /\/index\.html\n  Cache-Control: no-cache/);
  assert.match(h, /\/assets\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'assets/app.js'), 'utf8');
  const ver = app.match(/var VERSION="([\d.]+)"/)[1];
  assert.strictEqual(ver, '0.8.1');
  const refs = [...html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 5);
  for (const r of refs) assert.ok(r.endsWith('?v=' + ver), `${r} 必須帶 ?v=${ver}，否則長快取會讓使用者拿不到新版`);
  assert.doesNotMatch(html, /fonts\.googleapis\.com/, '不再載入阻塞首屏的外部字型');
  assert.doesNotMatch(html, /<script>(?!\s*<\/script>)/, 'index.html 不放內嵌程式');
});

test('前後端單位白名單一致（22 個會所與小區）', async () => {
  const back = await imp('functions/api/_lib/units.js');
  const src = fs.readFileSync(path.join(root, 'assets/units.js'), 'utf8');
  const front = [...src.matchAll(/\['([^']+)', '([^']+)', \[([^\]]*)\]\]/g)].map((m) => [m[1], m[3].split(',').map((x) => x.trim().replace(/'/g, ''))]);
  assert.strictEqual(front.length, 22);
  assert.deepStrictEqual(front, [...back.HALL_XIAOS.entries()]);
});

test('app.js 安全：使用者資料不經 innerHTML；c4fa520 站長鎖定仍在', () => {
  const app = fs.readFileSync(path.join(root, 'assets/app.js'), 'utf8');
  // innerHTML 只能用在程式內建的靜態圖示（TICK_ON、tick()、svg）
  const uses = [...app.matchAll(/\.innerHTML\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  for (const u of uses) assert.match(u, /^(on\?TICK_ON:''|v|.*TICK_ON.*)$/, `可疑的 innerHTML：${u}`);
  const auth = fs.readFileSync(path.join(root, 'functions/api/_lib/auth.js'), 'utf8');
  assert.match(auth, /export const OWNER_ADMIN_EMAIL = 'isaiah\.overcomer@gmail\.com'/);
  assert.match(auth, /export function isUserOwner/);
  const admin = fs.readFileSync(path.join(root, 'functions/api/admin/[[path]].js'), 'utf8');
  assert.match(admin, /isUserOwner/);
});

// 十字架符號以字碼組成，避免測試檔本身含有
const CROSS = new RegExp('[' + [0x271d, 0x271e, 0x271f, 0x2020].map((c) => String.fromCharCode(c)).join('') + ']');
test('全部檔案：無禁用錯字（應寫「藉著」）、無十字架符號', () => {
  const files = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      if (f === 'node_modules' || f === 'vendor') continue;
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(html|js|mjs|cjs|css|json|sql|toml|webmanifest|svg)$/.test(f) || f === '_headers') files.push(p);
    }
  })(root);
  assert.ok(files.length > 15);
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!text.includes('借' + '著'), `${f} 含「借` + `著」`);
    assert.ok(!CROSS.test(text), `${f} 含十字架符號`);
  }
});
