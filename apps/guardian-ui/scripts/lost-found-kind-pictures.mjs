// Pictures of Lost and Found's setup and of a possible sighting, from the
// built site, on a device that has agreed to the detection model's download.
//
//   node scripts/lost-found-kind-pictures.mjs <base-url> <out-dir> <clip.y4m> <clip.wav>
//
// The workflow "Look-alikes" runs it in its job "Pictures of Lost and Found
// by kind", on the pull request's build and on its base's, with this script
// from the pull request on both, so the two sets of pictures can be laid
// side by side. The camera is Chromium's fake camera fed from the home
// page's sample clip, converted to .y4m and .wav inside the job.
//
// For each look (light, dark) and each width (390 by 844 and 1280 by 900, at
// a device scale factor of 2) it saves:
//
//   kind-step-<width>-<look>.png  setup's first step, with Cat chosen where
//                                 the build asks the pet's kind
//   sighting-<width>-<look>.png   the card of the first possible sighting,
//                                 with photo 1 of the kitten saved as Toffee
//
// It sets nothing a person could not: the device finished setup with the pet
// use and the home captures' preset, answered the notice about alert
// pictures and agreed to the model. Where the build shows the model's status,
// the photo is added and the watch started once it says the model is ready.
// A state it cannot reach is named, the others are still saved, and it exits
// 1. It prints the commit and run it was given (CAPTURE_COMMIT, CAPTURE_RUN).
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const [baseUrl, outDir, clipVideo, clipAudio] = process.argv.slice(2);
if (!baseUrl || !outDir || !clipVideo || !clipAudio) {
  console.error('usage: lost-found-kind-pictures.mjs <base-url> <out-dir> <clip.y4m> <clip.wav>');
  process.exit(2);
}

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(APP_ROOT, 'public');
const SETTINGS = JSON.parse(await readFile(path.join(APP_ROOT, 'scripts', 'home-capture-settings.json'), 'utf8'));
const PHOTO = path.join(PUBLIC, JSON.parse(await readFile(path.join(PUBLIC, 'home', 'lost-found', 'photos.json'), 'utf8')).photos[0].file);
const NAME = 'Toffee';
const SIZES = [{ width: 390, height: 844 }, { width: 1280, height: 900 }];
const LOOKS = ['light', 'dark'];
// Downloading the model and starting it on the processor can take minutes on a CI machine.
const MODEL_WAIT_MS = 300_000;

console.log(`commit ${process.env.CAPTURE_COMMIT ?? 'unknown'}, run ${process.env.CAPTURE_RUN ?? 'unknown'}`);
await mkdir(outDir, { recursive: true });
const address = (route) => new URL(route, baseUrl).toString();
const missing = [];

async function seeded(browser, size, look) {
  const context = await browser.newContext({
    permissions: ['camera', 'microphone'],
    viewport: size,
    deviceScaleFactor: 2,
    colorScheme: look,
  });
  await context.addInitScript(({ settings, look }) => {
    if (window.top !== window) return;
    if (localStorage.getItem('safeos-walk-seeded')) return;
    localStorage.setItem('safeos-walk-seeded', 'true');
    localStorage.setItem('safeos-onboarding', JSON.stringify({ state: {
      isComplete: true, selectedScenario: 'pet',
      acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
    }, version: 0 }));
    localStorage.setItem('guardian-onboarding-complete', 'true');
    localStorage.setItem('safeos-settings', JSON.stringify({ state: settings, version: 0 }));
    localStorage.setItem('guardian-theme', JSON.stringify({ state: { themeMode: look, resolvedTheme: look }, version: 0 }));
    localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
    localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
    localStorage.setItem('safeos-alert-pictures', JSON.stringify({ state: {
      keep: true, deleteAfterDays: 3, noticeAnswered: true, inNotifications: false,
    }, version: 0 }));
    localStorage.setItem('safeos-detection-model-consent', '1');
  }, { settings: SETTINGS, look });
  return context;
}

/** Saves `locator` as <name>-<width>-<look>.png, with the page's fixed and sticky bars hidden. */
async function capture(name, size, look, locator) {
  await locator.waitFor({ state: 'visible', timeout: 30_000 });
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((target) => {
    for (const el of document.querySelectorAll('body *')) {
      if (el === target || el.contains(target) || target.contains(el)) continue;
      const position = getComputedStyle(el).position;
      if (position === 'fixed' || position === 'sticky') {
        el.setAttribute('data-capture-hidden', '');
        el.style.setProperty('visibility', 'hidden', 'important');
      }
    }
  });
  const file = `${name}-${size.width}-${look}.png`;
  try {
    await locator.screenshot({ path: path.join(outDir, file), animations: 'disabled' });
  } finally {
    await locator.page().evaluate(() => {
      for (const el of document.querySelectorAll('[data-capture-hidden]')) {
        el.style.removeProperty('visibility');
        el.removeAttribute('data-capture-hidden');
      }
    });
  }
  console.log(`saved ${file}`);
}

/**
 * Runs one state; a state that fails is named with the step it was at, the
 * page as it stood is saved as failed-<name>-<width>-<look>.png, and the run
 * goes on. `steps` is handed a function that names the step it is at.
 */
async function state(name, size, look, page, steps) {
  let at = 'the start';
  try {
    await steps((step) => {
      at = step;
    });
  } catch (err) {
    const line = `${name} at ${size.width} px, ${look}, at ${at}: ${String(err.message).split('\n')[0]}`;
    console.error(`not saved: ${line}`);
    missing.push(line);
    await page.screenshot({ path: path.join(outDir, `failed-${name}-${size.width}-${look}.png`), fullPage: true }).catch(() => {});
    throw err;
  }
}

/** Waits for `locator` if the build has it, within `ms`; answers whether it showed. */
const shows = (locator, ms) => locator.first().waitFor({ state: 'attached', timeout: ms }).then(() => true, () => false);

async function walk(browser, size, look) {
  const context = await seeded(browser, size, look);
  const page = await context.newPage();
  try {
    await state('kind-step', size, look, page, async () => {
      await page.goto(address('/lost-found/'), { waitUntil: 'networkidle', timeout: 60_000 });
      await page.getByText('Add New Subject to Watch').click({ timeout: 60_000 });
      await page.getByText('What are you looking for?').waitFor({ timeout: 30_000 });
      const cat = page.locator('[data-pet-kind] label').filter({ hasText: /^Cat$/ });
      if (await cat.count()) await cat.click();
      const panel = page.locator('div.max-w-lg', { has: page.getByText('What are you looking for?') }).last();
      await capture('kind-step', size, look, panel);
    });

    await state('sighting', size, look, page, async (step) => {
      step('the photo step');
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      const fileInput = page.locator('input[type="file"]');
      await fileInput.waitFor({ state: 'attached', timeout: 30_000 });
      step('the model on setup');
      const model = page.locator('[data-lost-found-model]');
      if (await shows(model, 5_000)) await model.getByText(/Detection model ready/).waitFor({ timeout: MODEL_WAIT_MS });
      step('adding the photo');
      await page.locator('input[type="text"]').first().fill(NAME);
      await fileInput.setInputFiles(PHOTO);
      await page.waitForFunction(() => document.querySelectorAll('img[src^="data:image"]').length >= 1, null, { timeout: 120_000 });
      step('saving the pet');
      await page.getByRole('button', { name: 'Continue', exact: true }).click({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Start Watching', exact: true }).click({ timeout: 60_000 });
      const done = page.getByRole('button', { name: 'Done', exact: true });
      const watching = page.getByText('Currently Watching', { exact: true });
      await done.or(watching).first().waitFor({ timeout: 120_000 });
      if (await done.isVisible()) await done.click();
      await watching.waitFor({ timeout: 60_000 });

      step('opening the watch');
      await page.getByRole('button', { name: 'Start Monitoring' }).first().click({ timeout: 60_000 });
      await page.waitForURL(/\/monitor\/(\?.*)?$/, { timeout: 60_000 });
      step('the model on the watch');
      const line = page.locator('.watch-model-line');
      if (await shows(line, 15_000)) {
        await page.locator('.watch-model-line[data-lost-found-model="ready"]').waitFor({ timeout: MODEL_WAIT_MS });
      }
      step('starting the camera');
      await page.getByRole('button', { name: 'Start watching', exact: true }).click({ timeout: 60_000 });
      await page.locator('.watch-frame[data-phase="live"]').waitFor({ timeout: 60_000 });
      step('the possible sighting');
      const card = page.locator('[data-alert-card]').filter({ hasText: `Could this be ${NAME}?` }).first();
      await card.waitFor({ timeout: 120_000 });
      step('the sighting\'s picture');
      await card.locator('.alert-picture[data-status="shown"] img').first().waitFor({ timeout: 60_000 });
      step('the picture of the card');
      await page.getByRole('button', { name: 'Stop watching', exact: true }).click();
      await capture('sighting', size, look, card);
    });
  } catch {
    // Named in `missing` by its state.
  } finally {
    await context.close().catch(() => {});
  }
}

const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${clipVideo}`,
    `--use-file-for-fake-audio-capture=${clipAudio}`,
  ],
});
try {
  for (const look of LOOKS) {
    for (const size of SIZES) await walk(browser, size, look);
  }
} finally {
  await browser.close();
}

if (missing.length) {
  console.error(`not saved:\n${missing.join('\n')}`);
  process.exit(1);
}
