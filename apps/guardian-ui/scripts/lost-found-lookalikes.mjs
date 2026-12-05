// Plays the kitten and six look-alike clips to the Lost and Found watch, at
// the app's default settings, and counts the possible sightings each raises.
//
//   node scripts/lost-found-lookalikes.mjs <base-url> <out-dir> <work-dir>
//
// The workflow "Look-alikes" (.github/workflows/lost-found-lookalikes.yml)
// runs it on the built site when Lost and Found's comparison changes, and by
// hand. The clips and their records are in e2e/fixtures/lookalikes/
// (clips.json, NOTICE.md): T1 is the home page's sample clip, the kitten the
// example's photos show; L1 to L6 are look-alikes. Before a clip plays, its
// file is held to the SHA-256 in its record, and ffmpeg makes the fake
// camera's .y4m and .wav from it in <work-dir>, deleted after the clip, also
// when making them fails. A
// video plays as it is. A still is made into a 36 s clip in which it crosses
// a grey frame three times (clips.json, "crossing"), since the watch compares
// only the parts of the picture that moved.
//
// Each clip is watched for 85 s with photo 1 alone (set B) and the three
// photos (set A), on a new device each time. COMPARE_BY_KIND=1 turns on
// Compare only cats and waits for the model and photos before starting.
// LOOKALIKE_CLIP can restrict a comparison to one fixture.
// It reads the camera's phase every 2 s and once at the end, and listens for
// the app's warning that an alert could not be saved: a watch whose camera
// was not live at a read, or that lost an alert's save, is not measured
// (scripts/lost-found-lookalikes-watch.mjs). It sets no Lost and Found
// setting: the alert and save lines it reports are read from the device.
//
// It writes <out-dir>/lost-found-lookalikes.json and the job summary's table,
// <out-dir>/lost-found-lookalikes.md (scripts/lost-found-lookalikes-report.mjs):
// numbers only, no picture. Every watch runs; it exits 1 when any watch could
// not be measured (a camera that did not start or stopped, a failed step), and
// a possible sighting on a look-alike fails nothing.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { buildReport, failedWatch, readWatchResult, summaryMarkdown, unmeasured } from './lost-found-lookalikes-report.mjs';
import { watchProblem, withCameraFiles } from './lost-found-lookalikes-watch.mjs';
import { enrol, readWatch, seededContext, startWatch, watchPhase } from './lost-found-walk.mjs';

const [baseUrl, outDir, workDir] = process.argv.slice(2);
if (!baseUrl || !outDir || !workDir) {
  console.error('usage: lost-found-lookalikes.mjs <base-url> <out-dir> <work-dir>');
  process.exit(2);
}

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(APP_ROOT, 'public');
const FIXTURES = path.join(APP_ROOT, 'e2e', 'fixtures', 'lookalikes');
const NAME = 'Toffee';
const animals = process.env.WATCH_ANIMALS === '1';
const compareByKind = process.env.COMPARE_BY_KIND === '1';
// The kitten's kind, as setup asks it.
const KIND = 'cat';
const WATCH_MS = 85_000;
// How often the camera's phase is read during a watch.
const READ_EVERY_MS = 2_000;
// The watch saves a frame after it makes the frame's thumbnail, so what it
// kept is read once the watch has had this long more.
const SETTLE_MS = 3_000;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tenths = (value) => Math.round(value * 10) / 10;
// A failure's reason as one short line that a table cell can hold.
const oneLine = (message) => String(message ?? 'no reason given').split('\n')[0].replace(/\|/g, '/').slice(0, 200);

const record = JSON.parse(await readFile(path.join(FIXTURES, 'clips.json'), 'utf8'));
const clips = process.env.LOOKALIKE_CLIP
  ? record.clips.filter((clip) => clip.id === process.env.LOOKALIKE_CLIP)
  : record.clips;
if (!clips.length) throw new Error(`No clip called ${process.env.LOOKALIKE_CLIP}`);
const photos = JSON.parse(await readFile(path.join(PUBLIC, 'home', 'lost-found', 'photos.json'), 'utf8')).photos;
const SETS = [
  { set: 'B', photos: 'photo 1 alone, taken on another day than the clip', files: photos.slice(0, 1) },
  { set: 'A', photos: 'the three photos', files: photos },
];

function ffmpeg(args) {
  const run = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (run.status !== 0) throw new Error(`ffmpeg ended with ${run.status ?? run.signal}`);
}

/** The SHA-256 the clip's record gives for its file. */
async function recordedDigest(clip) {
  if (clip.sha256) return clip.sha256;
  if (clip.record) return JSON.parse(await readFile(path.join(FIXTURES, clip.record), 'utf8')).sha256;
  throw new Error(`${clip.id} has no SHA-256 in its record`);
}

/** Makes the fake camera's .y4m and .wav for a clip at the paths given. */
async function makeCameraFiles(clip, { video, audio }) {
  const source = path.join(FIXTURES, clip.file);
  const digest = sha256(await readFile(source));
  const wanted = await recordedDigest(clip);
  if (digest !== wanted) throw new Error(`${clip.file} is not the file its record names (SHA-256 ${digest}, not ${wanted})`);

  const { width, height, framesPerSecond } = record.camera;
  if (clip.kind === 'video') {
    ffmpeg(['-i', source, '-an', '-pix_fmt', 'yuv420p', video]);
  } else if (clip.kind === 'still') {
    const { seconds, every, entersAt, crossSeconds, background } = record.crossing;
    const phase = `mod(t,${every})`;
    const x = `if(between(${phase},${entersAt},${entersAt + crossSeconds}),-w+(W+w)*(${phase}-${entersAt})/${crossSeconds},W)`;
    ffmpeg([
      '-f', 'lavfi', '-i', `color=c=${background}:s=${width}x${height}:r=${framesPerSecond}:d=${seconds}`,
      '-loop', '1', '-framerate', String(framesPerSecond), '-i', source,
      '-filter_complex', `[0:v][1:v]overlay=x='${x}':y=(H-h)/2:eval=frame:shortest=1,format=yuv420p[v]`,
      '-map', '[v]', '-t', String(seconds), '-r', String(framesPerSecond), '-pix_fmt', 'yuv420p', video,
    ]);
  } else {
    throw new Error(`${clip.id} is neither a video nor a still`);
  }
  if (clip.sound === 'own') {
    ffmpeg(['-i', source, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', audio]);
  } else {
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(Math.ceil(clip.seconds)), '-c:a', 'pcm_s16le', audio]);
  }
}

/** Enrols the set's photos, watches the clip for 85 s and returns what the watch kept, read as numbers. */
async function watchClip(clip, camera, entry) {
  const say = (line) => console.log(`${clip.id} set ${entry.set}: ${line}`);
  let alertLine = null;
  let saveLine = null;
  let browser;
  try {
    browser = await chromium.launch({
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-video-capture=${camera.video}`,
        `--use-file-for-fake-audio-capture=${camera.audio}`,
      ],
    });
    const context = await seededContext(browser, { viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1, colorScheme: 'dark', agreeToModel: compareByKind || animals });
    const page = await context.newPage();
    const warnings = [];
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') warnings.push(message.text());
    });
    await enrol(page, baseUrl, { name: NAME, photos: entry.files.map((photo) => path.join(PUBLIC, photo.file)), kind: KIND });

    const liveAt = await startWatch(page, { compareByKind, animals });
    const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-lost-found') || '{}').state?.settings ?? null);
    if (!settings) throw new Error('the device holds no Lost and Found settings');
    alertLine = settings.minConfidenceForAlert;
    saveLine = settings.minConfidenceForRecord;
    say(`watch live; alert line ${alertLine}, save line ${saveLine}`);

    const phases = [];
    const readPhase = async () => phases.push({ seconds: tenths((Date.now() - liveAt) / 1000), phase: await watchPhase(page) });
    while (Date.now() - liveAt < WATCH_MS) {
      await sleep(Math.min(READ_EVERY_MS, Math.max(0, liveAt + WATCH_MS - Date.now())));
      await readPhase();
    }
    await sleep(SETTLE_MS);
    if (animals) {
      const sample = await page.locator('[data-animal-checks]').getAttribute('data-animal-checks');
      if (Number(sample) < 1) throw new Error('Animals did not finish a camera check');
    }
    const watch = await readWatch(page);
    await readPhase();
    const problem = watchProblem({ phases, warnings });
    if (problem) throw new Error(problem);

    const result = readWatchResult({ clip, set: entry.set, liveAt, watchMs: WATCH_MS, alertLine, saveLine, ...watch });
    say(`${result.sightings} possible ${result.sightings === 1 ? 'sighting' : 'sightings'} in ${result.watchedSeconds} s`
      + `${result.sightings ? `, at ${result.sightingSeconds.join(', ')} s` : ''}; ${result.framesSaved} frames saved`);
    return result;
  } catch (err) {
    const reason = oneLine(err.message);
    console.error(`${clip.id} set ${entry.set}: not measured: ${reason}`);
    return failedWatch({ clip, set: entry.set, reason, alertLine, saveLine });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

await mkdir(outDir, { recursive: true });
await mkdir(workDir, { recursive: true });

// Every clip and set runs, so a watch that fails still leaves the others' numbers.
const watches = [];
for (const clip of clips) {
  const files = { video: path.join(workDir, `${clip.id}.y4m`), audio: path.join(workDir, `${clip.id}.wav`) };
  try {
    // watchClip never throws: a failure here is the camera's files not being made.
    await withCameraFiles(files, (camera) => makeCameraFiles(clip, camera), async (camera) => {
      for (const entry of SETS) watches.push(await watchClip(clip, camera, entry));
    });
  } catch (err) {
    const reason = oneLine(`the camera's files were not made: ${err.message}`);
    console.error(`${clip.id}: ${reason}`);
    for (const entry of SETS) watches.push(failedWatch({ clip, set: entry.set, reason }));
  }
}

// Each set's watches together, in the order of the sets.
watches.sort((a, b) => SETS.findIndex((entry) => entry.set === a.set) - SETS.findIndex((entry) => entry.set === b.set));
const report = buildReport({
  commit: process.env.CAPTURE_COMMIT ?? null,
  run: process.env.CAPTURE_RUN ?? null,
  clips,
  sets: SETS.map(({ set, photos: words, files }) => ({ set, photos: words, files: files.map((photo) => photo.file) })),
  watches,
});
report.watchSeconds = WATCH_MS / 1000;
report.compareByKind = compareByKind;
report.animals = animals;
await writeFile(path.join(outDir, 'lost-found-lookalikes.json'), `${JSON.stringify(report, null, 2)}\n`);
await writeFile(path.join(outDir, 'lost-found-lookalikes.md'), `Compare only cats: ${compareByKind ? 'on' : 'off'}.\n\n${animals ? 'Animals: on.\n\n' : ''}${summaryMarkdown(report)}`);
console.log('saved lost-found-lookalikes.json and lost-found-lookalikes.md');

const missing = unmeasured(report);
if (missing.length) {
  console.error(`not measured:\n${missing.join('\n')}`);
  process.exit(1);
}
