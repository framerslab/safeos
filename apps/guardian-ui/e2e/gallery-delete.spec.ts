/**
 * Deleting in People's gallery
 *
 * People's gallery deletes all its pictures in one press and an opened
 * picture deletes from its viewer; each asks once in the shared question,
 * says how many go and that it cannot be undone. The cards carry no glyph
 * keys, and the bar of ticked pictures stays one row with arrow keys on a
 * narrow screen. Lost and Found's gallery asks the same way: Delete all
 * counts the pictures a filter hides, and a selection says how many go. Its
 * tick boxes stand in 44 px targets. People's Delete all that the device
 * takes leaves no deleted picture on screen when the next read is refused,
 * and the viewer keeps each refused picture's retry line between pictures.
 *
 * @module e2e/gallery-delete.spec
 */

import { test, expect, type Page } from '@playwright/test';
import { readDatabase, seedDevice } from './helpers/alert-pictures';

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
  await expect(page.getByRole('heading', { name: 'People history' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Delete all 2 pictures', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Delete all 2 pictures', exact: true }).click();
  const all = page.getByRole('alertdialog', { name: 'Delete all 2 People pictures from this device? This cannot be undone.' });
  await expect(all.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await all.getByRole('button', { name: 'Delete 2 pictures', exact: true }).click();
  await expect(page.getByText('No saved pictures')).toBeVisible();
});

test('People\'s bar of ticked pictures stays one row at 320 px, with arrow keys to its end', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedPeople(page, 3);
  await page.goto('/security/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Select the picture from / }).first().check();
  await expect(page.getByText('1 selected', { exact: true })).toBeVisible();

  // The gallery's head keeps Delete all and the downloads whole at 320 px. Ticking a picture
  // scrolls the page to it, so each key is brought back into view before it is read.
  for (const name of ['Delete all 3 pictures', 'JSON', 'CSV']) {
    const key = page.locator('[data-people-head]').getByRole('button', { name, exact: true });
    await key.scrollIntoViewIfNeeded();
    await expect(key).toBeInViewport({ ratio: 1 });
    // Brought into view up or down only: the page never scrolls sideways to show it.
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }
  const bar = page.locator('[data-people-select-bar]');
  const keys = ['Select all 3', 'Cancel', 'Delete 1 picture'].map((name) => bar.getByRole('button', { name, exact: true }));
  const tops = await Promise.all(keys.map(async (key) => (await key.boundingBox())?.y));
  expect(new Set(tops.map((y) => Math.round(y ?? -1))).size, `the keys stand at ${tops.join(', ')}`).toBe(1);
  // The keys do not fit in 320 px, so the row scrolls inside itself, with a previous and a next key.
  const next = bar.getByRole('button', { name: 'Next keys', exact: true });
  const previous = bar.getByRole('button', { name: 'Previous keys', exact: true });
  await expect(next).toBeEnabled();
  await expect(previous).toBeDisabled();
  for (let press = 0; press < 6 && await next.isEnabled(); press += 1) await next.click();
  await expect(next).toBeDisabled();
  // At the row's end its last key stands in view, its far edge inside the row.
  await expect(keys[2]).toBeInViewport({ ratio: 0.9 });
  const end = await keys[2].evaluate((el) => {
    const row = el.parentElement!.getBoundingClientRect();
    return { key: el.getBoundingClientRect().right, row: row.right };
  });
  expect(end.key, `Delete 1 picture ends at ${end.key}, its row at ${end.row}`).toBeLessThanOrEqual(end.row);
  // The arrow at its end is drawn at full colour with a dashed edge.
  const drawn = (key: typeof next) => key.evaluate((el) => {
    const style = getComputedStyle(el);
    return { edge: style.borderTopStyle, colour: style.color, opacity: style.opacity };
  });
  const atEnd = await drawn(next);
  const going = await drawn(previous);
  expect(atEnd.edge).toBe('dashed');
  expect(going.edge).toBe('solid');
  expect(atEnd.colour).toBe(going.colour);
  expect(atEnd.opacity).toBe('1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

/** Saved Lost and Found pictures of one pet, `seen` of them acknowledged, newest first. */
async function seedSaved(page: Page, count: number, seen: number) {
  await page.goto('/history/', { waitUntil: 'networkidle' });
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'safeos-guardian'), undefined, { timeout: 15_000 });
  await page.evaluate(({ count, seen, picture }) => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('safeos-guardian');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(['subject_profile', 'match_frame'], 'readwrite');
      tx.objectStore('subject_profile').put({
        id: 'pet-stripes', name: 'Stripes', type: 'pet', description: '', fingerprint: {}, referenceImages: [picture],
        createdAt: new Date(0).toISOString(), lastActiveAt: null, matchCount: 0,
      });
      for (let i = 0; i < count; i += 1) {
        tx.objectStore('match_frame').put({
          id: `saved-${i}`, subjectId: 'pet-stripes', frameData: picture, thumbnailData: picture, confidence: 80,
          timestamp: Date.now() - (i + 1) * 60_000,
          details: { colorMatch: 80, dominantMatch: 80, edgeMatch: 80, sizeMatch: 80 },
          region: null, acknowledged: i >= count - seen, notes: '', exported: false,
        });
      }
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), { count, seen, picture: PICTURE });
}

test('Lost and Found\'s gallery asks before Delete all, counting what a filter hides, and before a selection\'s delete', async ({ page, context }) => {
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedSaved(page, 3, 1);
  await page.goto('/lost-found/gallery/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Saved pictures', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const boxes = page.getByRole('checkbox', { name: /^Select the picture from / });
  await expect(boxes).toHaveCount(2);

  // Delete all counts every saved picture, the one the filter hides among them.
  const all = page.getByRole('button', { name: 'Delete all 3 pictures', exact: true });
  await all.click();
  const allQuestion = page.getByRole('alertdialog', {
    name: 'Delete all 3 saved pictures from this device, including those this filter hides? Sightings keep their words in History. This cannot be undone.',
  });
  await expect(allQuestion.getByRole('button', { name: 'Keep them' })).toBeFocused();
  await allQuestion.getByRole('button', { name: 'Keep them' }).click();
  await expect(allQuestion).toHaveCount(0);
  expect((await readDatabase(page)).matchFrames).toHaveLength(3);

  // A selection says how many go before it deletes them.
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await expect(page.getByText('2 selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete 2 pictures', exact: true }).click();
  const some = page.getByRole('alertdialog', { name: 'Delete 2 pictures? This cannot be undone.' });
  await expect(some.getByRole('button', { name: 'Keep them' })).toBeFocused();
  expect((await readDatabase(page)).matchFrames).toHaveLength(3);
  await some.getByRole('button', { name: 'Delete 2 pictures', exact: true }).click();
  await expect(page.getByText('None of the saved pictures fit this filter')).toBeVisible();
  const left = (await readDatabase(page)).matchFrames;
  expect(left.map((frame) => frame.id)).toEqual(['saved-2']);
});

test('Lost and Found\'s tick boxes stand in 44 px targets, and Select all reads as body, 18 px', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedSaved(page, 2, 0);
  await page.goto('/lost-found/gallery/', { waitUntil: 'networkidle' });
  const boxes = page.getByRole('checkbox', { name: /^Select the picture from / });
  await expect(boxes).toHaveCount(2);
  const selectAll = page.getByRole('checkbox', { name: /^Select all/ });
  for (const box of [selectAll, boxes.first(), boxes.last()]) {
    const target = await box.locator('xpath=ancestor::label[1]').boundingBox();
    expect(target && target.width >= 44 && target.height >= 44, `the box's target is ${target?.width} by ${target?.height} px`).toBe(true);
    const size = await box.boundingBox();
    expect(size && Math.round(size.width) === 24 && Math.round(size.height) === 24, `the box is ${size?.width} by ${size?.height} px`).toBe(true);
  }
  const words = await page.getByText('Select all (2)', { exact: true }).evaluate((el) => getComputedStyle(el).fontSize);
  // An option's words beside its tick box are body (styles/type.css).
  expect(words).toBe('18px');
});

/** A tick box's drawn colours: its edge, its ground, and the tick's line when ticked. */
const tickDrawn = (box: ReturnType<Page['locator']>) => box.evaluate((el) => {
  const style = getComputedStyle(el);
  return {
    appearance: style.appearance,
    edge: style.borderTopColor,
    ground: style.backgroundColor,
    tick: (el as HTMLInputElement).checked ? getComputedStyle(el, '::after').borderLeftColor : '',
  };
});

const TICK = {
  dark: { edge: 'rgb(156, 163, 175)', ground: 'rgb(31, 41, 55)', fill: 'rgb(74, 222, 128)', tick: 'rgb(11, 19, 27)' },
  light: { edge: 'rgb(75, 85, 99)', ground: 'rgb(255, 255, 255)', fill: 'rgb(20, 83, 45)', tick: 'rgb(255, 255, 255)' },
} as const;

for (const look of ['dark', 'light'] as const) {
  test.describe(`The galleries' tick boxes in the ${look} look`, () => {
    test.use({ colorScheme: look });

    test(`People's and Lost and Found's tick boxes draw in the look's colours, ${look}`, async ({ page, context }) => {
      const colours = TICK[look];
      const unticked = { appearance: 'none', edge: colours.edge, ground: colours.ground, tick: '' };
      const ticked = { appearance: 'none', edge: colours.fill, ground: colours.fill, tick: colours.tick };
      await seedDevice(context, { pictures: { noticeAnswered: true } });
      await seedPeople(page, 2);
      await page.goto('/security/', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'History', exact: true }).click();
      const people = page.getByRole('checkbox', { name: /^Select the picture from / });
      await expect(people).toHaveCount(2);
      await people.first().check();
      expect(await tickDrawn(people.first()), 'a ticked picture in People').toEqual(ticked);
      expect(await tickDrawn(people.last()), 'an unticked picture in People').toEqual(unticked);

      await seedSaved(page, 2, 0);
      await page.goto('/lost-found/gallery/', { waitUntil: 'networkidle' });
      const found = page.getByRole('checkbox', { name: /^Select the picture from / });
      await expect(found).toHaveCount(2);
      await found.first().check();
      expect(await tickDrawn(found.first()), 'a ticked picture in Lost and Found').toEqual(ticked);
      expect(await tickDrawn(found.last()), 'an unticked picture in Lost and Found').toEqual(unticked);
      expect(await tickDrawn(page.getByRole('checkbox', { name: /^Select all/ })), 'Select all, unticked').toEqual(unticked);
    });
  });
}

for (const close of ['button', 'Escape'] as const) {
  test(`People’s viewer returns focus to its opener after closing by ${close}`, async ({ page, context }) => {
    await seedDevice(context, { pictures: { noticeAnswered: true } });
    await seedPeople(page, 2);
    await page.goto('/security/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'History', exact: true }).click();

    const opener = page.getByRole('button', { name: /^Open the picture from / }).first();
    await opener.press('Enter');
    const closeButton = page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true });
    await expect(closeButton).toBeFocused();
    if (close === 'button') await closeButton.click();
    else await closeButton.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
}

/** From now on the browser refuses every read of People's pictures, as a device that cannot read its storage does. */
const refusePeopleReads = (page: Page) => page.evaluate(() => {
  const getAll = IDBObjectStore.prototype.getAll;
  IDBObjectStore.prototype.getAll = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['getAll']>) {
    if (this.name === 'intrusion_frame') throw new DOMException('The saved pictures cannot be read.', 'UnknownError');
    return getAll.apply(this, args);
  };
});

/** The browser refuses to delete the People pictures whose ids `ids` names, as a device that cannot write does. */
const refusePeopleDeletes = (page: Page, ids: string[]) => page.evaluate((refused) => {
  const holder = window as unknown as { __refusedPictures?: Set<string> };
  if (!holder.__refusedPictures) {
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (this: IDBObjectStore, query: IDBValidKey | IDBKeyRange) {
      if (this.name === 'intrusion_frame' && holder.__refusedPictures?.has(String(query))) {
        throw new DOMException('The picture cannot be deleted.', 'UnknownError');
      }
      return remove.call(this, query);
    };
  }
  holder.__refusedPictures = new Set(refused);
}, ids);

test('People\'s Delete all that the device takes leaves no deleted picture on screen when the gallery\'s next read is refused', async ({ page, context }) => {
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedPeople(page, 3);
  await page.goto('/security/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  const thumbnails = page.getByRole('img', { name: /^2 people in view at / });
  await expect(thumbnails).toHaveCount(3);

  await page.getByRole('button', { name: 'Delete all 3 pictures', exact: true }).click();
  const all = page.getByRole('alertdialog', { name: 'Delete all 3 People pictures from this device? This cannot be undone.' });
  await refusePeopleReads(page);
  await all.getByRole('button', { name: 'Delete 3 pictures', exact: true }).click();

  await expect(page.getByText('The saved pictures could not be read on this device.')).toBeVisible();
  await expect(thumbnails).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Delete all \d+ pictures?$/ })).toHaveCount(0);
});

test('People\'s viewer keeps a refused picture\'s retry line after another picture\'s delete is refused and then taken', async ({ page, context }) => {
  await seedDevice(context, { pictures: { noticeAnswered: true } });
  await seedPeople(page, 3);
  await page.goto('/security/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('img', { name: /^2 people in view at / }).first().click();
  const viewer = page.getByRole('dialog', { name: '2 people in view' });
  const retry = viewer.getByText('The picture could not be deleted. Press Delete picture to try again.');
  const question = page.getByRole('alertdialog', { name: 'Delete this picture? This cannot be undone.' });
  const deletePicture = async () => {
    await viewer.getByRole('button', { name: 'Delete picture', exact: true }).click();
    await question.getByRole('button', { name: 'Delete picture', exact: true }).click();
    await expect(question).toHaveCount(0);
  };

  // Picture 1 (the newest) and picture 2 are refused. Next and Previous are pressed from the keyboard.
  await refusePeopleDeletes(page, ['people-0', 'people-1']);
  await expect(viewer.getByRole('button', { name: 'Previous picture' })).toHaveCount(0);
  await deletePicture();
  await expect(retry).toBeVisible();

  await viewer.getByRole('button', { name: 'Next picture' }).press('Enter');
  await expect(retry).toHaveCount(0);
  await deletePicture();
  await expect(retry).toBeVisible();

  // Picture 2's next delete is taken: the viewer shows the picture after it.
  await refusePeopleDeletes(page, ['people-0']);
  await deletePicture();
  await expect(viewer.getByRole('button', { name: 'Next picture' })).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: 'Previous picture' })).toBeVisible();
  await expect(retry).toHaveCount(0);

  // Back at picture 1, its retry line still shows.
  await viewer.getByRole('button', { name: 'Previous picture' }).press('Enter');
  await expect(viewer.getByRole('button', { name: 'Previous picture' })).toHaveCount(0);
  await expect(retry).toBeVisible();
});
