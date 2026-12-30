// 點名小幫手：帳號系統（ChlifeAuth）與點名介面（att_session）雙向同步、登入後自動進點名、示範身分收合
// 執行：node --test attendance-helper/tests/auth-login-flow.test.cjs
// 需要 playwright（PLAYWRIGHT_MODULE 可指定路徑）與 Chrome（CHROME_PATH，預設 /usr/bin/google-chrome）
// 只用假資料：/api/* 全部在瀏覽器內 mock，不連正式後端
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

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

after(async () => {
  await browser?.close();
  server?.close();
});

const ADMIN = {
  id: 'u-test-admin', provider: 'google', email: 'admin@example.test', displayName: '測試管理員', status: 'active', isAdmin: true,
  identities: [{ provider: 'google', email: 'admin@example.test', displayName: '測試管理員' }],
};
const MEMBER = {
  id: 'u-test-member', provider: 'line', email: null, displayName: '測試成員', status: 'active', isAdmin: false,
  identities: [{ provider: 'line', email: null, displayName: '測試成員' }],
};
const MEMBER2 = { ...MEMBER, id: 'u-test-member-2', displayName: '另一位測試成員' };

/**
 * 開一個 390×844 的頁面，mock /api/auth/me 等端點。
 * opts.me: 'anon' | 'revoked' | 'offline' | user 物件；opts.delay: me 延遲毫秒；opts.storage: 載入前寫入的 localStorage
 */
async function open(opts = {}) {
  const context = await browser.newContext({ locale: opts.locale || 'zh-TW', viewport: { width: 390, height: 844 } });
  const mock = { me: opts.me || 'anon', logoutCalls: 0, release: null };
  if (opts.storage) {
    await context.addInitScript((st) => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      for (const [k, v] of Object.entries(st)) localStorage.setItem(k, JSON.stringify(v));
    }, opts.storage);
  }
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === '/api/auth/me') {
      if (opts.delay) await new Promise((r) => { mock.release = r; setTimeout(r, opts.delay); });
      if (mock.me === 'offline') return route.fulfill({ status: 404, body: 'not found' });
      if (mock.me === 'revoked') return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ authenticated: false, revoked: true, user: null }) });
      if (mock.me === 'anon') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authenticated: false, user: null }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authenticated: true, user: mock.me }) });
    }
    if (p === '/api/auth/logout') {
      mock.logoutCalls++;
      mock.me = 'anon';
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
    if (p === '/api/usage/event') return route.fulfill({ status: 204, body: '' });
    // v0.7.0：每個帳號的「我的召會單位」（假資料；未設定）
    if (p === '/api/settings/unit') {
      if (mock.me === 'anon' || mock.me === 'revoked' || mock.me === 'offline') return route.fulfill({ status: 204, body: '' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ unit: null, updatedAt: null }) });
    }
    return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"forbidden"}' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + (opts.hash || ''));
  return { context, page, errors, mock };
}

const ls = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);
const hash = (page) => page.evaluate(() => location.hash);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const waitHash = (page, h) => page.waitForFunction((x) => location.hash === x, h, { timeout: 5000 });
const loginButtons = (page) => page.getByRole('button', { name: /用 LINE 登入|用 Google 登入|Sign in with (LINE|Google)/ });

test('未登入：示範身分預設收合，點小連結才展開；390px 無水平溢位', async () => {
  const { context, page, errors } = await open({ me: 'anon' });
  await page.getByRole('button', { name: '用 LINE 登入' }).waitFor({ state: 'visible' });
  assert.ok(await page.getByRole('button', { name: '用 Google 登入' }).isVisible());
  const toggle = page.locator('[data-demo-toggle]');
  assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'false');
  assert.match(await toggle.textContent(), /想先試用？展開示範身分/);
  assert.strictEqual(await page.locator('[data-demo]').count(), 4);
  for (const b of await page.locator('[data-demo]').all()) assert.ok(!(await b.isVisible()), '示範身分預設不顯示');
  assert.ok(!(await page.getByRole('button', { name: '重設示範資料' }).isVisible()));
  const box = await toggle.boundingBox();
  assert.ok(box.height >= 44, '展開鈕觸控區至少 44px');
  await toggle.click();
  assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'true');
  for (const b of await page.locator('[data-demo]').all()) assert.ok(await b.isVisible(), '展開後顯示 4 個示範身分');
  assert.ok(await page.getByRole('button', { name: '重設示範資料' }).isVisible());
  assert.ok(await noHScroll(page));
  await toggle.click();
  assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'false');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('英文未登入：小連結為 “Show demo roles”，展開後有 4 個示範身分', async () => {
  const { context, page, errors } = await open({ me: 'anon', locale: 'en-US' });
  const toggle = page.getByRole('button', { name: /Want to try first\? Show demo roles/ });
  await toggle.waitFor({ state: 'visible' });
  await toggle.click();
  assert.ok(await page.getByRole('button', { name: /church admin/ }).isVisible());
  assert.ok(await page.getByRole('button', { name: /Hide demo roles/ }).isVisible());
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('真實登入管理員：自動同步 att_session、自動進 #check 自己點名、全區點名在第 2 頁、完全沒有示範區塊', async () => {
  const { context, page, errors, mock } = await open({ me: ADMIN });
  await waitHash(page, '#check');
  const s = await ls(page, 'att_session');
  assert.strictEqual(s.authUser, true);
  assert.strictEqual(s.userId, ADMIN.id);
  assert.strictEqual(s.level, 'church');
  assert.strictEqual(s.role, 'admin');
  assert.strictEqual(s.scopeId, 'c1');
  assert.strictEqual(s.name, ADMIN.displayName);
  assert.strictEqual(s.email, ADMIN.email);
  assert.strictEqual(s.provider, 'google');
  // 第 1 頁：自己點名（管理員也有自己的點名頁）
  await page.locator('[data-page="self"]').waitFor();
  assert.match(await page.locator('[data-self-name]').textContent(), /測試管理員/);
  assert.strictEqual(await page.locator('[data-self-list] .tile[data-type]').count(), 9);
  assert.strictEqual(await loginButtons(page).count(), 0);
  assert.strictEqual(await page.locator('[data-demo-toggle], [data-demo]').count(), 0);
  // 底部導覽：自己點名 / 全區點名 / 報表總覽 / 覆核匯出 / 我的
  const navText = (await page.locator('nav.tab a').allTextContents()).map((x) => x.trim());
  assert.deepStrictEqual(navText, ['自己點名', '全區點名', '報表總覽', '覆核匯出', '我的']);
  assert.strictEqual(await page.locator('nav.tab a.on').textContent(), '自己點名');
  // 第 2 頁：全區點名，一鍵點名
  await page.locator('nav.tab a', { hasText: '全區點名' }).click();
  await waitHash(page, '#group');
  await page.getByRole('heading', { name: '全區點名' }).waitFor();
  const tiles = page.locator('[data-roll-list] .tile');
  assert.ok((await tiles.count()) > 0, '看得到名單');
  const first = tiles.first();
  assert.strictEqual(await first.getAttribute('aria-pressed'), 'false');
  await first.click();
  assert.strictEqual(await page.locator('[data-roll-list] .tile').first().getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('[data-roll-count]').textContent(), /已點 1 \//);
  // 報表總覽有醒目的「開始全區點名」
  await page.locator('nav.tab a', { hasText: '報表總覽' }).click();
  await page.getByRole('button', { name: '開始全區點名' }).click();
  await waitHash(page, '#group');
  // 390px：無水平溢位；最後一顆按鈕捲到底時不被底部導覽擋住
  assert.ok(await noHScroll(page));
  const covered = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const btns = [...document.querySelectorAll('#app button')];
    const last = btns[btns.length - 1].getBoundingClientRect();
    const nav = document.querySelector('nav.tab').getBoundingClientRect();
    return last.bottom > nav.top;
  });
  assert.strictEqual(covered, false, '底部導覽擋住按鈕');
  // 頂部 langbar（管理後台／帳號／中EN）在 390px 內
  const barOk = await page.evaluate(() => [...document.querySelectorAll('.langbar button')].every((b) => b.getBoundingClientRect().right <= innerWidth));
  assert.ok(barOk);
  assert.strictEqual(mock.logoutCalls, 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('已登入打開 #login：自動導離（replace，不會按返回又被拉回登入頁）', async () => {
  const { context, page, errors } = await open({ me: ADMIN, hash: '#login' });
  await waitHash(page, '#check');
  assert.strictEqual(await loginButtons(page).count(), 0);
  await page.evaluate(() => { location.hash = 'login'; });
  await waitHash(page, '#check');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('已登入管理員直接開 #review：停在原頁，不被拉回點名頁', async () => {
  const { context, page, errors } = await open({ me: ADMIN, hash: '#review' });
  await page.getByText('等你確認').waitFor();
  await page.waitForTimeout(300);
  assert.strictEqual(await hash(page), '#review');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('真實登入一般成員：未配對 → #pair；配對後 → #check，重整後保留配對', async () => {
  const { context, page, errors } = await open({ me: MEMBER });
  await waitHash(page, '#pair');
  let s = await ls(page, 'att_session');
  assert.strictEqual(s.authUser, true);
  assert.strictEqual(s.level, 'member');
  assert.strictEqual(s.role, 'member');
  assert.strictEqual(s.userId, MEMBER.id);
  assert.strictEqual(await ls(page, 'att_me_member'), null, '不可自動配到別人');
  await page.getByRole('button', { name: '就是我，送出確認' }).click();
  await waitHash(page, '#check');
  s = await ls(page, 'att_session');
  assert.strictEqual(s.userId, MEMBER.id, '配對後仍保留真實身分');
  assert.strictEqual(s.authUser, true);
  const bind = await ls(page, 'att_bindmap');
  const paired = await ls(page, 'att_me_member');
  assert.strictEqual(bind['auth:' + MEMBER.id], paired);
  // 成員不能進管理頁
  await page.evaluate(() => { location.hash = 'review'; });
  await waitHash(page, '#check');
  await page.goto(base + '#login');
  await waitHash(page, '#check');
  assert.strictEqual(await ls(page, 'att_me_member'), paired);
  const navText = (await page.locator('nav.tab a').allTextContents()).map((x) => x.trim());
  assert.deepStrictEqual(navText, ['自己點名', '掃聚會QR', '我的']);
  // 成員不能進全區點名與報表總覽
  for (const h of ['group', 'zone', 'qr']) {
    await page.evaluate((x) => { location.hash = x; }, h);
    await waitHash(page, '#check');
  }
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('原本是示範身分：真實登入後覆蓋為真實身分，不沿用示範的權限與配對', async () => {
  const { context, page, errors } = await open({
    me: MEMBER, hash: '#zone',
    storage: { att_session: { id: 'a1', name: '示範管理員', level: 'church', scopeId: 'c1', role: 'admin' }, att_me_member: 'm-demo' },
  });
  // 真實成員沒有報表總覽權限：被導回落點（未配對 → #pair）
  await waitHash(page, '#pair');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('att_session') || '{}').authUser === true);
  const s = await ls(page, 'att_session');
  assert.strictEqual(s.role, 'member');
  assert.strictEqual(s.level, 'member');
  assert.strictEqual(await ls(page, 'att_me_member'), null);
  assert.strictEqual(await page.locator('nav.tab a', { hasText: '覆核' }).count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('切換成不同真實帳號：不沿用前一帳號的管理權限與配對', async () => {
  const { context, page, errors } = await open({
    me: MEMBER2, hash: '#review',
    storage: {
      att_session: { id: 'auth:' + ADMIN.id, userId: ADMIN.id, authUser: true, name: ADMIN.displayName, level: 'church', role: 'admin', scopeId: 'c1', provider: 'google' },
      att_me_member: 'm-admin-paired',
      att_bindmap: { ['auth:' + ADMIN.id]: 'm-admin-paired' },
    },
  });
  await waitHash(page, '#pair');
  const s = await ls(page, 'att_session');
  assert.strictEqual(s.userId, MEMBER2.id);
  assert.strictEqual(s.role, 'member');
  assert.strictEqual(await ls(page, 'att_me_member'), null);
  assert.strictEqual(await page.getByText('等你確認').count(), 0);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('「我的」頁登出：兩邊同步登出（清除 att_session 並呼叫 /api/auth/logout）', async () => {
  const { context, page, errors, mock } = await open({ me: ADMIN });
  await waitHash(page, '#check');
  await page.locator('nav.tab a', { hasText: '我的' }).click();
  await waitHash(page, '#me');
  const card = page.locator('[data-identity]');
  assert.match(await card.textContent(), /測試管理員/);
  assert.match(await card.textContent(), /會所管理員/);
  await page.locator('[data-signout]').click();
  await waitHash(page, '#login');
  await page.waitForFunction(() => localStorage.getItem('att_session') === null);
  assert.strictEqual(mock.logoutCalls, 1);
  await page.getByRole('button', { name: '用 LINE 登入' }).waitFor({ state: 'visible' });
  assert.strictEqual(await page.locator('nav.tab').count(), 0);
  await page.reload();
  await page.getByRole('button', { name: '用 LINE 登入' }).waitFor({ state: 'visible' });
  assert.strictEqual(await hash(page), '#login');
  assert.strictEqual(await ls(page, 'att_session'), null);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('「帳號」視窗登出：點名介面同步清除 att_session 並回登入頁', async () => {
  const { context, page, errors, mock } = await open({ me: ADMIN });
  await waitHash(page, '#check');
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '登出' }).click();
  await waitHash(page, '#login');
  await page.waitForFunction(() => localStorage.getItem('att_session') === null);
  assert.strictEqual(await ls(page, 'att_me_member'), null);
  assert.strictEqual(mock.logoutCalls, 1);
  await page.getByRole('button', { name: '用 Google 登入' }).waitFor({ state: 'visible' });
  assert.deepStrictEqual(errors.filter((e) => !/403/.test(e)), []);
  await context.close();
});

test('示範身分在「我的」可切換身分與登出', async () => {
  const { context, page, errors } = await open({ me: 'anon' });
  await page.locator('[data-demo-toggle]').click();
  await page.locator('[data-demo="a3"]').click();
  await waitHash(page, '#check');
  await page.locator('[data-page="self"]').waitFor();
  await page.locator('nav.tab a', { hasText: '我的' }).click();
  await page.getByRole('button', { name: '切換示範身分' }).click();
  await waitHash(page, '#login');
  assert.strictEqual(await page.locator('[data-demo-toggle]').getAttribute('aria-expanded'), 'true');
  assert.strictEqual(await ls(page, 'att_session'), null);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('停權帳號：殘留的真實 att_session 被清除，不得取得權限', async () => {
  const { context, page, errors } = await open({
    me: 'revoked', hash: '#review',
    storage: { att_session: { id: 'auth:' + ADMIN.id, userId: ADMIN.id, authUser: true, name: 'x', level: 'church', role: 'admin', scopeId: 'c1' } },
  });
  await waitHash(page, '#login');
  assert.strictEqual(await ls(page, 'att_session'), null);
  assert.strictEqual(await page.getByText('等你確認').count(), 0);
  assert.strictEqual(await page.locator('nav.tab').count(), 0);
  assert.deepStrictEqual(errors.filter((e) => !/403/.test(e)), []);
  await context.close();
});

test('登出後殘留的真實 att_session：/api/auth/me 回覆前不顯示管理畫面，回 anon 後清除', async () => {
  const { context, page, errors } = await open({
    me: 'anon', delay: 1500, hash: '#review',
    storage: { att_session: { id: 'auth:' + ADMIN.id, userId: ADMIN.id, authUser: true, name: 'x', level: 'church', role: 'admin', scopeId: 'c1' } },
  });
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(!/等你確認/.test(text), '確認前不可顯示管理畫面');
  assert.match(text, /正在確認登入狀態/);
  assert.strictEqual(await page.locator('nav.tab').count(), 0);
  await waitHash(page, '#login');
  assert.strictEqual(await ls(page, 'att_session'), null);
  await page.getByRole('button', { name: '用 LINE 登入' }).waitFor({ state: 'visible' });
  assert.deepStrictEqual(errors, []);
  await context.close();
});

test('無帳號服務（靜態預覽 404）：殘留的真實 att_session 也不保留權限；示範身分照常可用', async () => {
  const { context, page, errors } = await open({
    me: 'offline', hash: '#zone',
    storage: { att_session: { id: 'auth:' + ADMIN.id, userId: ADMIN.id, authUser: true, name: 'x', level: 'church', role: 'admin', scopeId: 'c1' } },
  });
  await waitHash(page, '#login');
  assert.strictEqual(await ls(page, 'att_session'), null);
  await page.locator('[data-demo-toggle]').click();
  await page.locator('[data-demo="a1"]').click();
  await waitHash(page, '#check');
  assert.strictEqual((await ls(page, 'att_session')).id, 'a1');
  assert.deepStrictEqual(errors.filter((e) => !/404/.test(e)), []);
  await context.close();
});

test('英文介面：管理員點名頁全英文、中英文 key 完整', async () => {
  const { context, page, errors } = await open({ me: ADMIN, locale: 'en-US' });
  await waitHash(page, '#check');
  await page.locator('[data-page="self"]').waitFor();
  await page.evaluate(() => { location.hash = 'group'; });
  await page.getByRole('heading', { name: 'Group roll call' }).waitFor();
  assert.match(await page.locator('[data-roll-count]').textContent(), /^Checked \d+ \/ \d+ people$/);
  const keys = await page.evaluate(() => ({ zh: Object.keys(I18N.zh).sort(), en: Object.keys(I18N.en).sort() }));
  assert.deepStrictEqual(keys.en, keys.zh, '中英文 key 不一致');
  const navText = (await page.locator('nav.tab a').allTextContents()).map((x) => x.trim());
  assert.deepStrictEqual(navText, ['Check in', 'Group roll', 'Report overview', 'Review', 'Me']);
  // 單位名稱（台中市召會的會所／小區）是專有名詞，保留中文；其他介面字不可殘留中文
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(!/開始點名|全區點名|自己點名|報表總覽|我的|聚會|小區|全部|已點/.test(text.replace(/測試管理員/g, '')), '英文頁殘留中文介面字');
  assert.ok(await noHScroll(page));
  const overflow = await page.evaluate(() => [...document.querySelectorAll('button, .tile, nav.tab a, .pill')]
    .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()));
  assert.deepStrictEqual(overflow, []);
  assert.deepStrictEqual(errors, []);
  await context.close();
});

// 十字架符號（U+271D、U+271E、U+271F、U+2020）以字碼組成，避免測試檔本身含有該符號
const CROSS = new RegExp('[' + [0x271d, 0x271e, 0x271f, 0x2020].map((c) => String.fromCharCode(c)).join('') + ']');
test('文案與檔案：無禁用錯字（應寫「藉著」）、無十字架符號', () => {
  const files = ['index.html', 'privacy.html', 'assets/app.js', 'assets/app.css', 'assets/units.js', 'assets/auth-admin.js', 'assets/auth-admin.css', 'tests/auth-login-flow.test.cjs', 'tests/lang.test.cjs'];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!text.includes('借' + '著'), `${f} 含「借` + `著」`);
    assert.ok(!CROSS.test(text), `${f} 含十字架符號`);
  }
});
