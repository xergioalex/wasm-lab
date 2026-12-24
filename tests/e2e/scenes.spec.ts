import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const slugs = ['million', 'melt', 'blackhole', 'breed', 'ink', 'drivers', 'mountains'];

const watch = (page: Page) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  return problems;
};

/** How many different colors the picture has: a black or broken scene has few. */
const colors = async (page: Page) => {
  const shot = await page.locator('canvas').screenshot();
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(160, 90);
    const pen = canvas.getContext('2d');
    pen?.drawImage(picture, 0, 0, 160, 90);
    const seen = new Set<number>();
    const pixels = pen?.getImageData(0, 0, 160, 90).data ?? [];
    for (let k = 0; k < pixels.length; k += 4)
      seen.add(
        (((pixels[k] ?? 0) >> 4) << 8) |
          (((pixels[k + 1] ?? 0) >> 4) << 4) |
          ((pixels[k + 2] ?? 0) >> 4),
      );
    return seen.size;
  }, shot.toString('base64'));
};

for (const slug of slugs) {
  test(`${slug} starts, moves and survives every control`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(`/${slug}/`);
    await expect(page.locator('canvas.ready')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.facts dd').first()).toBeVisible();
    const box = (await page.locator('canvas').boundingBox()) ?? { width: 800, height: 600 };
    await page.mouse.move(box.width * 0.4, box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.width * 0.6, box.height * 0.5, { steps: 6 });
    await page.mouse.up();
    for (const button of await page.locator('.controls button').all()) await button.click();
    for (const option of await page
      .locator('.controls [role="radio"], .controls [aria-pressed]')
      .all()) {
      await option.click();
      expect([
        await option.getAttribute('aria-checked'),
        await option.getAttribute('aria-pressed'),
      ]).toContain('true');
    }
    for (const dial of await page.getByRole('slider').all())
      for (const key of ['Home', 'End']) {
        await dial.press(key);
        await page.waitForTimeout(150);
      }
    await page.waitForTimeout(600);
    await expect(page.locator('.problem')).toHaveCount(0);
    expect(await colors(page)).toBeGreaterThan(12);
    expect(problems).toEqual([]);
  });
}

test('the home page has a living scene and a door to each of the others', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await expect(page.locator('canvas.ready')).toBeVisible({ timeout: 30_000 });
  for (const slug of slugs) await expect(page.locator(`ul a[href="/${slug}/"]`)).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('a number of the bytes can break, and the page goes on', async ({ page }) => {
  await page.goto('/breed/');
  await expect(page.locator('canvas.ready')).toBeVisible({ timeout: 30_000 });
  for (let k = 0; k < 40; k++) await page.getByRole('button', { name: 'Break one byte' }).click();
  await expect(page.locator('.problem')).toHaveCount(0);
});

test('nobody is left out: names, contrast and keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/melt/']) {
    await page.goto(path);
    await expect(page.locator('canvas.ready')).toBeVisible({ timeout: 30_000 });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
});
