const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');

const shotsDir = process.env.SHOTS_DIR || '/workspace/link-hub/shots';
const hub = require('../links.json');
const itemCount = hub.categories.reduce((n, cat) => n + cat.items.length, 0);
// Code points only — do not put these glyphs in page copy or icons.
const forbiddenNames = [
  '\u271D', '\u271D\uFE0F', '\u2020', '\u2629',
  '\u2626', '\u2628', '\u271F', '\u271E', '\u2627'
];
const forbidden = new RegExp(forbiddenNames.join('|'), 'u');

function requestStatus(rawUrl) {
  const url = new URL(rawUrl);
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        method: 'GET',
        hostname: url.hostname,
        path: url.pathname + url.search,
        port: url.port || undefined,
        protocol: url.protocol,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; link-hub-check/1.0)',
          Accept: 'text/html,application/xhtml+xml,application/json,*/*',
        },
        timeout: 20000,
      },
      (res) => {
        // drain
        res.resume();
        resolve({ status: res.statusCode, location: res.headers.location || null });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('timeout ' + rawUrl));
    });
    req.end();
  });
}

test.describe('link hub', () => {
  test('renders categories, search, and screenshots', async ({ page }, testInfo) => {
    const resp = await page.goto('/', { waitUntil: 'networkidle' });
    expect(resp && resp.ok()).toBeTruthy();
    await expect(page).toHaveTitle(/簡晨光 Isaiah 的網頁總覽/);
    await expect(page.getByRole('heading', { name: /簡晨光/ })).toBeVisible();

    const cats = page.locator('details.category');
    await expect(cats).toHaveCount(hub.categories.length);
    for (const el of await cats.all()) {
      await expect(el).toHaveAttribute('open', '');
    }

    expect(itemCount).toBeGreaterThan(0);
    for (const cat of hub.categories) {
      for (const item of cat.items) {
        expect(item.icon, item.id).toBeTruthy();
        expect(fs.existsSync(path.join(__dirname, '..', item.icon)), item.icon).toBeTruthy();
      }
    }
    await expect(page.locator('a.card')).toHaveCount(itemCount);
    await expect(page.locator('a.card img.card-icon')).toHaveCount(itemCount);
    const brokenIcons = await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll('a.card img.card-icon')];
      const bad = [];
      for (const img of imgs) {
        img.loading = 'eager';
        img.scrollIntoView({ block: 'center' });
        try {
          await img.decode();
        } catch (e) {
          bad.push(img.getAttribute('src'));
          continue;
        }
        if (!img.naturalWidth) bad.push(img.getAttribute('src'));
      }
      return bad;
    });
    expect(brokenIcons, 'card icons that failed to load').toEqual([]);

    const churchTitles = await page.locator('details.category[data-id="church"] .card-title').allTextContents();
    expect(churchTitles.map((t) => t.trim())).toEqual([
      '主恢復的民數記',
      '行動報導協作平台',
      '我的代禱卡．小區代禱牆',
      '主恢復全球開展代禱地圖',
      '全臺青年統計',
      '台中聚會統計',
      '台中全時間服事百寶箱',
    ]);
    await expect(page.getByRole('navigation', { name: '社群連結' }).getByRole('link', { name: 'Facebook' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: '社群連結' }).getByRole('link', { name: 'Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/isaiah.overcomer');

    await page.evaluate(() => window.scrollTo(0, 0));
    const firstTwo = page.locator('details.category').first().locator('a.card');
    const a = await firstTwo.nth(0).boundingBox();
    const b = await firstTwo.nth(1).boundingBox();
    expect(a && b).toBeTruthy();
    if (testInfo.project.name === 'desktop') {
      expect(b.x).toBeGreaterThan(a.x + 80);
      expect(Math.abs(b.y - a.y)).toBeLessThan(20);
    } else {
      expect(b.y).toBeGreaterThan(a.y + 40);
      expect(Math.abs(b.x - a.x)).toBeLessThan(20);
    }


    const bodyText = await page.locator('body').innerText();
    for (const ch of forbiddenNames) {
      expect(bodyText).not.toContain(ch);
    }
    const html = await page.content();
    expect(forbidden.test(html)).toBeFalsy();

    // no obvious third-party trackers
    expect(html).not.toMatch(/google-analytics|gtag\(|googletagmanager|facebook\.net|hotjar|clarity/i);

    const project = testInfo.project.name;
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: path.join(shotsDir, `v2-${project}-top.png`),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(shotsDir, `v2-${project}-full.png`),
      fullPage: true,
    });

    // search filter
    await page.locator('#q').fill('晨興');
    await expect(page.locator('a.card:visible')).toHaveCount(3);
    await expect(page.getByRole('link', { name: /中英晨興聖言/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /歷年特會訓練文獻檢索/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /一生全時間守護小幫手/ })).toBeVisible();
    await expect(page.locator('details.category:visible')).toHaveCount(2);

    await page.locator('#q').fill('沒有這個關鍵字xyz');
    await expect(page.locator('#empty')).toBeVisible();

    await page.locator('#q').fill('');
    await expect(page.locator('a.card:visible')).toHaveCount(itemCount);

    // collapse one category
    const first = cats.first();
    await first.locator('summary').click();
    await expect(first).not.toHaveAttribute('open', '');
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');
  });

  test('share preview meta tags and og-image', async ({ page }) => {
    await page.goto('/');
    const desc = await page.locator('meta[name="description"]').getAttribute('content');
    const img = 'https://isaiah-hub.pages.dev/img/og-image.png';
    const meta = {
      'og:type': 'website', 'og:locale': 'zh_TW',
      'og:title': '簡晨光 Isaiah 的網頁總覽', 'og:description': desc,
      'og:url': 'https://isaiah-hub.pages.dev/', 'og:image': img,
      'og:image:type': 'image/png', 'og:image:width': '1200', 'og:image:height': '630',
    };
    for (const [prop, value] of Object.entries(meta)) {
      await expect(page.locator(`meta[property="${prop}"]`), prop).toHaveAttribute('content', value);
    }
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /簡晨光/);
    for (const [name, value] of Object.entries({
      'twitter:card': 'summary_large_image', 'twitter:title': meta['og:title'],
      'twitter:description': desc, 'twitter:image': img,
    })) {
      await expect(page.locator(`meta[name="${name}"]`), name).toHaveAttribute('content', value);
    }

    // 1200x630 PNG under 300KB (PNG IHDR: width/height at bytes 16-23)
    const png = fs.readFileSync(path.join(__dirname, '..', 'img', 'og-image.png'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300 * 1024);
    expect((await page.request.get('/img/og-image.png')).ok()).toBeTruthy();
  });

  test('every listed link returns OK', async ({ page }, testInfo) => {
    // Run the heavy outbound check once (desktop project only)
    test.skip(testInfo.project.name !== 'desktop', 'link check once');
    await page.goto('/', { waitUntil: 'networkidle' });
    const hrefs = await page.$$eval('a[href]', (as) =>
      as.map((a) => a.href).filter((h) => h && !h.startsWith('javascript:'))
    );
    const unique = [...new Set(hrefs)];
    expect(unique.length).toBeGreaterThan(10);

    const results = [];
    for (const href of unique) {
      if (href.startsWith('mailto:')) {
        results.push({ href, status: 'mailto', ok: true });
        continue;
      }
      // Follow a few redirects manually up to 5 hops
      let current = href;
      let status = 0;
      let ok = false;
      let note = '';
      for (let i = 0; i < 5; i++) {
        try {
          const r = await requestStatus(current);
          status = r.status;
          if (status >= 200 && status < 300) {
            ok = true;
            break;
          }
          if ([301, 302, 303, 307, 308].includes(status) && r.location) {
            current = new URL(r.location, current).toString();
            continue;
          }
          // Blogger and some hosts answer 429 when a scripted GET arrives too quickly.
          if ((status === 429 || status === 503) && i < 4) {
            await new Promise((resolve) => setTimeout(resolve, 800 * (i + 1)));
            continue;
          }
          // Some social sites send 400/403 to scripted GET but the URL is valid.
          // Retry with a browser context navigation for those hosts.
          note = 'non-2xx ' + status;
          break;
        } catch (e) {
          note = String(e.message || e);
          break;
        }
      }
      if (!ok) {
        const host = new URL(href).hostname;
        const social = /(^|\.)(instagram|facebook|youtube|soundcloud|blogspot)\.com$/.test(host);
        if (social) {
          const br = await page.context().request.get(href, { maxRedirects: 5, timeout: 25000, failOnStatusCode: false });
          status = br.status();
          // Facebook often returns a login wall (3xx/400); the URL format is still valid.
          if (host.endsWith('facebook.com')) {
            ok = status >= 200 && status < 500;
            note = `facebook login-wall-ok ${status}`;
          } else {
            ok = status >= 200 && status < 400;
            note = ok ? `browser-request ${status}` : `browser-request failed ${status}`;
          }
        }
      }
      results.push({ href, status, ok, note });
    }

    const out = path.join(shotsDir, 'link-check.json');
    fs.mkdirSync(shotsDir, { recursive: true });
    fs.writeFileSync(out, JSON.stringify(results, null, 2));
    const bad = results.filter((r) => !r.ok);
    expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  });
});
