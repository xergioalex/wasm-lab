/** Photographs every scene for the home page. Needs the preview server and Chrome. */
import { chromium } from '@playwright/test';

const plan = {
  million: [16500],
  melt: [1500],
  blackhole: [6000],
  breed: [6000],
  ink: [9000],
  drivers: [26000],
  mountains: [9000],
};
const only = process.argv[2];
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome-stable',
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'],
});
for (const [name, [wait]] of Object.entries(plan)) {
  if (only && only !== name) continue;
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`http://localhost:4480/${name}/`);
  await page.waitForSelector('canvas.ready');
  await page.waitForTimeout(wait);
  await page.addStyleTag({
    content: '.deck,.hint,.view,.top,.theatre::before{display:none!important}',
  });
  await page
    .locator('.theatre')
    .screenshot({ path: `public/posters/${name}.jpg`, type: 'jpeg', quality: 80 });
  await page.close();
}
await browser.close();
