/**
 * People's live picture before the watch starts
 *
 * After setup, the People page shows the camera's live picture as soon as it
 * opens, before the watch starts, with a box on each person once the person
 * model is ready. Its start key reads Start watching. Pressing it starts a
 * short wait (10 seconds unless People's settings say otherwise) with a Start
 * now key beside it that starts the watch at once; while watching, the key
 * reads Stop. Stopping keeps the live picture on while the page is open. No
 * word on the page reads arm, armed, arming, disarm or disarmed.
 *
 * The person model is a fixture graph served in place of the real download:
 * it answers two people for every frame, as scripts/watch-page-captures.mjs
 * builds it. The camera is a canvas stream.
 *
 * @module e2e/people-live-view.spec
 */

import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { setUpDevice } from './helpers/seeded-device';

const MODEL_DIRECTORY = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/';
const ALARM_WORDS = /\b(arm|armed|arming|disarm|disarmed)\b/i;

test.skip(
  ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
  'the People walk runs in desktop Chromium',
);

/** A graph model that answers two people, at the left and the right of the frame. */
async function supplyTwoPeople(context: BrowserContext): Promise<void> {
  const classes = [1, 1];
  const scores = classes.flatMap((id) => Array.from({ length: 90 }, (_, i) => (i + 1 === id ? 0.82 : 0)));
  const boxes = classes.flatMap((_, i) => [0.2, 0.15 + i * 0.45, 0.8, 0.35 + i * 0.45]);
  const weights = [
    { name: 'fixture_scores', shape: [1, classes.length, 90], dtype: 'float32' },
    { name: 'fixture_boxes', shape: [1, classes.length, 1, 4], dtype: 'float32' },
  ];
  const manifest = {
    format: 'graph-model',
    modelTopology: {
      versions: { producer: 1, minConsumer: 0 },
      node: [
        { name: 'image_tensor', op: 'Placeholder', attr: { dtype: { type: 'DT_INT32' } } },
        ...weights.map(({ name }) => ({ name, op: 'Const', attr: { dtype: { type: 'DT_FLOAT' } } })),
        ...weights.map(({ name }, i) => ({
          name: i === 0 ? 'scores' : 'boxes', op: 'Identity',
          input: [name, '^image_tensor'], attr: { T: { type: 'DT_FLOAT' } },
        })),
      ],
    },
    weightsManifest: [{ paths: ['people-fixture.bin'], weights }],
  };
  const bytes = Buffer.alloc((scores.length + boxes.length) * 4);
  [...scores, ...boxes].forEach((value, i) => bytes.writeFloatLE(value, i * 4));
  const headers = { 'access-control-allow-origin': '*' };
  await context.route(MODEL_DIRECTORY + 'model.json', (route) => route.fulfill({ json: manifest, headers }));
  await context.route(MODEL_DIRECTORY + 'people-fixture.bin', (route) => route.fulfill({ body: bytes, headers }));
}

/** A device set up for People, its model agreed, five people allowed (so no alert sounds) and a canvas camera. */
async function openPeople(context: BrowserContext, page: Page): Promise<void> {
  await setUpDevice(context, { use: 'security' });
  await supplyTwoPeople(context);
  await context.addInitScript(() => {
    localStorage.setItem('safeos-detection-model-consent', '1');
    if (!localStorage.getItem('safeos-security')) {
      localStorage.setItem('safeos-security', JSON.stringify({ version: 0, state: { settings: { allowedPersons: 5 } } }));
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

/** The page's live picture plays: a stream, frames decoded and its time moving on. */
async function expectLivePicture(page: Page): Promise<void> {
  const reading = () => page.evaluate(() => {
    const video = document.querySelector('main video') as HTMLVideoElement | null;
    return video ? { live: Boolean(video.srcObject) && !video.paused && video.readyState >= 2, time: video.currentTime } : null;
  });
  await expect.poll(async () => (await reading())?.live ?? false, { timeout: 20_000, message: 'the live picture plays' }).toBe(true);
  const first = (await reading())!.time;
  await expect.poll(async () => (await reading())?.time ?? 0, { timeout: 10_000, message: 'the live picture moves on' }).toBeGreaterThan(first);
}

async function expectNoAlarmWords(page: Page): Promise<void> {
  const words = await page.locator('body').innerText();
  expect(words.split('\n').filter((line) => ALARM_WORDS.test(line))).toEqual([]);
}

for (const [width, look] of [[1280, 'dark'], [390, 'light']] as const) {
  test.describe(`People's live picture, ${width} px, ${look}`, () => {
    test.use({ viewport: { width, height: width < 768 ? 844 : 900 }, colorScheme: look });

    test(`after setup the page shows the live picture before the watch, then the wait, Start now and watching, ${width} px, ${look}`, async ({ page, context }) => {
      await openPeople(context, page);

      // Before the watch: the live picture, the boxes once the model is ready, and the start key.
      await expectLivePicture(page);
      const start = page.getByRole('button', { name: 'Start watching', exact: true }).first();
      await expect(start).toBeEnabled({ timeout: 30_000 });
      await expect(page.locator('[data-people-box]')).toHaveCount(2, { timeout: 30_000 });
      await expectNoAlarmWords(page);

      // The wait: 10 seconds by default, Start now beside it and the plain line.
      await start.click();
      await expect(page.getByRole('button', { name: /^Starting in 10 s/ }).first()).toBeVisible();
      const now = page.getByRole('button', { name: 'Start now', exact: true }).first();
      await expect(now).toBeVisible();
      await expect(page.getByText('Watching starts after a short wait so you can step out of view.').first()).toBeVisible();
      await expectLivePicture(page);
      await expectNoAlarmWords(page);

      // Start now starts the watch at once.
      await now.click();
      await expect(page.getByRole('button', { name: 'Stop', exact: true }).first()).toBeVisible({ timeout: 2_000 });
      await expect(page.getByRole('button', { name: 'Start now', exact: true })).toHaveCount(0);
      await expectNoAlarmWords(page);

      // Stop keeps the live picture on while the page is open.
      await page.getByRole('button', { name: 'Stop', exact: true }).first().click();
      await expect(page.getByRole('button', { name: 'Start watching', exact: true }).first()).toBeVisible();
      await expectLivePicture(page);
      await expectNoAlarmWords(page);
    });
  });
}

test.describe("People's wait keys at 320 px", () => {
  test.use({ viewport: { width: 320, height: 720 }, colorScheme: 'light' });

  test('the wait key and Start now stand in one row, each at least 44 px tall', async ({ page, context }) => {
    await openPeople(context, page);
    const start = page.getByRole('button', { name: 'Start watching', exact: true }).first();
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.click();
    const wait = await page.getByRole('button', { name: /^Starting in \d+ s/ }).first().boundingBox();
    const now = await page.getByRole('button', { name: 'Start now', exact: true }).first().boundingBox();
    expect(wait && now).toBeTruthy();
    expect(Math.abs(wait!.y - now!.y)).toBeLessThanOrEqual(2);
    expect(wait!.height).toBeGreaterThanOrEqual(44);
    expect(now!.height).toBeGreaterThanOrEqual(44);
    expect(wait!.x + wait!.width).toBeLessThanOrEqual(now!.x);
    expect(now!.x + now!.width).toBeLessThanOrEqual(320);
  });
});

test.describe("People's wait setting by keyboard", () => {
  test.use({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });

  test('the arrow keys move between the waits, each at least 44 px tall, and the key keeps focus through the wait', async ({ page, context }) => {
    await openPeople(context, page);
    const ten = page.getByRole('radio', { name: '10 s', exact: true }).first();
    await expect(ten).toBeChecked({ timeout: 30_000 });
    await ten.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: '30 s', exact: true }).first()).toBeChecked();
    await expect(page.getByRole('radio', { name: '30 s', exact: true }).first()).toBeFocused();
    for (const name of ['0 s', '10 s', '30 s', '60 s']) {
      const box = await page.getByRole('radio', { name, exact: true }).first().locator('xpath=ancestor-or-self::label[1]').boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // The start key pressed from the keyboard keeps the focus as it becomes the wait key.
    const start = page.getByRole('button', { name: 'Start watching', exact: true }).first();
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Starting in 30 s/ }).first()).toBeFocused();
  });
});
