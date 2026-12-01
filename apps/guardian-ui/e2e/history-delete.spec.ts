/**
 * Deleting in History
 *
 * History deletes what it lists, end to end, on this device: one alert from
 * its own row, several from the select state, everything older than a day or
 * a week (or everything) from Clear history, and every alert picture from the
 * line that counts them. Each delete asks once, says what goes, how many, and
 * that it cannot be undone; the alerts and their pictures leave every store
 * the app keeps them in, and a reload shows them gone. A Wildlife delete the
 * browser refuses keeps its row and leaves another tab's newer saved list
 * alone. On a server the person saved, another saved address drops the old
 * server's rows and its open question, and a Server analysis read that ends
 * after a Server alerts delete is kept.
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
async function seedMotion(page: Page, ages: number[], options: { pictures?: boolean; acknowledged?: boolean } = {}) {
  const now = Date.now();
  await seedPictureRows(page, ages.map((age, i) => {
    const at = now - age;
    const id = `motion-${at}-seed${i}x`;
    const pictureId = `picture-${at}-seed${i}x`;
    const withPicture = options.pictures !== false;
    return {
      alert: savedAlert(id, at, { kind: 'motion', ...(withPicture ? { pictureId } : {}), ...(options.acknowledged ? { acknowledged: true } : {}) }),
      ...(withPicture ? { picture: keptPicture(pictureId, at) } : {}),
    };
  }));
}

/** People frames written into the frames store, `ages` before now, each with `thumbnail` as its picture. */
async function seedPeople(page: Page, ages: number[], thumbnail = '') {
  await page.evaluate(({ list, thumbnailData }: { list: number[]; thumbnailData: string }) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('safeos-guardian');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('intrusion_frame', 'readwrite');
      list.forEach((age, i) => tx.objectStore('intrusion_frame').put({
        id: `people-${i}`, frameData: '', thumbnailData, timestamp: Date.now() - age,
        personCount: 2, allowedCount: 1, detections: [], acknowledged: false, notes: '', exported: false,
      }));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), { list: ages, thumbnailData: thumbnail });
}

/** A 4 by 3 picture for a seeded People frame. */
const FRAME_THUMBNAIL = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='4' height='3'><rect width='4' height='3' fill='#4b5563'/></svg>")}`;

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

/** The watch alerts' ids in alert_cache and the kept pictures' ids in alert_picture, sorted. */
async function storedIds(page: Page) {
  const reading = await readDatabase(page);
  return {
    alerts: reading.alerts.filter((a) => a.monitoring).map((a) => String(a.id)).sort(),
    pictures: keptPictures(reading).map((p) => String(p.id)).sort(),
  };
}

/** The picture sets that hold pictures; a deleted set leaves a row that says it went, and holds none. */
const keptPictures = (reading: { pictures: Array<Record<string, any>> }) => reading.pictures.filter((p) => p.state === 'kept');
/** A watch alert's picture id, by the seed's naming. */
const pictureOf = (alertId: string) => alertId.replace(/^motion-/, 'picture-');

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
  // The first row is the newest alert: the one the delete takes. The other two stay.
  const before = await storedIds(page);
  const target = before.alerts[before.alerts.length - 1];
  const survivors = before.alerts.filter((id) => id !== target);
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
  expect(await storedIds(page)).toEqual({ alerts: survivors, pictures: survivors.map(pictureOf) });
  // Its picture's row says it went, and holds no picture.
  const gone = (await readDatabase(page)).pictures.find((p) => p.id === pictureOf(target));
  expect(gone && { state: gone.state, frame: gone.frame ?? null }).toEqual({ state: 'gone', frame: null });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toEqual({ alerts: survivors, pictures: survivors.map(pictureOf) });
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
  // The three newest rows are ticked: the two oldest alerts and their pictures stay.
  const before = await storedIds(page);
  const expected = { alerts: before.alerts.slice(0, 2), pictures: before.alerts.slice(0, 2).map(pictureOf) };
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
  expect(await storedIds(page)).toEqual(expected);
  // A reload reads the two that stay, and the three are gone from every store.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toEqual(expected);
  await expect(keptLine(page)).toHaveText('2 alerts in History. 2 alert pictures are kept on this device, deleted after 3 days.');

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all 2' }).click();
  await expect(page.getByRole('button', { name: 'Select none' })).toBeVisible();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeFocused();
  await expect(page.getByRole('checkbox', { name: /^Select: / })).toHaveCount(0);
  expect(await storedIds(page)).toEqual(expected);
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
  expect(await storedIds(page)).toEqual({ alerts: [], pictures: [] });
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
  await seedMotion(page, [HOUR], { acknowledged: true });
  await seedPeople(page, [2 * HOUR], FRAME_THUMBNAIL);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await openHistory(page);
    const row = rows(page).first();
    const keys = row.locator('.history-row__open .alert-pictures-key, .history-row__keys .alert-pictures-key');
    await expect(keys.first()).toHaveText('Open picture');
    await expect(keys.last()).toHaveText('Delete alert');
    const boxes = (await keys.evaluateAll((all) => all.map((el) => {
      const box = el.getBoundingClientRect();
      return { words: el.textContent?.trim() ?? '', left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width };
    })));
    const [open] = boxes;
    const remove = boxes[boxes.length - 1];
    if (width >= 768) {
      // A People row's picture is a Motion row's size, so the words of both rows start on one line.
      const peopleRow = rows(page).nth(1);
      const sizes = async (tile: ReturnType<Page['locator']>, words: ReturnType<Page['locator']>) => {
        await expect(tile).toBeVisible();
        const [t, w] = [await tile.boundingBox(), await words.boundingBox()];
        return { width: Math.round(t?.width ?? 0), height: Math.round(t?.height ?? 0), words: Math.round(w?.x ?? 0) };
      };
      const watch = await sizes(row.locator('.alert-picture__tile, .alert-picture__wait--tile').first(), row.locator('.alert-picture__words').first());
      const people = await sizes(peopleRow.locator('.history-row__tile'), peopleRow.locator('.history-row__words'));
      expect(people, `At ${width} px a People row's picture and words, against a Motion row's`).toEqual(watch);
      // Open picture, Acknowledge while the alert is unacknowledged, then Delete alert.
      for (const [i, box] of boxes.entries()) {
        expect(Math.abs(box.width - open.width), `${box.words} is ${box.width} px wide, Open picture ${open.width}`).toBeLessThanOrEqual(1);
        expect(Math.abs(box.left - open.left), `${box.words} starts at ${box.left}, Open picture at ${open.left}`).toBeLessThanOrEqual(1);
        if (i > 0) {
          const gap = box.top - boxes[i - 1].bottom;
          expect(Math.abs(gap - 8), `${box.words} stands ${gap} px under ${boxes[i - 1].words}`).toBeLessThanOrEqual(1);
        }
      }
    } else {
      // On a phone an acknowledged row's Open picture and Delete alert stand on one line, Delete alert at the row's end.
      const rowBox = await row.boundingBox();
      expect(Math.abs((open.top + open.bottom) / 2 - (remove.top + remove.bottom) / 2), `Open picture stands at ${open.top}, Delete alert at ${remove.top}`).toBeLessThanOrEqual(1);
      expect(open.right, 'Open picture stands before Delete alert').toBeLessThanOrEqual(remove.left);
      expect(rowBox && rowBox.x + rowBox.width - remove.right, `Delete alert ends ${rowBox && rowBox.x + rowBox.width - remove.right} px from the row's edge`).toBeLessThanOrEqual(20);
    }
  }
});

/**
 * The keys under `root` that stand alone on their line: no other control and
 * no words share the line through the key's middle. Each answer names the key.
 */
function loneKeys(root: ReturnType<Page['locator']>) {
  return root.evaluate((element: Element) => {
    const shown = (r: DOMRect) => r.width > 1 && r.height > 1;
    const parts: Array<{ el: Element; r: DOMRect }> = [];
    for (const el of Array.from(element.querySelectorAll('button, a, select, input, textarea'))) {
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (shown(r) && style.visibility !== 'hidden') parts.push({ el, r });
    }
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // A line of words fills its line height, not only its glyphs' box.
      const lineHeight = parseFloat(getComputedStyle(node.parentElement).lineHeight);
      for (const r of Array.from(range.getClientRects())) {
        if (!shown(r)) continue;
        const grow = Number.isFinite(lineHeight) ? Math.max(0, (lineHeight - r.height) / 2) : 0;
        parts.push({ el: node.parentElement, r: new DOMRect(r.x, r.y - grow, r.width, r.height + 2 * grow) });
      }
    }
    const keys = Array.from(element.querySelectorAll<HTMLElement>('button')).filter((key) => {
      const r = key.getBoundingClientRect();
      return shown(r) && getComputedStyle(key).visibility !== 'hidden';
    });
    return keys.filter((key) => {
      const k = key.getBoundingClientRect();
      const middle = k.top + k.height / 2;
      return !parts.some(({ el, r }) => !key.contains(el) && !el.contains(key)
        && r.top <= middle && r.bottom >= middle && (r.right <= k.left + 1 || r.left >= k.right - 1));
    }).map((key) => key.getAttribute('aria-label') || key.textContent?.trim() || key.className);
  });
}

for (const width of [390, 320]) {
  test(`At ${width} px no key in History stands alone on its line: each shares it with the words or the keys it belongs to`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    // Watch alerts with their pictures, one with none, and a People frame with its Details.
    await seedMotion(page, [HOUR]);
    await seedMotion(page, [2 * HOUR], { acknowledged: true });
    await seedMotion(page, [3 * HOUR], { pictures: false, acknowledged: true });
    await seedPeople(page, [4 * HOUR]);
    await openHistory(page);
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).first().getByRole('button', { name: /^Open picture: / })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete all 2 alert pictures' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download the file' })).toBeVisible();
    expect(await loneKeys(page.locator('#main-content')), 'keys alone on their line').toEqual([]);
  });
}

/** "rgb(r, g, b)" as its three numbers. */
const channels = (colour: string): number[] => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
/** The contrast between two computed colours. */
function contrast(a: string, b: string): number {
  const light = (colour: string) => {
    const [r, g, b2] = channels(colour).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A tick box's drawn colours: its edge, its ground, and the tick's line when ticked. */
const tickDrawn = (box: ReturnType<Page['locator']>) => box.evaluate((el) => {
  const style = getComputedStyle(el);
  const tick = getComputedStyle(el, '::after');
  return {
    appearance: style.appearance,
    edge: style.borderTopColor,
    ground: style.backgroundColor,
    tick: (el as HTMLInputElement).checked ? tick.borderLeftColor : '',
  };
});

const LOOK = {
  dark: { edge: 'rgb(156, 163, 175)', ground: 'rgb(31, 41, 55)', fill: 'rgb(74, 222, 128)', tick: 'rgb(11, 19, 27)', radio: 'rgb(173, 181, 189)', panel: 'rgb(16, 26, 36)' },
  light: { edge: 'rgb(75, 85, 99)', ground: 'rgb(255, 255, 255)', fill: 'rgb(20, 83, 45)', tick: 'rgb(255, 255, 255)', radio: 'rgb(73, 80, 87)', panel: 'rgb(241, 243, 244)' },
} as const;

for (const look of ['dark', 'light'] as const) {
  test.describe(`History's fields, tick boxes and choices in the ${look} look`, () => {
    test.use({ colorScheme: look });

    test(`Show's edge and the search's placeholder take History's colours, ${look}`, async ({ page }) => {
      await seedMotion(page, [HOUR]);
      await openHistory(page);
      const show = page.getByLabel('Show', { exact: true });
      const search = page.getByRole('searchbox', { name: 'Search alerts and notes' });
      const edge = await show.evaluate((el) => getComputedStyle(el).borderTopColor);
      const ground = await search.evaluate((el) => getComputedStyle(el).backgroundColor);
      const placeholder = await search.evaluate((el) => getComputedStyle(el, '::placeholder').color);
      if (look === 'light') expect(edge, 'Show\'s edge is the look\'s #495057').toBe('rgb(73, 80, 87)');
      expect(contrast(edge, await show.evaluate((el) => getComputedStyle(el).backgroundColor)), `Show's edge ${edge}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(placeholder, ground), `the placeholder ${placeholder} on ${ground}`).toBeGreaterThanOrEqual(7);
    });

    test(`The rows' tick boxes and Download a copy's boxes draw in the look's colours, ${look}`, async ({ page }) => {
      await seedMotion(page, [HOUR, 2 * HOUR]);
      await openHistory(page);
      const colours = LOOK[look];
      const unticked = page.getByRole('checkbox', { name: 'Include full-size pictures (a larger file)' });
      const ticked = page.getByRole('checkbox', { name: 'Mark what the file holds as downloaded' });
      await expect(unticked).not.toBeChecked();
      await expect(ticked).toBeChecked();
      expect(await tickDrawn(unticked), 'an unticked box in Download a copy').toEqual({ appearance: 'none', edge: colours.edge, ground: colours.ground, tick: '' });
      expect(await tickDrawn(ticked), 'a ticked box in Download a copy').toEqual({ appearance: 'none', edge: colours.fill, ground: colours.fill, tick: colours.tick });

      await page.getByRole('button', { name: 'Select', exact: true }).click();
      const boxes = page.getByRole('checkbox', { name: /^Select: Motion, / });
      await expect(boxes).toHaveCount(2);
      await boxes.first().check();
      expect(await tickDrawn(boxes.first()), 'a ticked row').toEqual({ appearance: 'none', edge: colours.fill, ground: colours.fill, tick: colours.tick });
      expect(await tickDrawn(boxes.last()), 'an unticked row').toEqual({ appearance: 'none', edge: colours.edge, ground: colours.ground, tick: '' });
    });

    test(`Clear history's choices draw their edge in the look's colour, at 7:1 or more, ${look}`, async ({ page }) => {
      await seedMotion(page, [HOUR, 2 * DAY]);
      await openHistory(page);
      await page.getByRole('button', { name: 'Clear history', exact: true }).click();
      const panel = page.getByRole('group', { name: 'Clear history' });
      const colours = LOOK[look];
      const unchosen = panel.getByRole('radio', { name: 'Older than a day (1)' });
      await expect(unchosen).not.toBeChecked();
      const drawn = await unchosen.evaluate((el) => ({ appearance: getComputedStyle(el).appearance, edge: getComputedStyle(el).borderTopColor }));
      expect(drawn, 'an unchosen choice').toEqual({ appearance: 'none', edge: colours.radio });
      const ground = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(ground).toBe(colours.panel);
      expect(contrast(drawn.edge, ground), `the edge ${drawn.edge} on ${ground}`).toBeGreaterThanOrEqual(7);
      const chosen = panel.getByRole('radio', { name: 'Everything in History (2)' });
      await expect(chosen).toBeChecked();
      expect(await chosen.evaluate((el) => getComputedStyle(el).backgroundColor), 'a chosen choice is filled').toBe(colours.fill);
    });
  });
}

/** The text size and spacing the walks check at: 200% text with WCAG's text spacing. */
const LARGER_TEXT = 'html { font-size: 200% !important; } * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';

test('Keep in the select bar\'s question gives focus back to the bar\'s delete key, by press or by Escape', async ({ page }) => {
  await seedMotion(page, [HOUR, 2 * HOUR]);
  await openHistory(page);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Select: Motion, / }).first().check();
  const key = page.locator('[data-select-bar]').getByRole('button', { name: 'Delete 1 alert' });
  await key.click();
  const question = page.getByRole('alertdialog', { name: 'Delete 1 alert and its picture? This cannot be undone.' });
  await question.getByRole('button', { name: 'Keep it' }).click();
  await expect(question).toHaveCount(0);
  await expect(key).toBeFocused();
  await key.click();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(key).toBeFocused();
});

test('At 320 px under 200% text a row\'s keys that do not fit start at the row\'s start and scroll, and focus after a delete goes to a key that takes it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await seedMotion(page, [HOUR], { pictures: false });
  await seedPeople(page, [2 * HOUR, 3 * HOUR]);
  await openHistory(page);
  await expect(rows(page)).toHaveCount(3);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  // Opening History marks its rows as seen. A People row's keys, Delete alert and Details, do not
  // fit on one line. The last row is read and scrolled here; the middle one stays at its start, its
  // Previous keys inactive.
  const people = rows(page).nth(2);
  const keys = people.locator('.history-row__keys');
  await expect(keys).toHaveAttribute('data-overflows', '');
  const first = await people.getByRole('button', { name: /^Delete alert: People, / }).boundingBox();
  const line = await keys.locator('.alert-pictures-keys__row').boundingBox();
  expect(first && line && Math.round(first.x - line.x), 'Delete alert starts this far into its row').toBeGreaterThanOrEqual(-1);
  await expect(keys.getByRole('button', { name: 'Previous keys' })).toBeDisabled();
  await keys.getByRole('button', { name: 'Next keys' }).click();
  await expect(keys.getByRole('button', { name: 'Previous keys' })).toBeEnabled();

  // The Motion row leaves; the People row takes its place, its first control the inactive Previous keys.
  await rows(page).first().getByRole('button', { name: /^Delete alert: Motion, / }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete alert', exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => {
    const here = document.activeElement as HTMLButtonElement | null;
    if (!here || here === document.body) return 'the page';
    if (here.disabled) return `${here.getAttribute('aria-label') ?? here.textContent}, inactive`;
    return here.closest('[data-history-list] > [role="listitem"]') ? 'a key in the next row' : here.textContent;
  })).toBe('a key in the next row');
});

for (const width of [1280, 1600]) {
  test(`At ${width} px the select bar's words start where the list's rows do`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedMotion(page, [HOUR]);
    await openHistory(page);
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    const words = page.locator('.history-bar__words');
    await expect(words).toBeVisible();
    const [list, bar] = [await rows(page).first().boundingBox(), await words.boundingBox()];
    expect(bar && list && Math.round(bar.x - list.x), `the bar's words start at ${bar?.x}, the rows at ${list?.x}`).toBe(0);
  });
}

// A server of the person's own gives History its three views; where they fit, they start where the heading does.
for (const width of [768, 1280]) {
  test(`At ${width} px with a server of its own, History's three views start where its heading does`, async ({ page, context }) => {
    await context.addInitScript(() => {
      localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'http://127.0.0.1:9', wsUrl: 'ws://127.0.0.1:9/ws' }));
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/history/');
    const heading = page.getByRole('heading', { name: 'History', level: 1 });
    const views = page.getByRole('tablist', { name: 'History' }).getByRole('tab');
    await expect(views).toHaveCount(3);
    await expect(views.first()).toBeVisible();
    const [words, first] = [await heading.boundingBox(), await views.first().boundingBox()];
    expect(words && first && Math.round(first.x - words.x), `the first view starts at ${first?.x}, the heading at ${words?.x}`).toBe(0);
  });
}

test('At 320 px under 200% text and spacing the end of History scrolls clear of the select bar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seedMotion(page, [HOUR, 2 * HOUR, 3 * HOUR]);
  await openHistory(page);
  await page.addStyleTag({ content: LARGER_TEXT });
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Select: Motion, / }).first().check();
  const bar = page.locator('[data-select-bar]');
  await expect(bar.getByRole('button', { name: 'Delete 1 alert' })).toBeVisible();
  // The page scrolls smoothly by its own rule; the test goes to the end at once.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(200);
  const last = await page.getByRole('button', { name: 'Download the file' }).boundingBox();
  const top = await bar.boundingBox();
  expect(last && top && Math.round(top.y - (last.y + last.height)), 'the last key stands this far above the bar').toBeGreaterThanOrEqual(0);
});

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });

  test('The page does not scroll behind a delete question, and scrolls again once it closes', async ({ page }) => {
    await seedMotion(page, Array.from({ length: 8 }, (_, i) => (i + 1) * HOUR));
    await openHistory(page);
    await expect(rows(page)).toHaveCount(8);
    // The page scrolls smoothly by its own rule; the test moves it at once.
    await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await rows(page).nth(2).getByRole('button', { name: /^Delete alert: / }).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toBeVisible();
    await page.mouse.move(640, 650);
    await page.mouse.wheel(0, 600);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY), 'the page behind the question').toBe(before);
    await question.getByRole('button', { name: 'Keep it' }).click();
    await expect(question).toHaveCount(0);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  });
});

// =============================================================================
// Wildlife's refused delete, and the server tabs of a server the person saved
// =============================================================================

const WILDLIFE_KEY = 'safeos-animal-alerts';

/** A Wildlife sighting as the Wildlife store saves it, `age` before now. */
const sighting = (id: string, age: number) => ({
  id, type: 'deer', displayName: 'Deer', sizeCategory: 'large', dangerLevel: 'low', confidence: 0.9,
  bbox: [0, 0, 10, 10], timestamp: Date.now() - age, acknowledged: true, notes: '', exported: false,
});

/** The ids of the Wildlife sightings saved in local storage, in their saved order. */
const savedSightings = (page: Page) => page.evaluate((key) =>
  (JSON.parse(localStorage.getItem(key) || 'null')?.state?.detectionHistory ?? []).map((entry: { id: string }) => entry.id), WILDLIFE_KEY);

test('A Wildlife delete the browser refuses keeps its row and leaves the list another tab saved since alone', async ({ page }) => {
  await page.goto('/history/', { waitUntil: 'networkidle' });
  await page.evaluate(({ key, entries }) => localStorage.setItem(key, JSON.stringify({
    state: { detectionHistory: entries, totalDetections: entries.length, historyClearedAt: 0 }, version: 0,
  })), { key: WILDLIFE_KEY, entries: [sighting('wildlife-seen', HOUR)] });
  await openHistory(page);
  const key = page.getByRole('button', { name: /^Delete alert: Wildlife, / });
  await expect(key).toHaveCount(1);

  // Another tab saves a newer sighting; then the browser refuses this tab's next write of the list once.
  await page.evaluate(({ key, newer }) => {
    const saved = JSON.parse(localStorage.getItem(key) as string);
    saved.state.detectionHistory = [newer, ...saved.state.detectionHistory];
    localStorage.setItem(key, JSON.stringify(saved));
    const write = Storage.prototype.setItem;
    let refused = false;
    Storage.prototype.setItem = function (this: Storage, name: string, value: string) {
      if (name === key && !refused) {
        refused = true;
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return write.call(this, name, value);
    };
  }, { key: WILDLIFE_KEY, newer: sighting('wildlife-from-other-tab', HOUR / 2) });
  expect(await savedSightings(page)).toEqual(['wildlife-from-other-tab', 'wildlife-seen']);

  await key.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete alert', exact: true }).click();
  await expect(page.getByText('This alert could not be deleted on this device. Press Delete alert to try again.')).toBeVisible();
  await expect(key).toHaveCount(1);
  expect(await savedSightings(page)).toEqual(['wildlife-from-other-tab', 'wildlife-seen']);
});

const SERVER = 'http://127.0.0.1:4174';
const NEXT_SERVER = 'http://127.0.0.1:4175';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'Content-Type, X-Session-Token',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};
const SERVER_ALERTS = [
  { id: 'server-one', message: 'The first alert on the server', at: HOUR },
  { id: 'server-two', message: 'The second alert on the server', at: 2 * HOUR },
].map(({ id, message, at }) => {
  const created = new Date(Date.now() - at).toISOString();
  return { id, stream_id: 'camera', alert_type: 'motion', severity: 'high', message, acknowledged: true, acknowledged_at: created, created_at: created };
});
const SERVER_RESULTS = [{
  id: 'result-one', stream_id: 'camera', concern_level: 'low', description: 'The first result on the server',
  created_at: new Date(Date.now() - HOUR).toISOString(),
}];

/** A promise the walk settles, with a second one that settles when the server is asked. */
function gate() {
  let open!: () => void;
  let asked!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  const reached = new Promise<void>((resolve) => { asked = resolve; });
  return { open, opened, asked, reached };
}

/**
 * The person's own server at SERVER: it gives the page a session and answers History's list, its
 * analysis and a delete, each when its gate opens. NEXT_SERVER answers every request with 401.
 */
async function ownServer(page: Page, gates: { remove?: ReturnType<typeof gate>; analysis?: ReturnType<typeof gate> } = {}) {
  const context = page.context();
  await context.addInitScript((address) => {
    if (!localStorage.getItem('safeos_backend_config')) {
      localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: address, wsUrl: '', ollamaUrl: '', configured: true }));
    }
  }, SERVER);
  await context.route(`${SERVER}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/session') {
      return route.fulfill({ headers: CORS, json: { success: true, data: {
        sessionId: 'walk-session', token: 'walk-token', isGuest: true, profile: null, expiresAt: new Date(Date.now() + DAY).toISOString(),
      } } });
    }
    if (method === 'GET' && pathname === '/api/alerts') return route.fulfill({ headers: CORS, json: { alerts: SERVER_ALERTS } });
    if (method === 'GET' && pathname === '/api/analysis') {
      gates.analysis?.asked();
      await gates.analysis?.opened;
      return route.fulfill({ headers: CORS, json: { results: SERVER_RESULTS } });
    }
    if (method === 'DELETE' && pathname.startsWith('/api/alerts/')) {
      gates.remove?.asked();
      await gates.remove?.opened;
      return route.fulfill({ headers: CORS, json: { deleted: pathname.split('/').pop() } });
    }
    return route.fulfill({ headers: CORS, json: { success: true, data: null } });
  });
  await context.route(`${NEXT_SERVER}/**`, (route) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 401, headers: CORS, json: { success: false } }));
}

async function openServerAlerts(page: Page) {
  await page.goto('/history/?view=alerts', { waitUntil: 'networkidle' });
  await expect(page.getByRole('tab', { name: 'Server alerts' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(SERVER_ALERTS[0].message)).toBeVisible();
}

const serverDeleteKey = (page: Page, message: string) =>
  page.locator('[data-history-list] > [role="listitem"]', { hasText: message }).getByRole('button', { name: /^Delete alert: Motion, / });

test('Saving another server address in another tab drops the old server\'s rows and its open delete question', async ({ page }) => {
  await ownServer(page);
  await openServerAlerts(page);
  await serverDeleteKey(page, SERVER_ALERTS[0].message).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toBeVisible();

  // Another tab saves another server's address.
  const other = await page.context().newPage();
  await other.goto('/manifest.json');
  await other.evaluate((address) => localStorage.setItem('safeos_backend_config', JSON.stringify({
    apiUrl: address, wsUrl: '', ollamaUrl: '', configured: true,
  })), NEXT_SERVER);
  await other.close();

  await expect(question).toHaveCount(0);
  await expect(page.getByText(SERVER_ALERTS[0].message)).toHaveCount(0);
  await expect(page.getByText(SERVER_ALERTS[1].message)).toHaveCount(0);
  await expect(page.getByText('Sign in to the server to see its alerts.')).toBeVisible();
});

test('A Server analysis read that finishes after a Server alerts delete answered is kept', async ({ page }) => {
  const remove = gate();
  const analysis = gate();
  await ownServer(page, { remove, analysis });
  await openServerAlerts(page);
  await serverDeleteKey(page, SERVER_ALERTS[0].message).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete alert', exact: true }).click();
  await remove.reached;

  // The person moves to Server analysis while the delete is on its way; its read waits.
  await page.getByRole('tab', { name: 'Server analysis' }).click();
  await analysis.reached;
  const deleted = page.waitForResponse((response) => response.request().method() === 'DELETE');
  remove.open();
  await deleted;
  // The page takes the delete's answer before the analysis read answers.
  await page.waitForTimeout(500);
  analysis.open();

  await expect(page.getByText(SERVER_RESULTS[0].description)).toBeVisible();
  await expect(page.getByText('Reading History…')).toHaveCount(0);
});
