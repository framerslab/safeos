/**
 * Deleting in People's gallery
 *
 * The gallery deletes all its pictures in one press and an opened picture
 * deletes from its viewer; each asks once in the shared question, says how
 * many go and that it cannot be undone. The cards carry no glyph keys.
 *
 * @module e2e/gallery-delete.spec
 */

import { test, expect, type Page } from '@playwright/test';
import { seedDevice } from './helpers/alert-pictures';

test.use({ viewport: { width: 1280, height: 900 } });

const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

async function seedPeople(page: Page, count: number) {
  await page.goto('/history/', { waitUntil: 'networkidle' });
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'safeos-guardian'), undefined, { timeout: 15_000 });
  await page.evaluate(({ count, picture }) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('safeos-guardian');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('intrusion_frame', 'readwrite');
      for (let i = 0; i < count; i += 1) {
        tx.objectStore('intrusion_frame').put({
          id: `people-${i}`, frameData: picture, thumbnailData: picture, timestamp: Date.now() - (i + 1) * 60_000,
          personCount: 2, allowedCount: 1, detections: [], acknowledged: false, notes: '', exported: false,
        });
      }
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), { count, picture: PICTURE });
}

test('People\'s gallery deletes an opened picture and then all its pictures, asking each time', async ({ page, context }) => {
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedPeople(page, 3);
  await page.goto('/security/', { waitUntil: 'networkidle' });
  // People's gallery opens from the page's own History key.
  await page.getByRole('button', { name: 'History', exact: true }).click();

  const head = page.getByRole('button', { name: 'Delete all 3 pictures', exact: true });
  await expect(head).toBeVisible();
  // The cards carry no glyph keys; a card opens its picture.
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await page.getByRole('img', { name: /^2 people in view at / }).first().click();

  const viewer = page.getByRole('dialog', { name: '2 people in view' });
  await expect(viewer.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await viewer.getByRole('button', { name: 'Delete picture', exact: true }).click();
  const one = page.getByRole('alertdialog', { name: 'Delete this picture? This cannot be undone.' });
  await expect(one.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await one.getByRole('button', { name: 'Delete picture', exact: true }).click();
  // The next picture shows; the gallery holds two.
  await expect(viewer).toBeVisible();
  await viewer.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete all 2 pictures', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Delete all 2 pictures', exact: true }).click();
  const all = page.getByRole('alertdialog', { name: 'Delete all 2 People pictures from this device? This cannot be undone.' });
  await expect(all.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await all.getByRole('button', { name: 'Delete 2 pictures', exact: true }).click();
  await expect(page.getByText('No saved pictures')).toBeVisible();
});
