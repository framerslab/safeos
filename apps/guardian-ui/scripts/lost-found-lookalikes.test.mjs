// Tests for the look-alike report (scripts/lost-found-lookalikes-report.mjs):
// how a watch's possible sightings are counted, the totals for each set of
// photos, and the job summary's table; and for the runner's own rules
// (scripts/lost-found-lookalikes-watch.mjs): when a watch counts as measured,
// and that a clip's camera files never outlive it.
// Run with: node --test scripts/lost-found-lookalikes.test.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { barredWording } from './home-wording.cjs';
import { buildReport, failedWatch, readWatchResult, summaryMarkdown, unmeasured } from './lost-found-lookalikes-report.mjs';
import { watchProblem, withCameraFiles } from './lost-found-lookalikes-watch.mjs';

const scratch = mkdtempSync(path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'lookalike-camera-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const KITTEN = { id: 'T1', role: 'true', name: 'the kitten', seconds: 28.2, licence: 'CC0 1.0' };
const STUDIO = { id: 'L1', role: 'look-alike', name: 'another champagne Burmese', seconds: 36, licence: 'CC BY-SA 3.0' };
const DOGS = { id: 'L5', role: 'look-alike', name: 'two dogs', seconds: 18, licence: 'CC BY 2.0' };

const LIVE = 1_000;
const WATCH_MS = 85_000;
const parts = (colour, mainColours, edges, size) => ({ colour, mainColours, edges, size });
const sighting = (at, repeats = 0, details = parts(80, 80, 80, 80)) => ({ id: `s${at}`, at, repeats, ...details });
const watch = (clip, set, sightings, saved = []) => readWatchResult({
  clip, set, liveAt: LIVE, watchMs: WATCH_MS, alertLine: 70, saveLine: 50, saved, sightings,
});

test('a watch counts one possible sighting for each entry it kept, as the watch counts them', () => {
  // Three entries: one run that alerted again three times, a second run, and
  // one kept after the watch ended. Counting the repeats would give 5; counting
  // the late entry would give 3.
  const result = watch(KITTEN, 'B', [sighting(LIVE + 100, 3), sighting(LIVE + 49_000), sighting(LIVE + WATCH_MS + 2_000)]);
  assert.equal(result.sightings, 2);
  assert.deepEqual(result.sightingSeconds, [0.1, 49]);
  assert.equal(result.firstSightingSeconds, 0.1);
  assert.equal(result.repeats, 3);
});

test('the parts shown are those of the first possible sighting, whatever order the entries were read in', () => {
  const result = watch(KITTEN, 'B', [
    sighting(LIVE + 30_000, 0, parts(60, 61, 62, 63)),
    sighting(LIVE + 400, 0, parts(84, 92, 95, 95)),
  ]);
  assert.deepEqual(result.firstParts, parts(84, 92, 95, 95));
  assert.equal(result.firstSightingSeconds, 0.4);
});

test('a watch with no possible sighting reads 0, with no first time and no parts', () => {
  const result = watch(STUDIO, 'A', []);
  assert.equal(result.sightings, 0);
  assert.equal(result.firstSightingSeconds, null);
  assert.equal(result.firstParts, null);
  assert.deepEqual(result.sightingSeconds, []);
});

test('plays are the seconds watched over the clip\'s length, to one place', () => {
  assert.equal(watch(KITTEN, 'B', []).plays, 3);
  assert.equal(watch(STUDIO, 'B', []).plays, 2.4);
  assert.equal(watch(KITTEN, 'B', []).watchedSeconds, 85);
});

test('frames the watch saved are counted, and those at or over the alert line', () => {
  const saved = [
    { id: 'f1', at: LIVE + 500, score: 72, alerted: true },
    { id: 'f2', at: LIVE + 900, score: 55, alerted: false },
    { id: 'f3', at: LIVE + WATCH_MS + 500, score: 90, alerted: true },
  ];
  const result = watch(KITTEN, 'A', [], saved);
  assert.equal(result.framesSaved, 2);
  assert.equal(result.framesOverLine, 1);
});

test('totals for each set count the true clips raised and the look-alikes\' possible sightings apart', () => {
  const report = buildReport({
    commit: 'abc1234',
    run: null,
    clips: [KITTEN, STUDIO, DOGS],
    watches: [
      watch(KITTEN, 'A', [sighting(LIVE + 100)]),
      watch(STUDIO, 'A', [sighting(LIVE + 5_000), sighting(LIVE + 60_000)]),
      watch(DOGS, 'A', []),
      watch(KITTEN, 'B', []),
      watch(STUDIO, 'B', [sighting(LIVE + 5_000)]),
      failedWatch({ clip: DOGS, set: 'B', reason: 'the camera did not start' }),
    ],
  });
  const [a, b] = report.totals;
  // The kitten's own sighting is never a false one: counting it would give 3.
  assert.deepEqual(a, {
    set: 'A', trueClips: 1, trueClipsRaised: 1, lookalikeClips: 2, lookalikeClipsRaised: 1, lookalikeSightings: 2, notMeasured: 0,
  });
  // A watch that failed is not measured and counts for nothing.
  assert.deepEqual(b, {
    set: 'B', trueClips: 1, trueClipsRaised: 0, lookalikeClips: 1, lookalikeClipsRaised: 1, lookalikeSightings: 1, notMeasured: 1,
  });
  assert.deepEqual(unmeasured(report), ['L5, set B: the camera did not start']);
});

test('the summary has a row for every clip in every set, numbers only, in words the site allows', () => {
  const report = buildReport({
    commit: 'abc1234',
    run: 'https://github.com/framerslab/safeos/actions/runs/1',
    clips: [KITTEN, STUDIO, DOGS],
    watches: [
      watch(KITTEN, 'B', [sighting(LIVE + 100, 2, parts(84, 92, 95, 95))]),
      watch(STUDIO, 'B', []),
      failedWatch({ clip: DOGS, set: 'B', reason: 'the camera did not start' }),
    ],
  });
  const summary = summaryMarkdown(report);
  const rows = summary.split('\n').filter((line) => /^\| (T|L)\d /.test(line));
  assert.equal(rows.length, 3);
  assert.match(rows[0], /^\| T1 the kitten \| true \| 85 \| 3 \| 1 \| 0\.1 \| colour 84, main colours 92, edges 95, size 95 \| 0 \|$/);
  assert.match(rows[1], /^\| L1 another champagne Burmese \| look-alike \| 85 \| 2\.4 \| 0 \| none \| none \| 0 \|$/);
  assert.match(rows[2], /^\| L5 two dogs \| look-alike \| not measured: the camera did not start \|/);
  assert.match(summary, /abc1234/);
  assert.doesNotMatch(summary, barredWording);
});

test('a watch whose camera was live at every read and that saved every alert is measured', () => {
  const phases = [{ seconds: 2, phase: 'live' }, { seconds: 4, phase: 'live' }, { seconds: 88, phase: 'live' }];
  assert.equal(watchProblem({ phases, warnings: ['[Other] a warning of another part'] }), null);
});

test('a watch whose camera paused or stopped at any read during it is not measured, even when it came back', () => {
  // Paused at 30 s and live again at 32 s: read only at the end, this watch looks whole.
  const paused = [{ seconds: 2, phase: 'live' }, { seconds: 30, phase: 'paused' }, { seconds: 32, phase: 'live' }, { seconds: 88, phase: 'live' }];
  assert.match(watchProblem({ phases: paused, warnings: [] }), /^the camera was paused 30 s into the watch$/);
  const stopped = [{ seconds: 2, phase: 'stopped' }];
  assert.match(watchProblem({ phases: stopped, warnings: [] }), /^the camera stopped 2 s into the watch \(the frame shows stopped\)$/);
});

test('a watch that could not save an alert is not measured, since a sighting held in memory alone is not read', () => {
  const phases = [{ seconds: 2, phase: 'live' }];
  const warnings = ['[Monitoring] Could not save alert history: QuotaExceededError'];
  assert.match(watchProblem({ phases, warnings }), /^the watch could not save an alert: \[Monitoring\] Could not save alert history: QuotaExceededError$/);
});

test('a clip\'s camera files are deleted after its watches, and when making them fails half way', async () => {
  const files = { video: path.join(scratch, 'L1.y4m'), audio: path.join(scratch, 'L1.wav') };
  // The picture is made, then the sound fails: the failure is passed on and no file is left.
  await assert.rejects(
    withCameraFiles(files, async () => {
      writeFileSync(files.video, 'frames');
      throw new Error('ffmpeg ended with 1');
    }, async () => 'not reached'),
    /ffmpeg ended with 1/,
  );
  assert.equal(existsSync(files.video), false);
  assert.equal(existsSync(files.audio), false);

  // Made in full: the watches see both files, and neither is left after them.
  const seen = await withCameraFiles(files, async () => {
    writeFileSync(files.video, 'frames');
    writeFileSync(files.audio, 'sound');
  }, async (made) => existsSync(made.video) && existsSync(made.audio));
  assert.equal(seen, true);
  assert.equal(existsSync(files.video), false);
  assert.equal(existsSync(files.audio), false);
});


test('an opted-in watch with a failed model read is unmeasured even with live video', () => {
  const phases = [{ seconds: 2, phase: 'live' }, { seconds: 88, phase: 'live' }];
  const warnings = ['[Lost and Found] Comparison paused after a model read failed.'];
  assert.match(watchProblem({ phases, warnings }), /comparison paused/i);
});
