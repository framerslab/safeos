import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

// The home page's demos: Lost and Found and Watching, each in its own player
// (a group named by its title) inside this region. Each plays its own square
// recording, muted and looping, once a quarter of it is in view, and has its
// own Play or Pause key inside its frame.
export const RUNS_NAME = 'Recorded runs of SafeOS Guardian';
const PLAYER = (id) => '[data-player="' + id + '"]';

export async function waitForPlaying(page, id, after = 0, timeout = 5000) {
  await page.waitForFunction(({ selector, after }) => {
    const movie = document.querySelector(`${selector} video`);
    return movie?.readyState >= 2 && movie.currentTime > after && !movie.paused;
  }, { selector: PLAYER(id), after }, { timeout });
}

const region = (page) => page.getByRole('region', { name: RUNS_NAME, exact: true });
const player = (page, id) => region(page).locator(PLAYER(id));
const toggle = (page, id) => player(page, id).locator('.home-run__toggle');
const isPaused = (page, id) => player(page, id).locator('video').evaluate((movie) => movie.paused || !movie.hasAttribute('src'));

async function waitForPoster(page, id, look, format = 'webp') {
  await page.waitForFunction(({ selector, id, look, format }) => {
    const image = document.querySelector(selector + ' .home-run__poster img');
    return image?.currentSrc.endsWith('/' + id + '-square-' + look + '.' + format)
      && image.complete && image.naturalWidth > 0;
  }, { selector: PLAYER(id), id, look, format }, { timeout: 15000 });
}

// The key's words and its name: the name holds the words "Play example" whole,
// then the example it plays ("Play example: Watching"), so a person who says
// the words on the key reaches it; "Pause" names the run ("Pause Watching").
const playName = (title) => 'Play example: ' + title;
const keyFor = (name, title) => name === 'Play'
  ? { label: playName(title), text: 'Play example' }
  : { label: name + ' ' + title, text: name };

async function toggleReads(page, id, title, name, reason) {
  const key = await toggle(page, id).evaluate((element) => ({ label: element.getAttribute('aria-label'), text: element.textContent }));
  assert.deepEqual(key, keyFor(name, title), reason);
}

async function timeStaysPut(page, id, reason) {
  const video = player(page, id).locator('video');
  await page.waitForFunction((selector) => document.querySelector(selector + ' video')?.paused,
    PLAYER(id), { timeout: 5000 });
  const at = await video.evaluate((movie) => movie.currentTime);
  await page.waitForTimeout(300);
  assert.equal(await video.evaluate((movie) => movie.currentTime), at, reason);
  return at;
}

function mediaLog(context, page) {
  const document = [];
  const worker = [];
  const media = (request) => {
    const path = new URL(request.url()).pathname;
    return path.startsWith('/home/runs/') && /\.(?:webp|avif|mp4)$/.test(path) ? path : null;
  };
  page.on('request', (request) => {
    const url = media(request);
    if (url) document.push(url);
  });
  context.on('request', (request) => {
    const url = media(request);
    if (request.serviceWorker() && url) worker.push(url);
  });
  return { document, worker };
}

const sorted = (list) => [...new Set(list)].sort();

const installedPosters = (page, paths, cacheName) => expect.poll(() => page.evaluate(async ({ paths, cacheName }) => {
  const store = cacheName ? await caches.open(cacheName) : caches;
  return (await Promise.all(paths.map((url) => store.match(url)))).every(Boolean);
}, { paths, cacheName }), { timeout: 45000 }).toBe(true);

// Both players play at once on a desktop screen, each its own recording; one
// player's key pauses and plays that player alone.
export async function checkHomeRuns(browser, baseUrl, runs) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.mouse.move(0, 0);
    const response = await page.goto(new URL('/', baseUrl).href, { waitUntil: 'domcontentloaded' });
    assert.ok(response?.ok(), 'Home must serve the exported page');
    await region(page).waitFor({ timeout: 5000 }).catch(() => { throw Error(`${RUNS_NAME} missing`); });
    for (const run of runs) {
      await waitForPlaying(page, run.id, 0, 15000).catch(() => { throw Error(run.key + ' does not play in view'); });
      const movie = await player(page, run.id).locator('video').evaluate((element) => ({
        width: element.videoWidth, muted: element.muted, loop: element.loop, source: element.currentSrc,
      }));
      assert.ok(movie.muted && movie.loop && movie.width > 0, run.key + ' must have a decoded muted looping video');
      assert.equal(movie.source, new URL('/' + run.variants.square.dark.video.path, baseUrl).href, run.key + ' plays another recording');
    }
    const [first, second] = runs;
    await player(page, first.id).getByRole('button', { name: 'Pause ' + first.key, exact: true }).click();
    const held = await timeStaysPut(page, first.id, 'Pause must keep ' + first.key + "'s frame");
    const other = await player(page, second.id).locator('video').evaluate((movie) => movie.currentTime);
    await waitForPlaying(page, second.id, other).catch(() => { throw Error(first.key + "'s Pause must leave " + second.key + ' playing'); });
    await player(page, first.id).getByRole('button', { name: playName(first.key), exact: true }).click();
    await waitForPlaying(page, first.id, held).catch(() => { throw Error('Play must continue ' + first.key); });

    console.log('The exported home plays both muted recordings at once, each with its own key');
    return 0;
  } catch (error) {
    console.error(`Home playback: ${error.message}`);
    return 1;
  } finally {
    await context.close();
  }
}

export async function checkRunPolicies(browser, baseUrl, runs) {
  const issues = [];
  const home = new URL('/', baseUrl).href;
  const ids = runs.map((run) => run.id);
  const [opening, following] = runs;
  const file = (id, look, format = 'webp') => '/home/runs/' + id + '-square-' + look + '.' + format;
  // The saved pictures: each run's square posters, and Watching's square alert stills.
  const paths = runs.flatMap(({ variants }) => ['dark', 'light'].flatMap((look) => [variants.square[look].poster.webp, variants.square[look].alert?.webp]
    .filter(Boolean).map((file) => '/' + file.path)));
  const inContext = async (name, options, check) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'no-preference', ...options,
    });
    try {
      const page = await context.newPage();
      await page.mouse.move(0, 0);
      await check(page, context);
      console.log('Home recordings: ' + name);
    } catch (error) {
      const issue = name + ': ' + error.message;
      issues.push(issue);
      console.error('Home recordings: ' + issue);
    } finally {
      await context.close();
    }
  };
  const open = (page) => page.goto(home, { waitUntil: 'load', timeout: 30000 });

  // Every width plays the square recordings, so a wider window asks for no
  // other picture; the look switch swaps both players' posters.
  await inContext('saved look, appearance and a wider window', {
    viewport: { width: 1279, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page, context) => {
    await page.addInitScript(() => localStorage.setItem('guardian-theme', JSON.stringify({
      state: { themeMode: 'light', resolvedTheme: 'light', accessibility: {} }, version: 0,
    })));
    const log = mediaLog(context, page);
    await open(page);
    for (const id of ids) await waitForPoster(page, id, 'light');
    assert.deepEqual(sorted(log.document), sorted(ids.map((id) => file(id, 'light'))));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(500);
    assert.deepEqual(sorted(log.document), sorted(ids.map((id) => file(id, 'light'))), 'A wider window asked for another picture');
    await page.getByRole('button', { name: 'Switch to the dark look', exact: true }).click();
    for (const id of ids) await waitForPoster(page, id, 'dark');
    assert.deepEqual(sorted(log.document), sorted(ids.flatMap((id) => [file(id, 'light'), file(id, 'dark')])));
  });

  for (const restriction of ['reduce', 'save-data', '2g', 'slow-2g']) {
    await inContext(restriction + ' defers video and the worker batch', {
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      reducedMotion: restriction === 'reduce' ? 'reduce' : 'no-preference',
    }, async (page, context) => {
      if (restriction !== 'reduce') {
        await page.addInitScript((restriction) => {
          const connection = new EventTarget();
          connection.saveData = restriction === 'save-data';
          connection.effectiveType = connection.saveData ? '4g' : restriction;
          Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
        }, restriction);
      }
      const log = mediaLog(context, page);
      await open(page);
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 45000 });
      for (const id of ids) await waitForPoster(page, id, 'dark');
      for (const run of runs) await player(page, run.id).getByRole('button', { name: playName(run.key), exact: true }).waitFor();
      if (restriction !== 'reduce') {
        for (const id of ids) await player(page, id).getByText('Press Play example to load this recording.', { exact: true }).waitFor();
      }
      assert.deepEqual(sorted(log.document), sorted(ids.map((id) => file(id, 'dark'))));
      assert.deepEqual(log.worker, []);
      // On a phone the four jobs stand above the runs, so the first run is brought into view, where
      // a run plays, before its key is pressed.
      await player(page, opening.id).evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await player(page, opening.id).getByRole('button', { name: playName(opening.key), exact: true }).click();
      await waitForPlaying(page, opening.id, 0, 15000);
      assert.deepEqual(sorted(log.document), sorted([...ids.map((id) => file(id, 'dark')), file(opening.id, 'dark', 'mp4')]),
        'Play must load its own recording alone');
      assert.deepEqual(log.worker, []);
      assert.equal(await page.evaluate(async (movie) => Boolean(await caches.match(movie)), file(opening.id, 'dark', 'mp4')), false);
      if (restriction === 'reduce') {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      } else {
        await page.evaluate(() => {
          navigator.connection.saveData = false;
          navigator.connection.effectiveType = '4g';
          navigator.connection.dispatchEvent(new Event('change'));
        });
      }
      await installedPosters(page, paths);
      assert.ok(log.worker.every((url) => paths.includes(url)), 'Only saved posters may be requested by the worker');
    });
  }

  for (const width of [390, 1440]) {
    for (const look of ['dark', 'light']) {
      await inContext('saved square posters offline at ' + width + ' in ' + look, {
        viewport: { width, height: width === 390 ? 844 : 900 }, isMobile: width === 390, hasTouch: width === 390, colorScheme: look,
      }, async (page, context) => {
        const log = mediaLog(context, page);
        await open(page);
        await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 45000 });
        await installedPosters(page, paths);
        await context.setOffline(true);
        await page.reload({ waitUntil: 'load' });
        for (const id of ids) await waitForPoster(page, id, look);
        await toggle(page, opening.id).click();
        const message = 'This recording needs a connection. Its picture shows the moment it records.';
        await player(page, opening.id).getByRole('status').filter({ hasText: message }).waitFor();
        assert.equal(await region(page).getByText(message, { exact: true }).count(), 1, 'Only the pressed player says it needs a connection');
        assert.ok(log.worker.every((url) => paths.includes(url)), 'Only square WebP media may be saved by the worker');
        assert.equal(await page.evaluate(async () => {
          const keys = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
          return keys.flat().some((request) => /\.mp4(?:$|\?)/.test(request.url));
        }), false);
      });
    }
  }

  await inContext('a visit that reaches home through a link saves the posters', {}, async (page) => {
    await page.goto(new URL('/about/', baseUrl).href, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 45000 });
    await page.evaluate(() => { window.homeLinkVisit = true; });
    await page.getByRole('link', { name: 'SafeOS Guardian, home', exact: true }).first().click();
    await region(page).waitFor({ timeout: 15000 });
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.evaluate(() => window.homeLinkVisit), true, 'The brand link must open home without a page load');
    await installedPosters(page, paths).catch(() => {
      throw Error('A visit that opens home through a link must save the posters');
    });
  });

  const nextVersion = 'home-poster-rollover';
  const exportWorker = new URL('../out/sw.js', import.meta.url);
  const nextWorker = new URL('sw-rollover.js', exportWorker);
  const nextPath = '/' + nextWorker.pathname.split('/').at(-1);
  const worker = await readFile(exportWorker, 'utf8');
  const marker = 'const manifest = self.__SAFEOS_PRECACHE;';
  assert.ok(worker.includes(marker), 'The exported worker has no precache manifest');
  await writeFile(nextWorker, worker.replace(marker, `self.__SAFEOS_PRECACHE.version = '${nextVersion}';\n${marker}`));
  try {
    await inContext('a new service worker saves posters for the open home', {}, async (page, context) => {
      await open(page);
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 45000 });
      await installedPosters(page, paths);
      await page.evaluate((path) => navigator.serviceWorker.register(path, { scope: '/' }).then(() => {}), nextPath);
      await page.waitForFunction((path) => navigator.serviceWorker.controller?.scriptURL.endsWith(path),
        nextPath, { timeout: 45000 });
      await installedPosters(page, paths, 'safeos-shell-' + nextVersion).catch(() => {
        throw Error('The new build did not save posters in its own cache on taking control');
      });
      await context.setOffline(true);
      await page.reload({ waitUntil: 'load' });
      for (const id of ids) await waitForPoster(page, id, 'dark');
    });
  } finally {
    await rm(nextWorker, { force: true });
  }

  // A player plays while a quarter or more of it is in view and the page
  // shows; it holds its frame otherwise and plays on when it is back.
  await inContext('the viewport and document visibility suspend playback', {
    serviceWorkers: 'block',
  }, async (page) => {
    const id = opening.id;
    await open(page);
    await waitForPlaying(page, id, 0, 15000);
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    let at = await timeStaysPut(page, id, 'Leaving the viewport paused the recording');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await waitForPlaying(page, id, at);
    const shown = await player(page, id).evaluate((element) => {
      const top = element.getBoundingClientRect().top;
      window.scrollTo({ top: window.scrollY + top + element.offsetHeight * 0.9, behavior: 'instant' });
      const box = element.getBoundingClientRect();
      return (Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0)) / box.height;
    });
    assert.ok(shown > 0 && shown < 0.25, 'The scroll must leave under a quarter of the player in view, left ' + shown);
    at = await timeStaysPut(page, id, 'Under a quarter of the player in view paused the recording');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await waitForPlaying(page, id, at);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    at = await timeStaysPut(page, id, 'A hidden document paused the recording');
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitForPlaying(page, id, at);
  });

  // The key reads what a press does, for the pointer and the keyboard.
  await inContext('each key reads Pause while its recording plays and Play while it is held', {
    serviceWorkers: 'block',
  }, async (page) => {
    const { id, key: title } = following;
    const reads = (name, reason) => toggleReads(page, id, title, name, reason);
    await open(page);
    await waitForPlaying(page, id, 0, 15000);
    await reads('Pause', 'A playing recording offers Pause');
    await toggle(page, id).hover();
    await page.waitForTimeout(300);
    assert.equal(await isPaused(page, id), false, 'The pointer on the key held the recording');
    await toggle(page, id).click();
    let at = await timeStaysPut(page, id, 'Pause held the frame');
    await reads('Play', 'A paused recording offers Play');
    await page.mouse.move(0, 0);
    assert.equal(await timeStaysPut(page, id, 'Leaving a paused player cannot start it'), at);
    await toggle(page, id).click();
    await waitForPlaying(page, id, at).catch(() => { throw Error('One press on Play must play'); });
    await reads('Pause', 'The pressed key offers Pause while the recording plays');

    await page.reload({ waitUntil: 'load' });
    await waitForPlaying(page, id, 0, 15000);
    await toggle(page, id).focus();
    await page.keyboard.press('Enter');
    at = await timeStaysPut(page, id, 'Enter on Pause held the frame');
    await reads('Play', 'A paused recording offers Play to the keyboard');
    await page.keyboard.press('Enter');
    await waitForPlaying(page, id, at).catch(() => { throw Error('One Enter on Play must play while the key has focus'); });
    await reads('Pause', 'The focused key offers Pause while the recording plays');
  });

  await inContext('a tap on the key does what the key reads on a touch screen', {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  }, async (page) => {
    const { id, key: title } = opening;
    await open(page);
    // On a phone the four jobs stand above the runs: the run plays once it is in view.
    await player(page, id).evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await waitForPlaying(page, id, 0, 15000);
    await toggleReads(page, id, title, 'Pause', 'A playing recording offers Pause to a tap');
    await toggle(page, id).tap();
    const at = await timeStaysPut(page, id, 'A tap on Pause held the frame').catch((error) => {
      throw Error('A tap on Pause must pause the recording: ' + error.message.split('\n')[0]);
    });
    await toggleReads(page, id, title, 'Play', 'A tap on Pause leaves the key offering Play');
    await toggle(page, id).tap();
    await waitForPlaying(page, id, at).catch(() => { throw Error('A tap on Play must play the recording'); });
    await toggleReads(page, id, title, 'Pause', 'A tap on Play leaves the key offering Pause');
  });

  await inContext('Play loads a recording again after it failed', { serviceWorkers: 'block' }, async (page, context) => {
    const { id, key: title } = following;
    let blocked = true;
    await context.route('**' + file(id, 'dark', 'mp4'), async (route) => {
      if (blocked) await route.abort().catch(() => {});
      else await route.continue().catch(() => {});
    });
    await open(page);
    await player(page, id).getByText('This recording did not load. Its picture shows the moment it records.', { exact: true }).waitFor({ timeout: 15000 });
    await toggleReads(page, id, title, 'Play', 'A failed recording offers Play');
    await waitForPlaying(page, opening.id, 0, 15000).catch(() => { throw Error('One failed recording must leave the other playing'); });
    blocked = false;
    await toggle(page, id).click();
    await waitForPlaying(page, id, 0, 15000).catch(() => { throw Error('Play must load the failed recording again'); });
    assert.equal(await player(page, id).locator('video').evaluate((movie, ending) => movie.currentSrc.endsWith(ending),
      file(id, 'dark', 'mp4')), true, 'Play must load its own recording, not another');
    await toggleReads(page, id, title, 'Pause', 'A recording loaded again offers Pause');
  });

  // Each recording loops: past its end it starts again and plays on.
  await inContext('each recording loops', { serviceWorkers: 'block' }, async (page) => {
    await open(page);
    for (const id of ids) {
      await waitForPlaying(page, id, 0, 15000);
      assert.equal(await player(page, id).locator('video').evaluate((movie) => movie.loop), true, id + ' does not loop');
    }
    const id = opening.id;
    await page.waitForFunction((selector) => {
      const movie = document.querySelector(selector + ' video');
      return movie.currentTime > movie.duration - 0.5;
    }, PLAYER(id), { timeout: 20000 });
    await page.waitForFunction((selector) => {
      const movie = document.querySelector(selector + ' video');
      return movie.currentTime < 0.5 && !movie.paused;
    }, PLAYER(id), { timeout: 3000 });
  });

  // Under reduced motion each player shows its poster and plays only on its key.
  await inContext('reduced motion shows the posters and plays a run only on its key', {
    reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page, context) => {
    const log = mediaLog(context, page);
    await open(page);
    for (const id of ids) await waitForPoster(page, id, 'dark');
    await page.waitForTimeout(1000);
    for (const run of runs) await toggleReads(page, run.id, run.key, 'Play', run.key + ' plays by itself under reduced motion');
    assert.deepEqual(log.document.filter((url) => url.endsWith('.mp4')), [], 'A recording loaded under reduced motion before Play');
    await toggle(page, following.id).click();
    await waitForPlaying(page, following.id, 0, 15000);
    assert.equal(await isPaused(page, opening.id), true, 'Play on ' + following.key + ' started ' + opening.key);
    await toggleReads(page, following.id, following.key, 'Pause', 'A pressed recording offers Pause');
  });

  await inContext('delayed and failed video', { serviceWorkers: 'block' }, async (page, context) => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await context.route('**' + file(opening.id, 'dark', 'mp4'), async (route) => {
      await held;
      await route.abort().catch(() => {});
    });
    try {
      await page.goto(home, { waitUntil: 'domcontentloaded' });
      await waitForPoster(page, opening.id, 'dark');
      const frame = player(page, opening.id).locator('.home-run__frame');
      const before = await frame.boundingBox();
      await frame.and(page.locator('[data-loading="true"]')).waitFor();
      assert.equal(await frame.locator('img').isVisible(), true);
      release();
      await player(page, opening.id).getByText('This recording did not load. Its picture shows the moment it records.', { exact: true }).waitFor();
      assert.equal(await frame.locator('.home-run__problem').count(), 0);
      assert.deepEqual(await frame.boundingBox(), before);
      assert.equal(await frame.locator('img').isVisible(), true, 'The failed recording keeps its picture');
    } finally {
      release();
    }
  });

  // A poster that fails shows the problem glyph in its frame, which keeps its size.
  await inContext('failed poster', { reducedMotion: 'reduce', serviceWorkers: 'block' }, async (page, context) => {
    const { id } = following;
    await context.route('**/home/runs/' + id + '-square-dark.*', (route) => route.abort());
    await open(page);
    await waitForPoster(page, opening.id, 'dark');
    const frame = player(page, id).locator('.home-run__frame');
    await frame.locator('.home-run__problem').waitFor();
    const box = await frame.boundingBox();
    const other = await player(page, opening.id).locator('.home-run__frame').boundingBox();
    assert.ok(box && other && Math.abs(box.width - other.width) < 1 && Math.abs(box.height - other.height) < 1,
      'The frame of the failed poster changed its size: ' + JSON.stringify([box, other]));
    assert.equal(await player(page, id).locator('[data-run-caption]').textContent(), following.description);
  });

  // At every width each player's call stands on its title's row, or whole on
  // the line under it when the row is too short for both, at its frame's
  // right edge; the key in each frame is 44 px or more and covers no part of the
  // recording, nothing is under 14 px and the page does not scroll sideways.
  // From 768 px the players stand side by side, their titles level and their
  // captions level; under it they stack, Lost and Found first. Every corner of both recordings holds words in some frame
  // (Lost and Found's "Watch for" and "Mute alerts" in its first two seconds,
  // Watching's "Alerts" from its alert on, words at both feet), and the
  // recorder keeps the words of the held moment alone, so the key is read
  // against the recording's whole box: a key outside it covers no word of any
  // frame. Each title and each call stands on one line: its words are at most
  // 1.6 times its line-height tall. The words are measured, not the box, as
  // the call's box is 44 px tall at any line count. Every check at a width is
  // read before the width fails, and the failure names each one that did not
  // hold, so a wrapped call still reads as a wrap when it also unlevels the
  // titles.
  for (const width of [320, 360, 390, 430, 480, 768, 820, 1024, 1280, 1440, 1920]) {
    await inContext('both players at ' + width + ' px', {
      viewport: { width, height: width < 768 ? 844 : 900 }, isMobile: width < 768, hasTouch: width < 768,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    }, async (page) => {
      await open(page);
      await toggle(page, opening.id).and(page.locator(':enabled')).waitFor();
      const seen = await region(page).evaluate((section) => {
        const box = (element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
        };
        const words = (element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const { height } = range.getBoundingClientRect();
          return { words: element.textContent.trim(), height, line: parseFloat(getComputedStyle(element).lineHeight) };
        };
        const small = [];
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const element = node.parentElement;
          if (!node.textContent.trim() || element.closest('[hidden], template, .sr-only') || !element.getClientRects().length) continue;
          const size = parseFloat(getComputedStyle(element).fontSize);
          if (size < 14) small.push(node.textContent.trim().slice(0, 30) + ' ' + size);
        }
        return {
          players: [...section.querySelectorAll('[data-player]')].map((player) => ({
            id: player.dataset.player,
            frame: box(player.querySelector('.home-run__frame')),
            recording: box(player.querySelector('.home-run__screen') ?? player.querySelector('.home-run__frame')),
            key: box(player.querySelector('.home-run__toggle')),
            title: box(player.querySelector('.home-run__title')),
            call: box(player.querySelector('.home-run__call')),
            caption: box(player.querySelector('[data-run-caption]')),
            lines: [words(player.querySelector('.home-run__title')), words(player.querySelector('.home-run__call'))],
          })),
          small,
          page: document.documentElement.scrollWidth,
        };
      });
      assert.deepEqual(seen.players.map(({ id }) => id), ids, 'The players at ' + width + ' px');
      const failed = [];
      const check = (ok, message) => { if (!ok) failed.push(message); };
      const [left, right] = seen.players;
      if (width >= 768) {
        check(left.frame.right <= right.frame.left && Math.abs(left.frame.top - right.frame.top) < 1
          && Math.abs(left.frame.width - right.frame.width) < 1,
        'The players are not side by side at ' + width + ' px: ' + JSON.stringify([left.frame, right.frame]));
        check(Math.abs(left.title.top - right.title.top) < 1 && Math.abs(left.caption.top - right.caption.top) < 1,
          'The titles or the captions of the two players are not level at ' + width + ' px: '
          + JSON.stringify({ titles: [left.title, right.title], captions: [left.caption, right.caption] }));
      } else {
        check(left.frame.bottom <= right.frame.top && Math.abs(left.frame.left - right.frame.left) < 1,
          'The players are not stacked at ' + width + ' px: ' + JSON.stringify([left.frame, right.frame]));
      }
      for (const { id, frame, recording, key, title, call, lines } of seen.players) {
        for (const line of lines) {
          check(line.line > 0 && line.height > 0 && line.height <= line.line * 1.6,
            id + ': "' + line.words + '" is not one line at ' + width + ' px: ' + JSON.stringify(line));
        }
        check(key.left >= frame.left && key.right <= frame.right && key.top >= frame.top && key.bottom <= frame.bottom
          && key.width >= 43.5 && key.height >= 43.5, id + "'s key is not a 44 px key inside its frame at " + width + ' px: ' + JSON.stringify(key));
        check(key.bottom <= recording.top + 0.5 || key.top >= recording.bottom - 0.5
          || key.right <= recording.left + 0.5 || key.left >= recording.right - 0.5,
        id + "'s key covers its recording at " + width + ' px: ' + JSON.stringify({ key, recording }));
        check(Math.abs(recording.width - recording.height) < 1 && Math.abs(recording.width - frame.width) < 1,
          id + "'s recording is not a square as wide as its frame at " + width + ' px: ' + JSON.stringify({ recording, frame }));
        const beside = call.top < title.bottom && title.top < call.bottom && title.right <= call.left + 0.5;
        const under = call.top >= title.bottom - 0.5 && call.top <= title.bottom + 0.5;
        check((beside || under) && Math.abs(call.right - frame.right) < 1,
          id + "'s call is neither on its title's row nor on the line under it, at its frame's right edge, at " + width + ' px: ' + JSON.stringify([title, call, frame]));
        check(title.top >= frame.bottom - 0.5, id + "'s title is not under its frame at " + width + ' px');
        check(call.height >= 43.5 && call.left >= 0 && call.right <= width, id + "'s call is cut or under 44 px at " + width + ' px');
      }
      check(seen.small.length === 0, 'Words under 14 px at ' + width + ' px: ' + JSON.stringify(seen.small));
      check(seen.page === width, 'The page scrolls sideways at ' + width + ' px: ' + seen.page);
      assert.ok(failed.length === 0, failed.length + ' checks failed at ' + width + ' px:\n' + failed.join('\n'));
    });
  }

  // Larger text: each call stands on its title's row or on the line under
  // it, and nothing scrolls sideways.
  await inContext('larger text keeps each call on its title row or under it', {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page) => {
    await open(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(300);
    const rows = await region(page).evaluate((section) => [...section.querySelectorAll('.home-run__head')].map((row) => {
      const [title, call] = [row.querySelector('.home-run__title'), row.querySelector('.home-run__call')].map((element) => element.getBoundingClientRect());
      return { shared: call.top < title.bottom && title.top < call.bottom, under: call.top >= title.bottom - 0.5, right: call.right };
    }));
    assert.ok(rows.length === 2 && rows.every(({ shared, under, right }) => (shared || under) && right <= 390.5), 'At 200 per cent: ' + JSON.stringify(rows));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'The page scrolls sideways at larger text');
  });

  // Tab goes through each player in turn: its key, then its call; then it
  // leaves the runs. Each stop in the runs shows whole with its ring.
  await inContext('each 320 px Tab stop shows whole, a player at a time', {
    viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page) => {
    await open(page);
    await toggle(page, opening.id).and(page.locator(':enabled')).waitFor();
    await toggle(page, opening.id).focus();
    const stops = [];
    for (let step = 0; step < 5; step += 1) {
      if (step) await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => {
        const element = document.activeElement;
        const box = element.getBoundingClientRect();
        return {
          words: element.textContent.trim(), player: element.closest('[data-player]')?.dataset.player ?? null,
          inRegion: Boolean(element.closest('.home-runs')), ring: getComputedStyle(element).outlineStyle,
          left: box.left, right: box.right,
        };
      }));
    }
    assert.deepEqual(stops.slice(0, 4).map(({ words, player }) => words + ' ' + player), [
      'Play example ' + opening.id, 'Watch for your lost pet ' + opening.id, 'Play example ' + following.id, 'Start watching ' + following.id,
    ], 'The Tab stops: ' + JSON.stringify(stops));
    assert.ok(!stops[4].inRegion && stops[4].player === null, 'Tab leaves the runs after the second call: ' + JSON.stringify(stops[4]));
    // The first stop takes focus from the script; the ring is read on the stops Tab reaches.
    for (const [index, stop] of stops.slice(0, 4).entries()) {
      assert.ok(stop.inRegion && (index === 0 || stop.ring === 'solid') && stop.left >= 0 && stop.right <= 320,
        stop.words + ' on focus: ' + JSON.stringify(stop));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  });

  return issues.length;
}
