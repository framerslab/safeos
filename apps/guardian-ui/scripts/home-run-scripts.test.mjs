// Tests for the scripts that record and check the home page runs.
// Run with: node --test scripts/home-run-scripts.test.mjs (needs ffmpeg).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkFlashFrames, spool } from './home-run-frames.mjs';
import { checkHeldAlert, checkHeldEntry } from './home-run-held.mjs';
import { cssReferences, recordingInputs, verifyBundle } from './home-run-inputs.mjs';
import { heldFrom, lateAnswerSeconds, omittedRuns, recipes, recordAgainOnSlowStart, settingsMoves, slowStartError } from './home-run-list.mjs';
import { barredWording } from './home-wording.cjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const scratch = mkdtempSync(path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'home-run-scripts-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

// A PNG signature and IHDR header: all spool reads of a frame.
function png(width, height) {
  const bytes = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'ascii');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes.toString('base64');
}

function devTools(width, height) {
  const listeners = new Set();
  const data = png(width, height);
  return {
    on: (event, listen) => { if (event === 'Page.screencastFrame') listeners.add(listen); },
    off: (event, listen) => listeners.delete(listen),
    send: async (method) => (method === 'Page.captureScreenshot' ? { data } : {}),
    detach: async () => {},
    frame: (timestamp) => {
      for (const listen of [...listeners]) listen({ data, metadata: { timestamp }, sessionId: 1 });
    },
  };
}

async function record(steps) {
  const view = { width: 8, height: 5, scale: 1, seconds: 7 };
  const directory = mkdtempSync(path.join(scratch, 'spool-'));
  const cdp = devTools(view.width, view.height);
  const started = spool(cdp, directory, view);
  cdp.frame(steps[0]);
  const recording = await started;
  for (const step of steps.slice(1)) {
    if (typeof step === 'number') cdp.frame(step);
    else await recording.capture(step.screenshot);
  }
  return (await recording.stop()).map(({ at }) => at);
}

test('a DevTools frame sampled before a held-page screenshot keeps its place', async () => {
  assert.deepEqual(await record([100, { screenshot: 100.22 }, 100.05]), [100, 100.05, 100.22]);
});

test('a DevTools frame more than 150 ms older than the last DevTools frame fails', async () => {
  await assert.rejects(record([100, 100.3, 100.1]), /Out-of-order DevTools timestamp/);
});

test('the frames between two moments come with their files written, when a frame arrives while they are read', async () => {
  const view = { width: 8, height: 5, scale: 1, seconds: 7 };
  const directory = mkdtempSync(path.join(scratch, 'spool-'));
  const cdp = devTools(view.width, view.height);
  const started = spool(cdp, directory, view);
  cdp.frame(100);
  const recording = await started;
  cdp.frame(100.1);
  await recording.framesBetween(100, 101);
  // A frame sampled in the window comes in after the frames are asked for, before they are given.
  const between = recording.framesBetween(100, 101);
  cdp.frame(100.2);
  for (const { file } of await between) assert.ok(existsSync(file) && readFileSync(file).length === 24, `${file} is not written`);
  await recording.stop();
});

// Grey levels whose linear luminance is 0, 0.07 and 0.158.
const BLACK = 0;
const DIM = 75;
const GREY = 105;

function frames(levels) {
  const size = 96 * 96 * 3;
  const bytes = Buffer.alloc(size * levels.length);
  levels.forEach((level, index) => bytes.fill(level, index * size, (index + 1) * size));
  return bytes;
}

test('four flashes in a second fail when each rise comes in two small steps', () => {
  const levels = [BLACK, ...Array(5).fill([DIM, GREY, BLACK]).flat(), ...Array(15).fill(BLACK)];
  for (const size of ['square', 'wide']) {
    assert.throws(() => checkFlashFrames(frames(levels), size), /More than three luminance flashes/);
  }
});

test('four flashes in a second fail when each step is large', () => {
  const levels = [BLACK, ...Array(5).fill([GREY, BLACK]).flat(), ...Array(15).fill(BLACK)];
  assert.throws(() => checkFlashFrames(frames(levels), 'wide'), /More than three luminance flashes/);
});

test('one flash and a slow fade pass', () => {
  const levels = [BLACK, GREY, BLACK, ...Array(15).fill(BLACK), BLACK, DIM, DIM, GREY, GREY, GREY, DIM, DIM, BLACK];
  assert.doesNotThrow(() => checkFlashFrames(frames(levels), 'wide'));
});

// A list of words as the Settings run shows it: lines 12 CSS px tall, one every
// 32, dark on a light ground. A frame is the 96 rows of one screen, from where
// the list stands at the frame's moment.
const GROUND = 245;
const WORDS = 60;

// Where a list that makes `moves` stands `time` seconds into its run.
function standsAt(moves, time) {
  let top = 0;
  for (const { at, seconds, to } of moves) {
    if (time <= at) break;
    if (time >= at + seconds) top = to;
    else return top + (to - top) * (time - at) / seconds;
  }
  return top;
}

// The page paints sixty times a second and the recording keeps fifteen frames
// of them. `late` is how many paints before its own moment each kept frame was
// made.
function listFrames(moves, { screen, seconds, late }) {
  const edge = 96;
  const row = screen / edge;
  const bytes = Buffer.alloc(edge * edge * 3 * seconds * 15);
  for (let frame = 0; frame < seconds * 15; frame++) {
    const top = standsAt(moves, (4 * frame - late) / 60);
    for (let y = 0; y < edge; y++) {
      const [from, to] = [top + y * row, top + (y + 1) * row];
      let words = 0;
      for (let line = Math.floor((from - 22) / 32); line * 32 + 10 < to; line++) {
        words += Math.max(0, Math.min(to, line * 32 + 22) - Math.max(from, line * 32 + 10));
      }
      const level = Math.round(GROUND + (WORDS - GROUND) * words / row);
      bytes.fill(level, (frame * edge + y) * edge * 3, (frame * edge + y + 1) * edge * 3);
    }
  }
  return bytes;
}

// The square run: a 328 px screen and 845 px of list past it.
test('the Settings run shows a list of words without a flash, wherever its frames fall', () => {
  const { seconds } = recipes.find(({ id }) => id === 'settings');
  const moves = settingsMoves(845, 328);
  for (const late of [0, 1, 2, 3]) {
    assert.doesNotThrow(() => checkFlashFrames(listFrames(moves, { screen: 328, seconds, late }), 'square'),
      `Frames made ${late} paints before their moment`);
  }
});

// A seven second clip at 15 frames a second: camera noise until the alert,
// then a flat alert page, with camera noise again where `camera` says.
function clip(name, camera) {
  const file = path.join(scratch, name + '.mp4');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0xb0b0b0:s=320x200:r=15:d=7',
    '-f', 'lavfi', '-i', "nullsrc=s=320x200:r=15:d=7,geq=lum='random(1)*255':cb=128:cr=128",
    '-filter_complex', `[0][1]overlay=enable='${camera}',format=yuv420p`,
    '-c:v', 'libx264', '-crf', '18', '-g', '15', file]);
  return file;
}

const moments = { motionOverAt: 1, pictureAt: 3.5, seconds: 7 };

test('an alert held for the last 2.5 seconds passes', () => {
  assert.doesNotThrow(() => checkHeldAlert(clip('steady', 'lt(t,3.5)'), moments));
});

test('an alert that gives way to the camera inside the last 2.5 seconds fails', () => {
  assert.throws(() => checkHeldAlert(clip('interrupted', 'lt(t,3.5)+between(t,5,6)'), moments),
    /does not hold the alert still/);
});

// The poster a recording keeps: its frame `at` seconds in, as a picture of its own.
function posterOf(file, at, name) {
  const poster = path.join(scratch, name + '.png');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', at.toFixed(3), '-i', file, '-frames:v', '1', poster]);
  return poster;
}

test('a Lost and Found poster that shows the held entry passes', () => {
  const file = clip('entry', 'lt(t,3.5)');
  assert.doesNotThrow(() => checkHeldEntry(file, posterOf(file, 3.6, 'entry-poster'), { pictureAt: 3.6, seconds: 7 }));
});

test('a Lost and Found poster that shows the camera from before the entry came in fails', () => {
  const file = clip('camera-poster', 'lt(t,3.5)');
  assert.throws(() => checkHeldEntry(file, posterOf(file, 3, 'camera-poster-poster'), { pictureAt: 3.6, seconds: 7 }),
    /is not the entry/);
});

test('the held check runs from a folder whose name has a space', () => {
  const folder = path.join(scratch, 'a folder');
  mkdirSync(folder);
  // The check and the modules it reads its grey bound from.
  for (const name of ['home-run-held.mjs', 'home-run-frames.mjs', 'home-wording.cjs']) {
    copyFileSync(path.join(scripts, name), path.join(folder, name));
  }
  const result = spawnSync(process.execPath, [path.join(folder, 'home-run-held.mjs'), path.join(scratch, 'no-public')],
    { encoding: 'utf8' });
  assert.notEqual(result.status, 0, 'A public folder without runs must fail the check, not skip it');
  assert.match(result.stderr, /no-public/);
});

test('a stylesheet named by @import url() is a recording input', () => {
  assert.deepEqual(cssReferences('@import url("./recorded-layout.css");'), ['./recorded-layout.css']);
  assert.deepEqual(cssReferences("@import url( './a.css' ) screen;"), ['./a.css']);
  assert.deepEqual(cssReferences('@import "./b.css";'), ['./b.css']);
  assert.deepEqual(cssReferences('.mark { background: url(/logo.svg); }'), ['/logo.svg']);
});

test('the Lost and Found run enrols photo 1 alone, plays the sample clip and comes third of four', () => {
  assert.deepEqual(recipes.map(({ id }) => id), ['watching', 'dashboard', 'lost-found', 'settings']);
  assert.deepEqual(omittedRuns.map(({ id }) => id), ['alert']);
  const run = recipes.find(({ id }) => id === 'lost-found');
  assert.equal(run.key, 'Lost and Found');
  assert.equal(run.route, '/monitor/');
  assert.equal(run.clip, 'home/sample-clip.mp4');
  // Photos 2 and 3 are stills from the recording the clip comes from; photo 1 was taken on another day.
  assert.deepEqual(run.photos, ['home/lost-found/photo-1.jpg']);
  const publicDir = path.join(scripts, '..', 'public');
  const photos = JSON.parse(readFileSync(path.join(publicDir, 'home/lost-found/photos.json'), 'utf8')).photos;
  const clip = JSON.parse(readFileSync(path.join(publicDir, 'home/sample-clip.json'), 'utf8'));
  for (const file of run.photos) {
    const photo = photos.find((entry) => entry.file === file);
    assert.ok(photo, 'The run enrols a photo with no record: ' + file);
    assert.notEqual(photo.source.page, clip.sources[0].page, file + ' is cut from the clip’s own recording');
  }
  // The caption keeps two lines at 320 px and one from 1280 px, as the home's checks require.
  assert.equal(run.description, 'The kitten clip compared with a photo from another day, and a possible sighting.');
  assert.ok(run.description.length <= 87, 'The caption is longer than the Watching run’s');
  assert.deepEqual(run.longDescription, [
    '0–2 seconds. Lost and Found holds Toffee’s one saved photo, a kitten lying on a beige carpet.',
    '2–5 seconds. The watch compares the kitten clip, on a grey carpet, with that photo twice a second.',
    '5–9 seconds. A possible sighting asks "Could this be Toffee?" with the camera’s picture beside the saved photo, to check by eye.',
  ]);
  assert.doesNotMatch([run.key, run.description, ...run.longDescription].join(' '), barredWording);
  // The spans follow each other from 0 to the end of the recording.
  const spans = run.longDescription.map((line) => line.match(/^(\d+)–(\d+) seconds\. /)?.slice(1).map(Number));
  assert.ok(spans.every(Boolean), 'Each line starts with its seconds');
  assert.equal(spans[0][0], 0);
  spans.slice(1).forEach(([from], index) => assert.equal(from, spans[index][1]));
  assert.equal(spans.at(-1)[1], run.seconds);
  assert.ok(run.seconds >= 6 && run.seconds <= 9, 'A run lasts 6 to 9 seconds');
});

test('a variant whose camera starts slowly is recorded again, at most twice, and any other failure is not', async () => {
  const slow = () => new Error('lost-found /monitor/ wide-dark 768×548: The camera took 3.90 s to start',
    { cause: Object.assign(new Error('The camera took 3.90 s to start'), { slowStart: true }) });
  const lines = [];
  let tries = 0;
  assert.equal(await recordAgainOnSlowStart(async () => {
    tries += 1;
    if (tries < 3) throw slow();
    return 'recorded';
  }, (line) => lines.push(line)), 'recorded');
  assert.equal(tries, 3);
  assert.equal(lines.length, 2);
  tries = 0;
  await assert.rejects(recordAgainOnSlowStart(async () => {
    tries += 1;
    throw slow();
  }, () => {}), /The camera took 3\.90 s to start/);
  assert.equal(tries, 3, 'A third slow start fails the recording');
  tries = 0;
  await assert.rejects(recordAgainOnSlowStart(async () => {
    tries += 1;
    throw new Error('The possible sighting left the frame');
  }, () => {}), /left the frame/);
  assert.equal(tries, 1, 'Only a slow camera start is recorded again');
});

// Start watching pressed 2.8 s into the run and the live picture at 3.6 s: the camera took 0.8 s.
test('the held entry shows from the first frame of the last unbroken run of frames that show it', () => {
  const recorded = [6.3, 6.4, 6.5, 6.6, 6.7].map((at) => ({ at }));
  // The entry at 6.4 s, the camera again at 6.5 s, the entry from 6.6 s to the end.
  const shows = ({ at }) => at !== 6.3 && at !== 6.5;
  assert.equal(heldFrom(recorded, shows), 6.6);
  assert.equal(heldFrom(recorded, ({ at }) => at !== 6.3), 6.4);
});

test('a late-answer delay is a number of seconds a timer can wait', () => {
  assert.equal(lateAnswerSeconds(undefined), 0);
  assert.equal(lateAnswerSeconds('0'), 0);
  assert.equal(lateAnswerSeconds('0.25'), 0.25);
  assert.equal(lateAnswerSeconds('0.001'), 0.001);
  // 1.005 s is 1005 ms, though 1.005 * 1000 is 1004.9999999999999 in floating point.
  assert.equal(lateAnswerSeconds('1.005'), 1.005);
  assert.equal(lateAnswerSeconds('2147483.647'), 2147483.647);
  // Node runs a timer of less than 1 ms or more than 2147483647 ms after 1 ms, and cuts a fraction
  // of a millisecond off, so the run would not wait as it says.
  for (const text of ['0.0001', '0.0015', '2147483.648', '1e309', '2147484', '-1', 'soon']) {
    assert.throws(() => lateAnswerSeconds(text), /HOME_RUN_LATE_ANSWERS must be/, `${text} is taken`);
  }
});

test('a slow start gives the camera’s time from the press of Start watching, and the press’s time in the run', () => {
  const start = 1_764_300_000.25;
  const error = slowStartError({ start, press: start + 2.8, live: start + 3.6 });
  assert.equal(error.slowStart, true);
  assert.equal(error.message, 'The camera took 0.80 s to start (Start watching pressed at 2.80 s)');
});

test('every script the recorder loads for a run is a recording input', () => {
  // The scripts home-runs.mjs loads, directly or through the run list and the Lost and Found helpers.
  const loaded = new Set();
  const load = (file) => {
    if (loaded.has(file)) return;
    loaded.add(file);
    const code = readFileSync(path.join(scripts, file), 'utf8');
    for (const [, specifier] of code.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = path.relative(scripts, path.resolve(scripts, path.dirname(file), specifier));
      if (!target.startsWith('..')) load(target.split(path.sep).join('/'));
    }
  };
  load('home-runs.mjs');
  for (const file of ['home-run-list.mjs', 'lost-found-walk.mjs', 'lost-found-verdict.mjs']) {
    assert.ok(loaded.has(file), 'The recorder does not load ' + file);
  }
  const prefix = path.relative(path.resolve(scripts, '../../..'), scripts).split(path.sep).join('/') + '/';
  const { inputs } = recordingInputs(recipes.map(({ id }) => id));
  const missing = [...loaded].filter((file) => !Object.hasOwn(inputs, prefix + file));
  assert.deepEqual(missing, [], 'The recorder loads scripts that are not recording inputs: ' + missing.join(', '));
});

// A copy of the committed home folder whose Lost and Found entry says the recorder gave the page `enrolled`.
function homeEnrolling(enrolled) {
  const folder = mkdtempSync(path.join(scratch, 'home-'));
  cpSync(path.join(scripts, '..', 'public', 'home'), path.join(folder, 'home'), { recursive: true });
  const manifestFile = path.join(folder, 'home', 'runs', 'runs.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const run = manifest.runs.find(({ id }) => id === 'lost-found');
  if (enrolled === undefined) delete run.enrolled;
  else run.enrolled = enrolled;
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  return folder;
}

test('the committed Lost and Found run names the photos the recorder gave the page, with their SHA-256', () => {
  const photos = JSON.parse(readFileSync(path.join(scripts, '..', 'public', 'home', 'lost-found', 'photos.json'), 'utf8')).photos;
  const given = (file) => ({ file, sha256: photos.find((photo) => photo.file === file).sha256 });
  const photo1 = given('home/lost-found/photo-1.jpg');
  const photo2 = given('home/lost-found/photo-2.jpg');
  assert.doesNotThrow(() => verifyBundle(homeEnrolling([photo1])));
  // Photo 2 given while the recipe's photos stay photo 1 alone.
  assert.throws(() => verifyBundle(homeEnrolling([photo2])), /enrolled/);
  assert.throws(() => verifyBundle(homeEnrolling([photo1, photo2])), /enrolled/);
  // Photo 1's name with other bytes.
  assert.throws(() => verifyBundle(homeEnrolling([{ ...photo1, sha256: photo2.sha256 }])), /enrolled/);
  assert.throws(() => verifyBundle(homeEnrolling(undefined)), /enrolled/);
});

test('the Lost and Found probe tries every set and writes its result when the browser does not start', () => {
  const out = mkdtempSync(path.join(scratch, 'probe-'));
  const noBrowsers = mkdtempSync(path.join(scratch, 'no-browsers-'));
  const run = 'https://github.com/framerslab/safeos/actions/runs/1';
  const result = spawnSync(process.execPath, [path.join(scripts, 'lost-found-probe.mjs'), 'http://127.0.0.1:9',
    out, path.join(out, 'clip.y4m'), path.join(out, 'clip.wav')], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: noBrowsers, CAPTURE_RUN: run, CAPTURE_COMMIT: 'a'.repeat(40) },
  });
  assert.equal(result.status, 1, result.stderr);
  const { sets } = JSON.parse(readFileSync(path.join(out, 'lost-found-probe.json'), 'utf8'));
  assert.deepEqual(sets.map(({ set }) => set), ['A', 'B']);
  for (const entry of sets) {
    assert.equal(entry.alerted, false);
    assert.equal(typeof entry.failed, 'string');
    // A try that failed is kept in photos.json beside those that alerted, with the run it came from.
    assert.equal(entry.run, run);
    assert.equal(entry.commit, 'a'.repeat(40));
    // The settings were never read, so the alert line is unknown, not left out.
    assert.equal(entry.alertLine, null);
  }
});
