const { test, expect } = require('@playwright/test');

for (const path of ['/', '/line/', '/toolbox/', '/signup/']) {
  for (const [locale, lang] of [['zh-TW', 'zh-Hant'], ['en-US', 'en'], ['ja-JP', 'en']]) {
    test(`${path} detects ${locale} and remembers the choice`, async ({ browser }) => {
      const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      const sample = {
        '/': ['網頁總覽', 'Websites'],
        '/line/': ['複製網址', 'Copy link'],
        '/toolbox/': ['新增連結', 'Suggest a link'],
        '/signup/': ['進入報名系統', 'Open registration'],
      }[path];
      await expect(page.getByText(sample[lang === 'en' ? 1 : 0], { exact: true }).first()).toBeVisible();

      const toggle = page.getByRole('button', { name: /中\s*\/\s*EN/ });
      await expect(toggle).toBeVisible();
      const box = await toggle.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);

      const h1 = page.locator('h1').first();
      const h1Box = await h1.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(h1Box.y + 1);

      await toggle.click();
      const chosen = lang === 'en' ? 'zh-Hant' : 'en';
      await expect(page.locator('html')).toHaveAttribute('lang', chosen);
      await expect(page.getByText(sample[chosen === 'en' ? 1 : 0], { exact: true }).first()).toBeVisible();
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', chosen);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      expect(errors).toEqual([]);
      await context.close();
    });
  }
}

test('prefers first entry of navigator.languages (en-US before zh-TW => en)', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'zh-TW'] });
  });
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('Websites', { exact: true }).first()).toBeVisible();
  await context.close();
});

test('prefers first entry of navigator.languages (zh-HK before en-US => zh-Hant)', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'zh-HK', viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { get: () => ['zh-HK', 'en-US'] });
  });
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  await expect(page.getByText('網頁總覽', { exact: true }).first()).toBeVisible();
  await context.close();
});

test('English search finds translated website titles', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByText('Interlinear Bible', { exact: true })).toBeVisible();
  await page.locator('#q').fill('Interlinear Bible');
  await expect(page.getByText('Interlinear Bible', { exact: true })).toBeVisible();
  await context.close();
});
