import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

// The home page's recorded runs: Lost and Found and Watching, inside this
// region. On a phone one frame (a group named by the run on screen) plays both
// in turn, with a step key each on the row under it; from 768 px each run has
// a frame of its own, which loops it, with its title on that row. Each frame's
// Play or Pause key stands on that row, under the recording. A frame plays
// once a quarter of it is in view. The manifest also holds the feeding
// station's run, which its use page plays.
export const RUNS_NAME = 'Recorded runs of SafeOS Guardian';
export const HOME_RUN_IDS = ['lost-found', 'watching'];
export const homeRunsOf = (runs) => HOME_RUN_IDS.flatMap((id) => runs.filter((run) => run.id === id));
const PLAYER = (id) => '.home-run[data-player="' + id + '"]';
const PHONE = '.home-run[data-place="phone"]';

// The frame that shows a run at the page's width: the others are not displayed.
export async function waitForPlaying(page, id, after = 0, timeout = 5000) {
  await page.waitForFunction(({ selector, after }) => {
    const shown = [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length > 0);
    const movie = shown?.querySelector('video');
    return movie?.readyState >= 2 && movie.currentTime > after && !movie.paused;
  }, { selector: PLAYER(id), after }, { timeout });
}

const region = (page) => page.getByRole('region', { name: RUNS_NAME, exact: true });
const player = (page, id) => region(page).locator(PLAYER(id) + ':visible');
const toggle = (page, id) => player(page, id).locator('.home-run__toggle');
const isPaused = (page, id) => player(page, id).locator('video').evaluate((movie) => movie.paused || !movie.hasAttribute('src'));

async function waitForPoster(page, id, look, format = 'webp') {
  await page.waitForFunction(({ selector, id, look, format }) => {
    const shown = [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length > 0);
    const image = shown?.querySelector('.home-run__poster img');
    return image?.currentSrc.endsWith('/' + id + '-square-' + look + '.' + format)
      && image.complete && image.naturalWidth > 0;
  }, { selector: PLAYER(id), id, look, format }, { timeout: 15000 });
}

// The key's words and its name: the words, then the run on screen
// ("Play Watching", "Pause Watching"); after a phone's frame has played both
// runs, "Play again" with the first run's name ("Play again: Lost and Found").
const playName = (title) => 'Play ' + title;
const keyFor = (name, title) => name === 'Play again'
  ? { label: 'Play again: ' + title, text: name }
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

// Both frames play at once on a desktop screen, each its own recording; one
// frame's key pauses and plays that frame alone.
export async function checkHomeRuns(browser, baseUrl, manifestRuns) {
  const runs = homeRunsOf(manifestRuns);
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

export async function checkRunPolicies(browser, baseUrl, manifestRuns) {
  const runs = homeRunsOf(manifestRuns);
  const issues = [];
  const home = new URL('/', baseUrl).href;
  const ids = runs.map((run) => run.id);
  const [opening, following] = runs;
  const file = (id, look, format = 'webp') => '/home/runs/' + id + '-square-' + look + '.' + format;
  // The saved pictures: each run's square posters, the feeding station's too, and Watching's square alert stills.
  const paths = manifestRuns.flatMap(({ variants }) => ['dark', 'light'].flatMap((look) => [variants.square[look].poster.webp, variants.square[look].alert?.webp]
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
      // On a phone one frame shows the first run, with its Play key on the row under it.
      await waitForPoster(page, opening.id, 'dark');
      await player(page, opening.id).getByRole('button', { name: playName(opening.key), exact: true }).waitFor();
      if (restriction !== 'reduce') {
        await player(page, opening.id).getByText('Press Play to load this recording.', { exact: true }).waitFor();
      }
      assert.ok(log.document.includes(file(opening.id, 'dark')) && log.document.every((url) => ids.some((id) => url === file(id, 'dark'))),
        'Only the square posters may load before Play: ' + JSON.stringify(log.document));
      assert.deepEqual(log.worker, []);
      // On a phone the four jobs stand above the runs, so the first run is brought into view, where
      // a run plays, before its key is pressed.
      await player(page, opening.id).evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await player(page, opening.id).getByRole('button', { name: playName(opening.key), exact: true }).click();
      await waitForPlaying(page, opening.id, 0, 15000);
      assert.deepEqual(log.document.filter((url) => url.endsWith('.mp4')), [file(opening.id, 'dark', 'mp4')],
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
        for (const id of width === 390 ? [opening.id] : ids) await waitForPoster(page, id, look);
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
    await player(page, id).getByText('This recording did not load. The words under it say what it shows.', { exact: true }).waitFor({ timeout: 15000 });
    await toggleReads(page, id, title, 'Play', 'A failed recording offers Play');
    await waitForPlaying(page, opening.id, 0, 15000).catch(() => { throw Error('One failed recording must leave the other playing'); });
    blocked = false;
    await toggle(page, id).click();
    await waitForPlaying(page, id, 0, 15000).catch(() => { throw Error('Play must load the failed recording again'); });
    assert.equal(await player(page, id).locator('video').evaluate((movie, ending) => movie.currentSrc.endsWith(ending),
      file(id, 'dark', 'mp4')), true, 'Play must load its own recording, not another');
    await toggleReads(page, id, title, 'Pause', 'A recording loaded again offers Pause');
  });

  // From 768 px each frame loops its recording: past its end it starts again and plays on.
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
      await player(page, opening.id).getByText('This recording did not load. The words under it say what it shows.', { exact: true }).waitFor();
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

  // On a phone one frame plays the two runs in turn, once: Lost and Found,
  // then Watching, each pressing its step key as it comes on screen; after the
  // last the frame rests on Lost and Found's picture and its key reads Play
  // again. A press on a step key shows that run.
  await inContext('a phone\'s frame plays both runs in turn, then offers Play again', {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  }, async (page) => {
    await open(page);
    const frame = region(page).locator(PHONE);
    await frame.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const steps = () => frame.locator('.home-run__step').evaluateAll((keys) => keys.map((key) => key.textContent.trim() + ' ' + key.getAttribute('aria-pressed')));
    await waitForPlaying(page, opening.id, 0, 15000);
    assert.equal(await frame.locator('video').evaluate((movie) => movie.loop), false, 'The phone\'s frame loops a run');
    assert.deepEqual(await steps(), [opening.key + ' true', following.key + ' false'], 'The step keys while ' + opening.key + ' plays');
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.player === 'watching', PHONE, { timeout: (opening.seconds + 6) * 1000 })
      .catch(() => { throw Error(opening.key + ' must hand on to ' + following.key + ' when it ends'); });
    await waitForPlaying(page, following.id, 0, 15000);
    assert.deepEqual(await steps(), [opening.key + ' false', following.key + ' true'], 'The step keys while ' + following.key + ' plays');
    await toggleReads(page, following.id, following.key, 'Pause', following.key + ' offers Pause while it plays');
    await page.waitForFunction((selector) => document.querySelector(selector + ' .home-run__toggle')?.textContent.trim() === 'Play again',
      PHONE, { timeout: (following.seconds + 6) * 1000 }).catch(() => { throw Error('After ' + following.key + ' the frame must offer Play again'); });
    await toggleReads(page, opening.id, opening.key, 'Play again', 'The rested frame names its first run');
    assert.equal(await isPaused(page, opening.id), true, 'The rested frame plays on');
    await toggle(page, opening.id).click();
    await waitForPlaying(page, opening.id, 0, 15000).catch(() => { throw Error('Play again must play ' + opening.key); });
    // A press on Watching's step key shows Watching at once.
    await frame.locator('[data-step="watching"]').click();
    await waitForPlaying(page, following.id, 0, 15000).catch(() => { throw Error('The step key must show ' + following.key); });
    assert.equal(await frame.locator('video').evaluate((movie, ending) => movie.currentSrc.endsWith(ending), file(following.id, 'dark', 'mp4')), true,
      'The step key must play its own recording');
  });

  // At every width each shown frame's key row is one row of 44 px keys under
  // its recording: the Play or Pause key, then the run's title (from 768 px) or
  // the step keys (on a phone), with Previous run and Next run while the step
  // keys cannot all stand whole. The key covers no part of the recording,
  // which is square and as wide as its frame. Each caption ends with its
  // run's call, whole on the screen. From 768 px the two frames stand side by
  // side, their rows and captions level; on a phone one frame shows. Nothing
  // is under 14 px and the page does not scroll sideways. Every check at a
  // width is read before the width fails.
  for (const width of [320, 360, 390, 430, 480, 768, 820, 1024, 1280, 1440, 1920]) {
    await inContext('the frames at ' + width + ' px', {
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
        const small = [];
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const element = node.parentElement;
          if (!node.textContent.trim() || element.closest('[hidden], template, .sr-only') || !element.getClientRects().length) continue;
          const size = parseFloat(getComputedStyle(element).fontSize);
          if (size < 14) small.push(node.textContent.trim().slice(0, 30) + ' ' + size);
        }
        return {
          players: [...section.querySelectorAll('.home-run')].filter((player) => player.getClientRects().length > 0).map((player) => {
            const row = player.querySelector('.home-run__row');
            return {
              id: player.dataset.player,
              place: player.dataset.place,
              runs: player.dataset.runs,
              frame: box(player.querySelector('.home-run__frame')),
              recording: box(player.querySelector('.home-run__screen')),
              row: box(row),
              // The row's parts: the key, the step keys' strip (or the run's title), the arrows.
              rowKeys: [...row.children, ...row.querySelectorAll('.home-run__arrow')].filter((element) => element.getClientRects().length > 0
                && !element.classList.contains('home-run__arrows'))
                .map((element) => ({ part: element.className, ...box(element) })),
              steps: { scroll: row.querySelector('.home-run__steps').scrollWidth, width: row.querySelector('.home-run__steps').clientWidth },
              arrows: row.querySelectorAll('.home-run__arrow').length,
              key: box(player.querySelector('.home-run__toggle')),
              caption: box(player.querySelector('.home-run__caption')),
              call: box(player.querySelector('.home-run__call')),
              callLines: player.querySelector('.home-run__call').getClientRects().length,
            };
          }),
          small,
          page: document.documentElement.scrollWidth,
        };
      });
      const failed = [];
      const check = (ok, message) => { if (!ok) failed.push(message); };
      if (width >= 768) {
        check(seen.players.map(({ place, runs }) => place + ' ' + runs).join(', ') === ids.map((id) => 'wide ' + id).join(', '),
          'The frames at ' + width + ' px: ' + JSON.stringify(seen.players.map(({ place, runs }) => [place, runs])));
        const [left, right] = seen.players;
        if (left && right) {
          check(left.frame.right <= right.frame.left && Math.abs(left.frame.top - right.frame.top) < 1
            && Math.abs(left.frame.width - right.frame.width) < 1,
          'The frames are not side by side at ' + width + ' px: ' + JSON.stringify([left.frame, right.frame]));
          check(Math.abs(left.row.top - right.row.top) < 1 && Math.abs(left.caption.top - right.caption.top) < 1,
            'The key rows or the captions of the two frames are not level at ' + width + ' px: '
            + JSON.stringify({ rows: [left.row, right.row], captions: [left.caption, right.caption] }));
        }
      } else {
        check(seen.players.map(({ place, runs }) => place + ' ' + runs).join(', ') === 'phone ' + ids.join(' '),
          'The frame at ' + width + ' px: ' + JSON.stringify(seen.players.map(({ place, runs }) => [place, runs])));
      }
      for (const { id, place, frame, recording, row, rowKeys, steps, arrows, key, caption, call, callLines } of seen.players) {
        const name = place + ' ' + id;
        check(key.width >= 43.5 && key.height >= 43.5 && key.top >= frame.bottom - 0.5,
          name + "'s key is not a 44 px key under its frame at " + width + ' px: ' + JSON.stringify({ key, frame }));
        check(key.bottom <= recording.top + 0.5 || key.top >= recording.bottom - 0.5
          || key.right <= recording.left + 0.5 || key.left >= recording.right - 0.5,
        name + "'s key covers its recording at " + width + ' px: ' + JSON.stringify({ key, recording }));
        check(Math.abs(recording.width - recording.height) < 1 && Math.abs(recording.width - frame.width) < 1,
          name + "'s recording is not a square as wide as its frame at " + width + ' px: ' + JSON.stringify({ recording, frame }));
        // One row: every key level, each 44 px tall, inside the frame's width.
        check(rowKeys.length >= 2 && rowKeys.every((one) => Math.abs(one.top - rowKeys[0].top) < 1 && one.height >= 43.5
          && one.left >= frame.left - 0.5 && one.right <= frame.right + 0.5),
        name + "'s key row is not one row of 44 px keys inside its frame at " + width + ' px: ' + JSON.stringify(rowKeys));
        check(row.height < 44 * 1.6, name + "'s key row wraps at " + width + ' px: ' + JSON.stringify(row));
        // The arrows show while, and only while, the step keys cannot all stand whole.
        check(place === 'phone' ? (arrows === 2) === (steps.scroll > steps.width + 1) : arrows === 0,
          name + ' shows ' + arrows + ' arrows with step keys ' + steps.scroll + ' px wide in ' + steps.width + ' px at ' + width + ' px');
        check(caption.top >= row.bottom - 0.5 && callLines === 1 && call.left >= 0 && call.right <= width,
          name + "'s call is not whole at the end of its caption under the key row at " + width + ' px: ' + JSON.stringify({ row, caption, call, callLines }));
      }
      check(seen.small.length === 0, 'Words under 14 px at ' + width + ' px: ' + JSON.stringify(seen.small));
      check(seen.page === width, 'The page scrolls sideways at ' + width + ' px: ' + seen.page);
      assert.ok(failed.length === 0, failed.length + ' checks failed at ' + width + ' px:\n' + failed.join('\n'));
    });
  }

  // Larger text: each shown frame's key row stays one row, its call stays
  // whole on the screen, and nothing scrolls sideways.
  await inContext('larger text keeps each key row one row and each call whole', {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page) => {
    await open(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(300);
    const rows = await region(page).evaluate((section) => [...section.querySelectorAll('.home-run')].filter((player) => player.getClientRects().length > 0).map((player) => {
      const keys = [...player.querySelectorAll('.home-run__row button, .home-run__row p')].filter((element) => element.getClientRects().length > 0)
        .map((element) => element.getBoundingClientRect().top);
      const call = player.querySelector('.home-run__call').getBoundingClientRect();
      return { level: keys.every((top) => Math.abs(top - keys[0]) < 1), callRight: call.right, callLeft: call.left };
    }));
    assert.ok(rows.length === 1 && rows.every(({ level, callRight, callLeft }) => level && callLeft >= -0.5 && callRight <= 390.5), 'At 200 per cent: ' + JSON.stringify(rows));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'The page scrolls sideways at larger text');
  });

  // Tab goes through the phone's frame in the screen's order: its key, the
  // step keys, Next run while the arrows show, then the call at the end of the
  // caption; then it leaves the runs. Each stop shows whole with its ring.
  await inContext('each 320 px Tab stop shows whole, in the row\'s order', {
    viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  }, async (page) => {
    await open(page);
    await toggle(page, opening.id).and(page.locator(':enabled')).waitFor();
    const arrows = await region(page).locator(PHONE + ' .home-run__arrow').count();
    const wanted = ['Play ' + opening.id, ...runs.map(({ key }) => key + ' ' + opening.id), ...(arrows ? ['Next run ' + opening.id] : []),
      'Watch for your lost pet ' + opening.id];
    await toggle(page, opening.id).focus();
    const stops = [];
    for (let step = 0; step <= wanted.length; step += 1) {
      if (step) await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => {
        const element = document.activeElement;
        const box = element.getBoundingClientRect();
        return {
          words: element.textContent.trim() || element.getAttribute('aria-label'), player: element.closest('[data-player]')?.dataset.player ?? null,
          inRegion: Boolean(element.closest('.home-runs')), ring: getComputedStyle(element).outlineStyle,
          left: box.left, right: box.right,
        };
      }));
    }
    assert.deepEqual(stops.slice(0, wanted.length).map(({ words, player }) => words + ' ' + player), wanted, 'The Tab stops: ' + JSON.stringify(stops));
    const after = stops[wanted.length];
    assert.ok(!after.inRegion && after.player === null, 'Tab leaves the runs after the call: ' + JSON.stringify(after));
    // The first stop takes focus from the script; the ring is read on the stops Tab reaches.
    for (const [index, stop] of stops.slice(0, wanted.length).entries()) {
      assert.ok(stop.inRegion && (index === 0 || stop.ring === 'solid') && stop.left >= 0 && stop.right <= 320,
        stop.words + ' on focus: ' + JSON.stringify(stop));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  });

  return issues.length;
}
