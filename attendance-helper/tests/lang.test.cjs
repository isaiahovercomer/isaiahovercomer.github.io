// 點名小幫手：語言自動偵測、手動切換記憶、英文介面不破版
// 執行：node --test attendance-helper/tests/lang.test.cjs
// 需要 playwright（PLAYWRIGHT_MODULE 可指定路徑）與 Chrome（CHROME_PATH，預設 /usr/bin/google-chrome）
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

async function open(locale, languages) {
  const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
  if (languages) {
    await context.addInitScript((langs) => {
      Object.defineProperty(navigator, 'languages', { get: () => langs });
      Object.defineProperty(navigator, 'language', { get: () => langs[0] });
    }, languages);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  return { context, page, errors };
}

const htmlLang = (page) => page.evaluate(() => document.documentElement.lang);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [locale, expected] of [['zh-TW', 'zh-Hant'], ['zh-HK', 'zh-Hant'], ['zh-CN', 'zh-Hant'], ['zh', 'zh-Hant'], ['en-US', 'en'], ['ja-JP', 'en'], ['ko-KR', 'en']]) {
  test(`系統語言 ${locale} → ${expected}`, async () => {
    const { context, page, errors } = await open(locale);
    assert.strictEqual(await htmlLang(page), expected);
    const label = expected === 'en' ? 'Sign in with LINE' : '用 LINE 登入';
    await page.getByRole('button', { name: label }).waitFor({ state: 'visible', timeout: 5000 });
    assert.deepStrictEqual(errors, []);
    await context.close();
  });
}

test('依首選語言（languages[0]）判斷，不看後面的語言', async () => {
  let r = await open('en-US', ['en-US', 'zh-TW']);
  assert.strictEqual(await htmlLang(r.page), 'en');
  await r.context.close();
  r = await open('en-US', ['zh-TW', 'en-US']);
  assert.strictEqual(await htmlLang(r.page), 'zh-Hant');
  await r.context.close();
});

test('手動切換會記住，並優先於系統語言', async () => {
  const { context, page, errors } = await open('en-US');
  const toggle = page.getByRole('button', { name: /中\s*\/\s*EN/ });
  const box = await toggle.boundingBox();
  assert.ok(box.height >= 44 && box.width >= 44, '語言鈕觸控區至少 44px');
  await toggle.click();
  assert.strictEqual(await htmlLang(page), 'zh-Hant');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('att_lang')), 'zh');
  await page.reload();
  assert.strictEqual(await htmlLang(page), 'zh-Hant');
  assert.strictEqual(await page.title(), '主恢復的烏陵土明');
  await toggle.click();
  await page.reload();
  assert.strictEqual(await htmlLang(page), 'en');
  assert.strictEqual(await page.title(), 'Urim & Thummim');
  assert.deepStrictEqual(errors, []);
  await context.close();
});

// 英文介面各畫面：390px 不水平捲動、按鈕文字不溢出、不殘留中文介面字
const zhUi = /點名完成|名單上哪一位|我的資料|基本資料|等你確認|上傳到點名系統|新增到名單|合照點名|各群組人數|重設示範資料|做成分享圖|看我這一週|對準聚會|開始點名|示範身分|目前身分|登出|報表總覽|小區負責|會所管理員/;
const screens = {
  admin: ['check', 'group', 'zone', 'qr', 'review', 'add', 'photo', 'me'],
  member: ['check', 'scan', 'scan/%E4%B8%BB%E6%97%A5', 'photo', 'me', 'pair'],
};
for (const [who, routes] of Object.entries(screens)) {
  test(`英文介面（${who}）各畫面 390px 不破版、無殘留中文介面字`, async () => {
    const { context, page, errors } = await open('en-US');
    await page.getByRole('button', { name: /Show demo roles/ }).click();
    await page.getByRole('button', { name: who === 'admin' ? /church admin/ : /self check-in only/ }).click();
    for (const route of [...routes, 'login']) {
      if (route === 'login') await page.evaluate(() => localStorage.removeItem('att_session'));
      await page.evaluate((h) => { location.hash = h; }, route);
      await page.waitForTimeout(50);
      assert.ok(await noHScroll(page), `${route}: 水平捲動`);
      const overflow = await page.evaluate(() => [...document.querySelectorAll('button, .tile, nav.tab a, .pill')]
        .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()));
      assert.deepStrictEqual(overflow, [], `${route}: 文字溢出`);
      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(!zhUi.test(text), `${route}: 殘留中文介面字 ${text.match(zhUi)}`);
    }
    assert.deepStrictEqual(errors, []);
    await context.close();
  });
}
