/**
 * Deleting in History
 *
 * History deletes what it lists, end to end, on this device: one alert from
 * its own row, several from the select state, everything older than a day or
 * a week (or everything) from Clear history, and every alert picture from the
 * line that counts them. Each delete asks once, says what goes, how many, and
 * that it cannot be undone; the alerts and their pictures leave every store
 * the app keeps them in, and a reload shows them gone.
 *
 * @module e2e/history-delete.spec
 */

import { test, expect, type Page } from '@playwright/test';
import { keptPicture, readDatabase, savedAlert, seedDevice, seedPictureRows } from './helpers/alert-pictures';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const rows = (page: Page) => page.locator('[data-history-list] > [role="listitem"]');
const status = (page: Page) => page.locator('[data-history-status]');

/** Motion alerts, each with its kept picture, `ages` before now (newest first in History). */
async function seedMotion(page: Page, ages: number[], options: { pictures?: boolean } = {}) {
  const now = Date.now();
  await seedPictureRows(page, ages.map((age, i) => {
    const at = now - age;
    const id = `motion-${at}-seed${i}x`;
    const pictureId = `picture-${at}-seed${i}x`;
    const withPicture = options.pictures !== false;
    return {
      alert: savedAlert(id, at, { kind: 'motion', ...(withPicture ? { pictureId } : {}) }),
      ...(withPicture ? { picture: keptPicture(pictureId, at) } : {}),
    };
  }));
}

/** People frames written into the frames store, `ages` before now. */
async function seedPeople(page: Page, ages: number[]) {
  await page.evaluate((list: number[]) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('safeos-guardian');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('intrusion_frame', 'readwrite');
      list.forEach((age, i) => tx.objectStore('intrusion_frame').put({
        id: `people-${i}`, frameData: '', thumbnailData: '', timestamp: Date.now() - age,
        personCount: 2, allowedCount: 1, detections: [], acknowledged: false, notes: '', exported: false,
      }));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), ages);
}

const peopleFrames = async (page: Page) => (await peopleIds(page)).length;

/** The ids in the People frames store, sorted. */
const peopleIds = (page: Page) => page.evaluate(() => new Promise<string[]>((resolve, reject) => {
  const opening = indexedDB.open('safeos-guardian');
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result;
    db.onversionchange = () => db.close();
    const request = db.transaction('intrusion_frame').objectStore('intrusion_frame').getAllKeys();
    request.onsuccess = () => { db.close(); resolve((request.result as string[]).map(String).sort()); };
    request.onerror = () => { db.close(); reject(request.error); };
  };
}));

/** The watch alerts' ids in alert_cache and the pictures' ids in alert_picture, sorted. */
async function storedIds(page: Page) {
  const reading = await readDatabase(page);
  return {
    alerts: reading.alerts.filter((a) => a.monitoring).map((a) => String(a.id)).sort(),
    pictures: reading.pictures.map((p) => String(p.id)).sort(),
  };
}

const keptLine = (page: Page) => page.locator('.history-kept__line');

async function openHistory(page: Page) {
  await page.goto('/history/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'History', level: 1 })).toBeVisible();
}

test.beforeEach(async ({ context }) => {
  await seedDevice(context, { use: 'pet', pictures: { noticeAnswered: true } });
});

test('History reads in its own order, with no back link, a Show choice, a search, Select and Clear history', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(2);
  expect(await page.locator('#main-content a[href="/"]').count()).toBe(0);
  const show = page.getByLabel('Show', { exact: true });
  await expect(show).toBeVisible();
  expect(await show.locator('option').allTextContents()).toEqual(
    ['All alerts', 'Unacknowledged', 'Motion', 'Sound', 'Picture change', 'Lost and Found', 'People', 'Wildlife']);
  const search = page.getByRole('searchbox', { name: 'Search alerts and notes' });
  await expect(search).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear history', exact: true })).toBeVisible();
  // The count tiles are gone; the download stands under the list.
  await expect(page.getByText('Critical/High')).toHaveCount(0);
  const download = page.getByRole('heading', { name: 'Download a copy' });
  const last = await rows(page).last().boundingBox();
  const head = await download.boundingBox();
  expect(head && last && head.y > last.y, 'Download a copy stands under the list').toBe(true);

  await show.selectOption({ label: 'People' });
  await expect(page.getByText('No People alerts in History.')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('show')).toBe('people');
  await page.getByRole('button', { name: 'Show all alerts' }).click();
  await expect(rows(page)).toHaveCount(2);

  await search.fill('zebra');
  await expect(page.getByText('No alert or note contains “zebra”.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).first().click();
  await expect(rows(page)).toHaveCount(2);
  // Nothing on the page runs sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('Delete alert asks once and deletes the alert with its picture; a reload shows it gone', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR, 3 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(3);
  const key = rows(page).first().getByRole('button', { name: /^Delete alert: Motion, Low, / });
  await expect(key).toBeVisible();
  const box = await key.boundingBox();
  expect(box && box.height >= 44, `the key is ${box?.height} px tall`).toBe(true);

  await key.click();
  const question = page.getByRole('alertdialog', { name: 'Delete this alert and its picture? This cannot be undone.' });
  await expect(question).toBeVisible();
  await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(key).toBeFocused();
  await expect(rows(page)).toHaveCount(3);

  await key.click();
  await question.getByRole('button', { name: 'Delete alert', exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(status(page)).toContainText('Deleted 1 alert.');
  const reading = await readDatabase(page);
  expect(reading.alerts.filter((a) => a.monitoring)).toHaveLength(2);
  expect(reading.pictures).toHaveLength(2);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(2);
});

test('Select ticks rows, Select all counts every row, and the bar deletes the ticked alerts with their pictures', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 5 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Select all 5' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await expect(page.getByText('Tick the alerts to delete.')).toBeVisible();
  // While selecting, a row's own keys hide.
  await expect(page.getByRole('button', { name: /^Delete alert: / })).toHaveCount(0);

  const boxes = page.getByRole('checkbox', { name: /^Select: Motion, Low, / });
  await expect(boxes).toHaveCount(5);
  await rows(page).nth(0).click();
  await rows(page).nth(1).click();
  await boxes.nth(2).check();
  await expect(page.getByText('3 selected')).toBeVisible();
  const bar = page.locator('[data-select-bar]').getByRole('button', { name: 'Delete 3 alerts' });
  await bar.click();
  const question = page.getByRole('alertdialog', { name: 'Delete 3 alerts and their pictures? This cannot be undone.' });
  await expect(question.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await question.getByRole('button', { name: 'Delete 3 alerts' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(status(page)).toContainText('Deleted 3 alerts.');
  // The select state ended.
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeVisible();
  let reading = await readDatabase(page);
  expect(reading.alerts.filter((a) => a.monitoring)).toHaveLength(2);
  expect(reading.pictures).toHaveLength(2);
  const kept = await storedIds(page);
  // A reload reads the two that stay, and the three are gone from every store.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toEqual(kept);
  await expect(keptLine(page)).toHaveText('2 alerts in History. 2 alert pictures are kept on this device, deleted after 3 days.');

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all 2' }).click();
  await expect(page.getByRole('button', { name: 'Select none' })).toBeVisible();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeFocused();
  await expect(page.getByRole('checkbox', { name: /^Select: / })).toHaveCount(0);
  reading = await readDatabase(page);
  expect(reading.alerts.filter((a) => a.monitoring)).toHaveLength(2);
});

test('Clear history deletes what is older than a week, then everything, and keeps setup and settings', async ({ page }) => {
  // Two now, one two days old, one ten days old (no picture past its age), and two People frames.
  await seedMotion(page, [HOUR, 2 * HOUR, 2 * DAY]);
  await seedMotion(page, [10 * DAY], { pictures: false });
  await seedPeople(page, [3 * HOUR, 9 * DAY]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(6);

  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  const panel = page.getByRole('group', { name: 'Clear history' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Alerts go with their pictures. This cannot be undone.')).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Older than a day (3)' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Older than a week (2)' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Everything in History (6)' })).toBeChecked();
  await expect(panel.getByRole('button', { name: 'Delete all 6 alerts' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Data on this device' })).toHaveAttribute('href', /\/settings\/data\/?$/);

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear history', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await panel.getByRole('radio', { name: 'Older than a week (2)' }).check();
  await panel.getByRole('button', { name: 'Delete 2 alerts' }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(status(page)).toContainText('Deleted 2 alerts.');
  expect(await peopleFrames(page)).toBe(1);

  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await panel.getByRole('button', { name: 'Delete all 4 alerts' }).click();
  await expect(page.getByText('History is empty')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ways to watch' })).toBeVisible();
  const reading = await readDatabase(page);
  expect(reading.alerts.filter((a) => a.monitoring)).toHaveLength(0);
  expect(reading.pictures).toHaveLength(0);
  expect(await peopleFrames(page)).toBe(0);
  // Setup and settings stay.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByText('History is empty')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-onboarding') || '{}').state?.isComplete)).toBe(true);
});

test('The kept line counts the alerts and pictures, and Delete all alert pictures keeps the alerts\' words', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR, 3 * HOUR]);
  await openHistory(page);
  await expect(page.getByText('3 alerts in History. 3 alert pictures are kept on this device, deleted after 3 days.')).toBeVisible();
  const key = page.getByRole('button', { name: 'Delete all 3 alert pictures' });
  await key.click();
  const question = page.getByRole('alertdialog', { name: 'Delete all 3 alert pictures from this device? The alerts’ words stay. This cannot be undone.' });
  await expect(question.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await question.getByRole('button', { name: 'Delete 3 pictures' }).click();
  await expect(page.getByText('3 alerts in History. No alert pictures are kept.')).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first().getByText('You deleted its picture.')).toBeVisible();
  const reading = await readDatabase(page);
  expect(reading.alerts.filter((a) => a.monitoring)).toHaveLength(3);
  expect(reading.pictures.filter((p) => p.state === 'kept')).toHaveLength(0);
});

test('Clear history deletes what is older than a day, then the alerts a Show choice lists, and a reload shows them gone', async ({ page }) => {
  // Motion alerts at 1 and 2 hours and at 30 and 50 hours, each with its picture; People frames at 3, 5 and 40 hours.
  await seedMotion(page, [HOUR, 2 * HOUR, 30 * HOUR, 50 * HOUR]);
  await seedPeople(page, [3 * HOUR, 5 * HOUR, 40 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(7);
  await expect(keptLine(page)).toHaveText('7 alerts in History. 4 alert pictures are kept on this device, deleted after 3 days.');
  const before = await storedIds(page);
  expect(before.alerts).toHaveLength(4);
  const newest = before.alerts.filter((id) => !/seed[23]x$/.test(id));

  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  const panel = page.getByRole('group', { name: 'Clear history' });
  await expect(panel.getByRole('radio', { name: 'Everything in History (7)' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Older than a week (none)' })).toBeDisabled();
  await panel.getByRole('radio', { name: 'Older than a day (3)' }).check();
  await panel.getByRole('button', { name: 'Delete 3 alerts', exact: true }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(status(page)).toContainText('Deleted 3 alerts.');
  await expect(keptLine(page)).toHaveText('4 alerts in History. 2 alert pictures are kept on this device, deleted after 3 days.');
  expect(await storedIds(page)).toEqual({ alerts: newest, pictures: newest.map((id) => id.replace(/^motion-/, 'picture-')).sort() });
  expect(await peopleIds(page)).toEqual(['people-0', 'people-1']);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(4);
  await expect(keptLine(page)).toHaveText('4 alerts in History. 2 alert pictures are kept on this device, deleted after 3 days.');

  // With Show narrowed to People, Clear history offers the alerts the list shows, and starts on them.
  await page.getByLabel('Show', { exact: true }).selectOption({ label: 'People' });
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(panel.getByRole('radio', { name: 'The 2 alerts this list shows' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Everything in History (4)' })).toBeVisible();
  await panel.getByRole('button', { name: 'Delete 2 alerts', exact: true }).click();
  await expect(page.getByText('No People alerts in History.')).toBeVisible();
  await expect(status(page)).toContainText('Deleted 2 alerts.');
  await expect(keptLine(page)).toHaveText('2 alerts in History. 2 alert pictures are kept on this device, deleted after 3 days.');
  expect(await peopleIds(page)).toEqual([]);
  expect((await storedIds(page)).alerts).toEqual(newest);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByText('No People alerts in History.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all alerts' }).click();
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toEqual({ alerts: newest, pictures: newest.map((id) => id.replace(/^motion-/, 'picture-')).sort() });
  expect(await peopleIds(page)).toEqual([]);
});

test('With the reload notice up, every deleting key in History is inactive, names the notice and deletes nothing', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(2);
  // Another tab opens a later version of the database, which closes this tab's connection.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    void indexedDB.databases().then((all) => {
      const version = all.find((d) => d.name === 'safeos-guardian')?.version ?? 1;
      const opening = indexedDB.open('safeos-guardian', version + 1);
      const late = setTimeout(() => reject(new Error('the later version was held up')), 10_000);
      opening.onerror = () => { clearTimeout(late); reject(opening.error); };
      opening.onsuccess = () => { clearTimeout(late); opening.result.close(); resolve(); };
    });
  }));
  await expect(page.getByText('Reload this page before deleting.', { exact: true }).first()).toBeVisible();
  const before = await storedIds(page);

  const inactive = async (key: ReturnType<Page['getByRole']>) => {
    await expect(key).toHaveAttribute('aria-disabled', 'true');
    await expect(key).toHaveAccessibleDescription('Reload this page before deleting.');
    await key.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  };
  await inactive(rows(page).first().getByRole('button', { name: /^Delete alert: / }));
  await inactive(page.getByRole('button', { name: 'Delete all 2 alert pictures', exact: true }));
  await inactive(page.getByRole('button', { name: 'Clear history', exact: true }));
  await expect(page.getByRole('group', { name: 'Clear history' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await rows(page).first().click();
  await inactive(page.locator('[data-select-bar]').getByRole('button', { name: 'Delete 1 alert', exact: true }));

  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toEqual(before);
});

test('From 768 px the row\'s keys stand in one column, each as wide as the widest, 8 px apart; on a phone they end at the row\'s edge', async ({ page }) => {
  await seedMotion(page, [HOUR]);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await openHistory(page);
    const row = rows(page).first();
    const keys = row.locator('.history-row__open .alert-pictures-key, .history-row__keys .alert-pictures-key');
    await expect(keys).toHaveCount(3);
    const boxes = (await keys.evaluateAll((all) => all.map((el) => {
      const box = el.getBoundingClientRect();
      return { words: el.textContent?.trim() ?? '', left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width };
    })));
    expect(boxes.map((box) => box.words)).toEqual(['Open picture', 'Acknowledge', 'Delete alert']);
    const [open, acknowledge, remove] = boxes;
    if (width >= 768) {
      for (const box of [acknowledge, remove]) {
        expect(Math.abs(box.width - open.width), `${box.words} is ${box.width} px wide, Open picture ${open.width}`).toBeLessThanOrEqual(1);
        expect(Math.abs(box.left - open.left), `${box.words} starts at ${box.left}, Open picture at ${open.left}`).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(acknowledge.top - open.bottom - 8), `Acknowledge is ${acknowledge.top - open.bottom} px under Open picture`).toBeLessThanOrEqual(1);
      expect(Math.abs(remove.top - acknowledge.bottom - 8), `Delete alert is ${remove.top - acknowledge.bottom} px under Acknowledge`).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(remove.right - open.right), `Delete alert ends at ${remove.right}, Open picture at ${open.right}`).toBeLessThanOrEqual(1);
    }
  }
});
