import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { enrol, seededContext } from './lost-found-walk.mjs';

const [baseUrl, outDir] = process.argv.slice(2);
if (!baseUrl || !outDir) throw new Error('Usage: lost-found-kind-pictures.mjs <base-url> <out-dir>');

const PHOTO = fileURLToPath(new URL('../public/home/lost-found/photo-1.jpg', import.meta.url));
const NAME = 'Toffee';
const files = [];
await mkdir(outDir, { recursive: true });

async function capture(name, width, look, locator) {
  const file = `after-${name}-${width}-${look}.png`;
  await locator.screenshot({ path: path.join(outDir, file), animations: 'disabled' });
  files.push(file);
}

const browser = await chromium.launch();
try {
  for (const look of ['light', 'dark']) {
    for (const width of [390, 1280]) {
      const context = await seededContext(browser, {
        viewport: { width, height: 900 }, colorScheme: look, deviceScaleFactor: 1,
      });
      try {
        const page = await context.newPage();
        await page.goto(new URL('/lost-found/', baseUrl).href, { waitUntil: 'networkidle' });
        await page.getByText('Add New Subject to Watch').click();
        const group = page.getByRole('group', { name: 'What kind of animal?' });
        await group.getByText('Cat', { exact: true }).click();
        await capture('kind-step', width, look, group);

        await enrol(page, baseUrl, { name: NAME, photos: [PHOTO] });
        await page.getByRole('button', { name: 'Start Monitoring' }).first().click();
        await page.waitForURL(/\/monitor\/(\?.*)?$/);
        const toggle = page.getByRole('switch', { name: 'Compare only cats' });
        if (await toggle.getAttribute('aria-checked') !== 'false') throw new Error('Expected the comparison switch to start off.');
        await page.evaluate(() => document.activeElement?.blur());
        for (let i = 0; i < 60 && !(await toggle.evaluate((el) => el === document.activeElement)); i += 1) {
          await page.keyboard.press('Tab');
        }
        if (!(await toggle.evaluate((el) => el === document.activeElement))) throw new Error('The comparison switch could not be reached by Tab.');
        await page.keyboard.press('Space');
        await page.getByRole('button', { name: 'Download detection model' }).waitFor();
        await page.keyboard.press('Space');
        await page.locator('.watch-comparison[data-lost-found-model="off"]').waitFor();
        await capture('switch', width, look, page.locator('.watch-pet', { has: toggle }));
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
await writeFile(path.join(outDir, 'files.json'), `${JSON.stringify(files, null, 2)}\n`);
