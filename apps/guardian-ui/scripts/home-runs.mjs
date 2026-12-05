import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  captureNotifications, checkNotifications, encodeAlertStill, encodeVariant, ffmpeg, limits,
  outputTime, readRecordingWords, sha256, spool, testPosterEncoders, wideView,
} from './home-run-frames.mjs';
import { recordingInputs } from './home-run-inputs.mjs';
import { animalsRun, answerLate, lateAnswerSeconds, omittedRuns, placeSubject, recipes, recordAgainOnSlowStart } from './home-run-list.mjs';
import { launchSampleDevice, recordingSettings, seededContext } from './home-run-seed.mjs';

const [baseUrl, outDir, video, audio, gardenVideo, gardenAudio] = process.argv.slice(2);
assert.ok(baseUrl && outDir && video && audio && Boolean(gardenVideo) === Boolean(gardenAudio),
  'Usage: home-runs.mjs baseUrl outDir sampleY4m sampleWav [gardenY4m gardenWav]');
const commit = process.env.CAPTURE_COMMIT;
const run = process.env.CAPTURE_RUN;
assert.match(commit ?? '', /^[0-9a-f]{40}$/, 'The producer must name its source commit');
assert.match(run ?? '', /^https:\/\/github\.com\/framerslab\/safeos\/actions\/runs\/\d+$/, 'The producer must name its workflow run');
// With HOME_RUN_LATE_ANSWERS set to a number of seconds, the producer records the Lost and Found
// run's wide dark variant alone, with each answer the page gives the recorder from the live
// picture on that many seconds late (answerLate), and writes no manifest.
const lateAnswers = lateAnswerSeconds(process.env.HOME_RUN_LATE_ANSWERS);

const probeClips = process.env.HOME_RUN_ANIMALS_PROBE === '1';
const looks = ['dark', 'light'];
const scratch = process.env.RUNNER_TEMP ?? os.tmpdir();
const workspace = await mkdtemp(path.join(scratch, 'safeos-frames-'));
const publicRoot = new URL('../public/', import.meta.url);
const sampleClip = 'home/sample-clip.mp4';
const clipPaths = [...new Set(recipes.map(({ clip }) => clip))];
const clips = await Promise.all(clipPaths.map(async (clip) => {
  const input = JSON.parse(await readFile(new URL(clip.replace(/\.mp4$/, '.json'), publicRoot), 'utf8'));
  const actualHash = sha256(await readFile(new URL(clip, publicRoot)));
  assert.equal(actualHash, input.sha256, `The sample clip ${clip} differs from its credit`);
  return {
    path: clip, sha256: actualHash, tracks: input.tracks, clipOffset: input.clipOffset,
    credit: input.credit.long ?? input.credit, sources: input.sources ?? [input.source],
  };
}));
const source = recordingInputs(recipes.map(({ id }) => id));
// The object-detection model the Animals runs load, from the address the app names
// (lib/detection-model-facts.ts): fetched once from its host, then handed to each new device as it was.
const modelHost = 'storage.googleapis.com';
const modelFiles = new Map();
async function serveModel(route) {
  const url = route.request().url();
  let file = modelFiles.get(url);
  if (!file) {
    const response = await route.fetch();
    assert.ok(response.ok(), `The model file ${url} answered ${response.status()}`);
    const headers = Object.fromEntries(Object.entries(response.headers())
      .filter(([name]) => !['content-encoding', 'content-length', 'transfer-encoding'].includes(name.toLowerCase())));
    file = { status: response.status(), headers, body: await response.body() };
    modelFiles.set(url, file);
  }
  await route.fulfill(file);
}
for (const [name, oid] of Object.entries(source.inputs)) console.log(`${oid}  ${name}`);

function watchWords(page, crop) {
  let pending;
  let error;
  const timer = setInterval(() => {
    if (pending || error) return;
    pending = readRecordingWords(page, crop).catch((failure) => { error = failure; }).finally(() => { pending = null; });
  }, 240);
  return async () => {
    clearInterval(timer);
    await pending;
    if (error) throw error;
  };
}

async function recordVariant(browser, recipe, view, avif, probe = false) {
  const label = `${recipe.id} ${recipe.route} ${view.size}-${view.look} ${view.width}×${view.height}`;
  const dir = await mkdtemp(path.join(workspace, `${recipe.id}-`));
  const context = await seededContext(browser, {
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: view.scale,
    isMobile: view.size === 'square',
    hasTouch: view.size === 'square',
    colorScheme: view.look,
    timezoneId: 'UTC',
    locale: 'en-US',
    agreeToModel: Boolean(recipe.model),
  }, recipe.settings ?? recordingSettings);
  if (recipe.model) await context.route((url) => url.host === modelHost, serveModel);
  if (probe) {
    await context.addInitScript(() => sessionStorage.setItem('safeos-animals-probe', '1'));
  }
  const shown = await context.newPage();
  const checks = [];
  if (probe) {
    shown.on('console', (message) => {
      const prefix = 'Animals probe ';
      if (!message.text().startsWith(prefix)) return;
      const { clipAt, kinds } = JSON.parse(message.text().slice(prefix.length));
      checks.push({ clipAt, kinds });
      console.log(label, message.text());
    });
  }
  const page = lateAnswers ? await answerLate(context, shown, lateAnswers) : shown;
  page.setDefaultTimeout(4000);
  try {
    await captureNotifications(context);
    const cdp = await context.newCDPSession(shown);
    const prepared = await recipe.prepare({ page, baseUrl, view, photos: recipe.photos });
    const actualLook = await page.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    assert.equal(actualLook, view.look, 'The site look differs from the browser');
    const viewport = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
    assert.deepEqual(viewport, [view.width, view.height, view.scale], 'The recording changed the app’s CSS viewport or device scale');
    const height = view.size === 'square' ? view.width : view.width * 5 / 8;
    const top = await placeSubject(page, recipe);
    const crop = { x: 0, y: top, width: view.width, height };
    const recording = await spool(cdp, dir, view);
    const stopReading = watchWords(page, crop);
    let cut;
    let frames;
    try {
      cut = await recipe.record({
        page, view, crop, probe, nextFrameAfter: recording.nextFrameAfter, captureFrame: recording.capture,
        framesBetween: recording.framesBetween,
        sample: () => readRecordingWords(page, crop, { poster: true }),
        whole: (moment, { controls = true } = {}) => readRecordingWords(page, crop, { whole: true, controls, moment }),
      });
    } catch (error) {
      // Keep the failing step when stopping the screencast also reports an error.
      await Promise.allSettled([recording.stop(), stopReading()]);
      throw error;
    }
    try {
      frames = await recording.stop();
    } finally {
      await stopReading();
    }
    if (probe) return { ...cut, checks };
    checkNotifications(cut.notices);
    const smallest = cut.words.reduce((best, word) => word.size < best.size ? word : best);
    if (view.size === 'square' && smallest.size * 288 / view.width < 14) {
      // At 3×, an even CSS width keeps both H.264 dimensions even.
      const width = 2 * Math.floor(288 * smallest.size / (2 * 14));
      assert.ok(width >= 320, `“${smallest.word}” at ${smallest.size} CSS px cannot show at 14 px in 288 px: ${JSON.stringify(smallest)}`);
      assert.ok(width < view.width, 'Narrower square must change the page layout');
      console.log(`${label}: “${smallest.word}” at ${smallest.size} CSS px needs to be recorded at ${width} px`);
      return { narrower: width };
    }
    const files = await encodeVariant({ frames, cut, view, crop, directory: dir, outDir, id: recipe.id, avif });
    console.log(`${label}: crop starts at ${top}, ${frames.length} frames, ${cut.words.length} words, smallest ${smallest.size} CSS px`);
    return {
      ...files,
      viewport: { width: view.width, height: view.height },
      crop,
      scale: view.scale,
      eventAt: outputTime(cut.event, cut),
      posterAt: outputTime(cut.poster, cut),
      words: cut.words,
      ...(cut.peaks ? {
        meterPeaks: cut.peaks,
        posterReading: cut.posterReading,
        motionLine: cut.line,
        motionOverAt: outputTime(cut.motionOverAt, cut),
      } : {}),
      ...(cut.pictureAt ? { pictureAt: outputTime(cut.pictureAt, cut) } : {}),
      // The kinds the Animals page named, each at its first plate, and the kinds its visit list held.
      ...(cut.named ? { named: cut.named, visits: cut.visits } : {}),
      ...(cut.watchEvents ? {
        watchEvents: cut.watchEvents.map(({ kind, at, clipAt }) => ({ kind, at, clipAt })),
      } : {}),
      ...(cut.notices?.length ? { notifications: cut.notices } : {}),
      // The files the page was given and the SHA-256 of their bytes, as the recorder handed them over.
      ...(prepared?.enrolled ? { enrolled: prepared.enrolled } : {}),
    };
  } catch (cause) {
    const diagnostics = path.join(scratch, 'home-run-diagnostics');
    await mkdir(diagnostics, { recursive: true });
    const image = [recipe.id, view.size, view.look].join('-') + '.png';
    await page.screenshot({ path: path.join(diagnostics, image) }).catch(() => {});
    throw new Error(`${label}: ${cause.message}`, { cause });
  } finally {
    await context.close();
    await rm(dir, { recursive: true, force: true });
  }
}

// The still the use pages show before the run plays (the recipe's alertStill), from a short take of
// its own at a variant's size, look and crop: a new context with no screencast, after the run's
// variants are recorded, so the run, its hold and their checks are left as they are. A take that
// misses the alert's moment, or whose camera is slow to start, is taken again, twice at most.
async function takeAlertStill(browser, recipe, view, runCrop) {
  const label = `${recipe.id} alert still ${view.size}-${view.look} ${view.width}×${view.height}`;
  for (let attempt = 1; ; attempt += 1) {
    const dir = await mkdtemp(path.join(workspace, `${recipe.id}-alert-`));
    const context = await seededContext(browser, {
      viewport: { width: view.width, height: view.height },
      deviceScaleFactor: view.scale,
      isMobile: view.size === 'square',
      hasTouch: view.size === 'square',
      colorScheme: view.look,
      timezoneId: 'UTC',
      locale: 'en-US',
    }, recipe.settings ?? recordingSettings);
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    try {
      await captureNotifications(context);
      await recipe.prepare({ page, baseUrl, view, photos: recipe.photos });
      const actualLook = await page.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light');
      assert.equal(actualLook, view.look, 'The site look differs from the browser');
      const viewport = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
      assert.deepEqual(viewport, [view.width, view.height, view.scale], 'The take changed the app’s CSS viewport or device scale');
      const crop = { x: 0, y: await placeSubject(page, recipe), width: view.width, height: runCrop.height };
      assert.deepEqual(crop, runCrop, 'The alert still’s crop differs from its run’s');
      const cdp = await context.newCDPSession(page);
      const capture = async () => {
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        return Buffer.from(data, 'base64');
      };
      const shot = await recipe.alertStill.take({ page, view, crop, capture });
      const size = [shot.png.readUInt32BE(16), shot.png.readUInt32BE(20)];
      assert.deepEqual(size, [Math.round(view.width * view.scale), Math.round(view.height * view.scale)],
        'The alert still’s screenshot is not the view at its native size');
      const screenshot = path.join(dir, 'alert.png');
      await writeFile(screenshot, shot.png);
      const webp = await encodeAlertStill({ screenshot, view, crop, outDir, id: recipe.id });
      console.log(`${label}: ${webp.bytes} bytes, ${shot.words.length} words`);
      return { webp, clipAt: Number(shot.clipAt.toFixed(3)), motion: shot.motion, words: shot.words };
    } catch (cause) {
      const diagnostics = path.join(scratch, 'home-run-diagnostics');
      await mkdir(diagnostics, { recursive: true });
      await page.screenshot({ path: path.join(diagnostics, [recipe.id, view.size, view.look, 'alert', attempt].join('-') + '.png') }).catch(() => {});
      if ((cause.again || cause.slowStart) && attempt < 3) {
        console.log(`${label}: ${cause.message}; taking it again, ${attempt} of 2`);
        continue;
      }
      throw new Error(`${label}: ${cause.message}`, { cause });
    } finally {
      await context.close();
      await rm(dir, { recursive: true, force: true });
    }
  }
}

async function recordSet(browsers, recipe, avif) {
  const variants = { square: {}, wide: {} };
  let width = 390;
  while (true) {
    let narrower = width;
    for (const look of looks) {
      const result = await recordAgainOnSlowStart(() => recordVariant(browsers.square, recipe, { size: 'square', look, width, height: 844, scale: 3, seconds: recipe.seconds }, avif));
      if (result.narrower) narrower = Math.min(narrower, result.narrower);
      else variants.square[look] = result;
    }
    if (narrower === width) break;
    width = narrower;
  }
  const wide = wideView(recipe.id);
  const wideBrowser = wide.scale === 3 ? browsers.square : browsers.wide;
  for (const look of looks) {
    variants.wide[look] = await recordAgainOnSlowStart(() => recordVariant(wideBrowser, recipe, {
      ...wide, size: 'wide', look, seconds: recipe.seconds,
    }, avif));
  }
  if (recipe.alertStill) {
    for (const [size, browser] of [['square', browsers.square], ['wide', wideBrowser]]) {
      for (const look of looks) {
        const { viewport, scale, crop } = variants[size][look];
        variants[size][look].alert = await takeAlertStill(browser, recipe, {
          size, look, width: viewport.width, height: viewport.height, scale, seconds: recipe.seconds,
        }, crop);
      }
    }
  }
  const { id, key, route, state, clip, seconds, description, longDescription } = recipe;
  const first = variants.square.dark;
  // Every variant enrols the pet on its own device: the run's entry keeps the one list they all gave.
  const given = ['square', 'wide'].flatMap((size) => looks.map((look) => variants[size][look]));
  const enrolled = first.enrolled;
  for (const variant of given) {
    assert.deepEqual(variant.enrolled, enrolled, `${id}: the variants gave the page different files`);
    delete variant.enrolled;
  }
  return {
    id, key, route, state, clip, ...(recipe.photos ? { photos: recipe.photos } : {}), ...(enrolled ? { enrolled } : {}), seconds, description, longDescription,
    ...(recipe.alertStill ? { alertDescription: recipe.alertStill.description } : {}),
    eventAt: first.eventAt, posterAt: first.posterAt, visibleWords: first.words.map(({ word }) => word),
    ...(first.named ? { named: first.named.map(({ kind }) => kind) } : {}),
    ...(first.meterPeaks ? { meterPeaks: first.meterPeaks } : {}), variants,
  };
}

function sampleInput(recipe) {
  if (recipe.microphone === 'silence') {
    // The camera plays the sample clip from its start; the microphone hears silence.
    const microphone = path.join(workspace, `${recipe.id}.wav`);
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '30', '-c:a', 'pcm_s16le', microphone]);
    return [video, microphone];
  }
  if (recipe.clip !== sampleClip && !recipe.inputOffset) {
    // A clip of its own, with no sound: the camera plays it from its start and keeps its last frame
    // until the run has ended, so it never loops back to its first animal; the microphone hears silence.
    const input = fileURLToPath(new URL(recipe.clip, publicRoot));
    const camera = path.join(workspace, `${recipe.id}.y4m`);
    const microphone = path.join(workspace, `${recipe.id}.wav`);
    ffmpeg(['-i', input, '-an', '-vf', 'tpad=stop_mode=clone:stop_duration=8', '-pix_fmt', 'yuv420p', camera]);
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '30', '-c:a', 'pcm_s16le', microphone]);
    return [camera, microphone];
  }
  if (!recipe.inputOffset) return [video, audio];
  assert.equal(clips.find(({ path }) => path === recipe.clip)?.clipOffset, recipe.inputOffset);
  const input = fileURLToPath(new URL(recipe.clip, publicRoot));
  const audioSource = fileURLToPath(new URL(sampleClip, publicRoot));
  const camera = path.join(workspace, `${recipe.id}.y4m`);
  const microphone = path.join(workspace, `${recipe.id}.wav`);
  // Keep the final camera frame until the alert hold ends. The fake camera
  // would otherwise loop back to the kitten and raise another motion alert.
  ffmpeg(['-i', input, '-an', '-vf', 'tpad=stop_mode=clone:stop_duration=4', '-pix_fmt', 'yuv420p', camera]);
  ffmpeg(['-ss', String(recipe.inputOffset), '-i', audioSource, '-vn', '-af', 'apad=pad_dur=4', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', microphone]);
  return [camera, microphone];
}

async function recordLate(avif) {
  const recipe = recipes.find(({ id }) => id === 'lost-found');
  const view = { ...wideView(recipe.id), size: 'wide', look: 'dark', seconds: recipe.seconds };
  const browser = await launchSampleDevice(...sampleInput(recipe), 'chromium', view.scale);
  try {
    await recordAgainOnSlowStart(() => recordVariant(browser, recipe, view, avif));
  } finally {
    await browser.close();
  }
  console.log(`Lost and Found ${view.size}-${view.look} kept its times with each answer ${lateAnswers} s late from the live picture on`);
}

async function recordAll(avif) {
  const runs = [];
  let browserVersion;
  for (const recipe of recipes) {
    const input = sampleInput(recipe);
    const launch = (scale) => launchSampleDevice(...input, 'chromium', scale);
    const browsers = {};
    try {
      browsers.square = await launch(3);
      browserVersion ??= browsers.square.version();
      if (wideView(recipe.id).scale !== 3) browsers.wide = await launch(2.5);
      runs.push(await recordSet(browsers, recipe, avif));
    } finally {
      await Promise.allSettled(Object.values(browsers).map((browser) => browser.close()));
    }
  }
  for (const size of ['square', 'wide']) {
    for (const look of looks) {
      const total = runs.reduce((bytes, { variants }) => {
        const { video, poster } = variants[size][look];
        return bytes + video.bytes + Math.max(...Object.values(poster).map((file) => file.bytes));
      }, 0);
      assert.ok(total <= limits[size].all, `${size}-${look} exceeds its combined budget: ${total}`);
    }
  }
  const encoder = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0];
  const manifest = {
    schemaVersion: 1, commit, run, ...source,
    browser: browserVersion, encoder,
    clips,
    omitted: omittedRuns,
    runs,
  };
  await writeFile(path.join(outDir, 'runs.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Saved ${runs.length} runs, each in four variants, from ${commit}`);
}

async function runAnimalsProbe() {
  const probeRoot = new URL('../probe/', import.meta.url);
  const candidates = JSON.parse(await readFile(new URL('clips.json', probeRoot), 'utf8'));
  assert.ok(candidates.length >= 1 && candidates.length <= 10, 'The probe needs one to ten clips');
  const base = recipes.find(({ id }) => id === 'feeding-station');
  const views = [
    { size: 'square', look: 'dark', width: 390, height: 844, scale: 3 },
    { size: 'square', look: 'light', width: 390, height: 844, scale: 3 },
    { ...wideView(base.id), size: 'wide', look: 'dark' },
  ];
  const results = [];
  const rows = ['| Clip | Pass | Kinds by source frame time | Kinds on plates and clip times | Visits |', '| --- | --- | --- | --- | --- |'];
  await writeFile(path.join(outDir, 'results.md'), rows.join('\n') + '\n');
  for (const { file, seconds, source, author, licence, used } of candidates) {
    assert.match(file, /^[a-z0-9-]+\.mp4$/);
    assert.ok(source && author && licence && used && seconds > 0, `Missing attribution or length for ${file}`);
    const recipe = {
      ...base, id: path.basename(file, '.mp4'), clip: `../probe/${file}`,
      record: animalsRun({ kinds: ['Cat'], posterKind: 'Cat', clipSeconds: seconds }),
    };
    const input = sampleInput(recipe);
    for (const [index, view] of views.entries()) {
      const pass = index + 1;
      const browser = await launchSampleDevice(...input, 'chromium', view.scale);
      try {
        const result = await recordAgainOnSlowStart(() => recordVariant(browser, recipe, {
          ...view, seconds: Math.ceil(seconds) + 4,
        }, false, true));
        results.push({ file, source, author, licence, used, pass, view: `${view.size}-${view.look}`, ...result });
        const frames = result.checks.filter(({ kinds }) => kinds.length > 0)
          .map(({ clipAt, kinds }) => `${kinds.join(', ')} at ${clipAt} s`);
        rows.push(`| ${file} | ${pass} | ${frames.join('; ') || 'None'} | ${result.named.map(({ kind, clipAt }) => `${kind} at ${clipAt} s`).join(', ') || 'None'} | ${result.visits.join(', ') || 'None'} |`);
        await writeFile(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2) + '\n');
        await writeFile(path.join(outDir, 'results.md'), rows.join('\n') + '\n');
      } finally {
        await browser.close();
      }
    }
    await Promise.all(input.map((file) => rm(file)));
  }
}

try {
  await mkdir(outDir, { recursive: true });
  if (probeClips) await runAnimalsProbe();
  else {
    const avif = await testPosterEncoders(workspace);
    console.log(`Poster formats: WebP${avif ? ' and AVIF' : ''}`);
    await (lateAnswers ? recordLate(avif) : recordAll(avif));
  }
} finally {
  await rm(workspace, { recursive: true, force: true });
}
