const { test, expect } = require('@playwright/test');
test('built-in links survive an offline reload', async ({ page, context }) => {
  await page.goto('/toolbox/');
  await expect(page.locator('#builtin .tool').first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator('#builtin .tool').first()).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#builtin .tool').first()).toBeVisible();
  await expect(page.locator('#builtin-status')).toBeEmpty();
});
