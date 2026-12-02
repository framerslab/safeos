/**
 * People with Keep alert pictures off
 *
 * On a device whose Keep alert pictures is off, People watches a camera with
 * two people in it and one allowed, until its alert. The alert is saved and
 * listed in History with its time and count and without a picture: the saved
 * People alert holds no frame and no thumbnail, and nothing the browser
 * keeps for the site holds a picture. The page's live picture and its boxes
 * stand as they do with the switch on.
 *
 * The person model is the fixture graph of e2e/helpers/people-model.ts; the
 * camera is a canvas stream. History is captured at 390 and 1280 px for the
 * pull request's pictures.
 *
 * @module e2e/people-keep-pictures-off.spec
 */

import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { setUpDevice } from './helpers/seeded-device';
import { supplyTwoPeople } from './helpers/people-model';

test.skip(
  ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
  'the People walk runs in desktop Chromium',
);

/** A device set up for People, its model agreed, one person allowed, Keep alert pictures off and a canvas camera. */
async function openPeople(context: BrowserContext, page: Page): Promise<void> {
  await setUpDevice(context, { use: 'security' });
  await supplyTwoPeople(context);
  await context.addInitScript(() => {
    localStorage.setItem('safeos-detection-model-consent', '1');
    if (!localStorage.getItem('safeos-walk-keep-off')) {
      localStorage.setItem('safeos-walk-keep-off', 'true');
      localStorage.setItem('safeos-security', JSON.stringify({ version: 0, state: { settings: { allowedPersons: 1 } } }));
      localStorage.setItem('safeos-alert-pictures', JSON.stringify({ state: {
        keep: false, deleteAfterDays: 3, noticeAnswered: true, inNotifications: false,
      }, version: 0 }));
    }
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const draw = canvas.getContext('2d')!;
        let next = false;
        const frame = () => {
          next = !next;
          draw.fillStyle = next ? '#142431' : '#526578';
          draw.fillRect(0, 0, 320, 240);
        };
        frame();
        setInterval(frame, 170);
        return canvas.captureStream(12);
      },
    });
  });
  await page.goto('/security/');
}

/** The saved People alerts, each with whether it holds a frame or a thumbnail. */
async function savedPeopleAlerts(page: Page): Promise<Array<{ timestamp: number; personCount: number; frame: boolean; thumbnail: boolean }>> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('safeos-guardian');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains('intrusion_frame')) { db.close(); resolve([]); return; }
      const read = db.transaction('intrusion_frame').objectStore('intrusion_frame').getAll();
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        db.close();
        resolve((read.result as Array<{ timestamp: number; personCount: number; frameData?: string; thumbnailData?: string }>).map((row) => ({
          timestamp: row.timestamp, personCount: row.personCount, frame: Boolean(row.frameData), thumbnail: Boolean(row.thumbnailData),
        })));
      };
    };
  }));
}

/** Every value the site keeps in local storage, as one string. */
const storedWords = (page: Page) => page.evaluate(() => Object.keys(localStorage).map((key) => localStorage.getItem(key) ?? '').join('\n'));

for (const width of [1280, 390] as const) {
  test.describe(`People with Keep alert pictures off, ${width} px`, () => {
    test.use({ viewport: { width, height: width < 768 ? 844 : 900 }, colorScheme: 'dark' });

    test(`saves People's alert without a picture and History lists it with none, ${width} px`, async ({ page, context }, testInfo) => {
      test.setTimeout(120_000);
      await openPeople(context, page);

      // The live picture shows its boxes as it does with the switch on.
      const start = page.getByRole('button', { name: 'Start watching', exact: true }).first();
      await expect(start).toBeEnabled({ timeout: 30_000 });
      await expect(page.locator('[data-people-box]')).toHaveCount(2, { timeout: 30_000 });
      await start.click();
      await page.getByRole('button', { name: 'Start now', exact: true }).first().click();

      // The watch's alert: two people in view, more than the watch allows.
      await expect(page.getByRole('button', { name: 'Stop alert' }).first()).toBeVisible({ timeout: 60_000 });
      await expect.poll(async () => (await savedPeopleAlerts(page)).length, { timeout: 15_000, message: "People's alert is saved" })
        .toBeGreaterThan(0);
      const saved = await savedPeopleAlerts(page);
      expect(saved.every((alert) => alert.personCount === 2 && alert.timestamp > 0)).toBe(true);
      expect(saved.filter((alert) => alert.frame || alert.thumbnail)).toEqual([]);
      expect(await storedWords(page)).not.toContain('data:image');

      await page.getByRole('button', { name: 'Stop alert' }).first().click();

      // History lists the alert, its time and its count, and no picture beside it.
      await page.goto('/history/?show=people');
      const row = page.locator('[data-history-row]').filter({ hasText: 'People' }).first();
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expect(row).toContainText('2 people in view');
      await expect(row.locator('.history-row__time')).toBeVisible();
      await expect(row.locator('img')).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`history-people-keep-off-${width}.png`), fullPage: false });
    });
  });
}
