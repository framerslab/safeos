// Lost and Found on a phone: the watch, run in Chrome for Android on an Android
// emulator, alerts on the home page's sample clip and sounds its alert.
//
//   node scripts/lost-found-phone.mjs <base-url> <out-dir> <clip.y4m> <clip.wav>
//
// The Phone workflow (.github/workflows/phone.yml) runs it with the emulator
// started and the built site served on the runner. The phone reaches the site
// through `adb reverse`, so the page is on localhost, a secure origin where the
// camera may start. Chrome's fake camera and microphone read the clip, pushed to
// the phone. The walk is the probe's (scripts/lost-found-probe.mjs): a finished
// setup is seeded, "Toffee" is enrolled through /lost-found/ with the example's
// three photos, the watch starts and what it kept is read every 2 s for 85 s.
// The page counts each sound it starts (an audio element's play, or a Web Audio
// source's start) from the moment the watch is live.
//
// It passes when the watch raised a possible sighting and a sound started after
// it went live, with the camera still live at the end. The phone's screen is
// recorded for the whole watch; the recording, a picture of the page at the end
// and lost-found-phone.json (the phone, its Android and Chrome versions, the
// result) go to <out-dir>. It exits 1 otherwise, with the same files.
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _android as android } from 'playwright';
import { judgeWatch } from './lost-found-verdict.mjs';
import { enrol, readWatch, seededContext, startWatch, watchPhase } from './lost-found-walk.mjs';

const [baseUrl, outDir, videoFile, audioFile] = process.argv.slice(2);
if (!baseUrl || !outDir || !videoFile || !audioFile) {
  console.error('usage: lost-found-phone.mjs <base-url> <out-dir> <clip.y4m> <clip.wav>');
  process.exit(2);
}

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(APP_ROOT, 'public');
const NAME = 'Toffee';
const WATCH_MS = 85_000;
const READ_EVERY_MS = 2_000;
const SETTLE_MS = 3_000;
const ON_PHONE = { video: '/data/local/tmp/sample-clip.y4m', audio: '/data/local/tmp/sample-clip.wav', screen: '/sdcard/lost-found-phone.mp4' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();

await mkdir(outDir, { recursive: true });
const record = JSON.parse(await readFile(path.join(PUBLIC, 'home', 'lost-found', 'photos.json'), 'utf8'));
const photos = record.photos.map((photo) => path.join(PUBLIC, photo.file));

const result = { run: process.env.CAPTURE_RUN ?? null, commit: process.env.CAPTURE_COMMIT ?? null };
let context;
let page;
let screen;
try {
  const [device] = await android.devices();
  if (!device) throw new Error('no Android device answered adb');
  result.phone = {
    model: device.model(),
    android: (await device.shell('getprop ro.build.version.release')).toString().trim(),
    sdk: (await device.shell('getprop ro.build.version.sdk')).toString().trim(),
    chrome: (await device.shell('dumpsys package com.android.chrome')).toString().match(/versionName=(\S+)/)?.[1] ?? null,
  };
  console.log(`phone: ${JSON.stringify(result.phone)}`);

  adb('push', path.resolve(videoFile), ON_PHONE.video);
  adb('push', path.resolve(audioFile), ON_PHONE.audio);
  const port = new URL(baseUrl).port;
  adb('reverse', `tcp:${port}`, `tcp:${port}`);

  // Android 13 asks whether Chrome may post notifications on its first start, and
  // that prompt covered the page for the whole recording (run 46831639971).
  try { adb('shell', 'pm', 'grant', 'com.android.chrome', 'android.permission.POST_NOTIFICATIONS'); } catch (err) { console.log(`phone: notification grant refused: ${err.message}`); }

  context = await device.launchBrowser({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${ON_PHONE.video}`,
      `--use-file-for-fake-audio-capture=${ON_PHONE.audio}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  // The fake UI flag answers the camera prompt too; a grant Chrome on the phone refuses is logged.
  await context.grantPermissions(['camera', 'microphone'], { origin: baseUrl }).catch((err) => console.log(`phone: no permission grant: ${err.message}`));
  // The walk seeds a context it makes from a browser; on the phone Chrome gives
  // one context, so the walk is handed that one to seed.
  await seededContext({ newContext: async () => context }, { colorScheme: 'dark' });
  await context.addInitScript(() => {
    window.__soundsStarted = [];
    const note = (kind) => window.__soundsStarted.push({ kind, at: Date.now() });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { note('audio element'); return play.call(this); };
    if (window.AudioScheduledSourceNode) {
      const start = AudioScheduledSourceNode.prototype.start;
      AudioScheduledSourceNode.prototype.start = function (...args) { note('web audio'); return start.apply(this, args); };
    }
  });
  // Chrome on the phone opens with a tab of its own; Playwright's newPage fails on
  // Chrome for Android here (run 46830891827: "Cannot read properties of undefined
  // (reading '_page')"), so the walk uses that tab.
  page = context.pages()[0] ?? await context.waitForEvent('page', { timeout: 30_000 });

  await enrol(page, baseUrl, { name: NAME, photos });
  console.log(`enrolled ${NAME} with ${photos.length} photos`);
  screen = spawn('adb', ['shell', 'screenrecord', '--time-limit', '150', ON_PHONE.screen], { stdio: 'ignore' });
  const liveAt = await startWatch(page);
  // What the watch keeps is stamped by the phone's clock; the moment it went live
  // is read on that clock too (the runner's differed by seconds in run 46831639971).
  const phoneLiveAt = await page.evaluate((elapsed) => Date.now() - elapsed, Date.now() - liveAt);
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-lost-found') || '{}').state?.settings ?? null);
  if (!settings) throw new Error('the phone holds no Lost and Found settings');
  result.alertLine = settings.minConfidenceForAlert;

  let watch = { saved: [], sightings: [] };
  while (Date.now() - liveAt < WATCH_MS) {
    await sleep(READ_EVERY_MS);
    watch = await readWatch(page);
  }
  await sleep(SETTLE_MS);
  watch = await readWatch(page);
  result.phase = await watchPhase(page);
  const verdict = judgeWatch({ ...watch, liveAt: phoneLiveAt, watchMs: WATCH_MS, alertLine: result.alertLine });
  const sounds = await page.evaluate(() => window.__soundsStarted);
  result.sounds = sounds.filter(({ at }) => at >= phoneLiveAt).length;
  result.sightings = verdict.sightings.length;
  result.saved = verdict.saved.length;
  result.alerted = verdict.alerted;
  result.firstAlertSeconds = verdict.firstAlert ? Math.round((verdict.firstAlert.at - phoneLiveAt) / 100) / 10 : null;
  console.log(`watch: ${result.saved} frames saved, ${result.sightings} sightings, alerted ${result.alerted}, `
    + `first alert ${result.firstAlertSeconds ?? 'none'} s, ${result.sounds} sounds started, camera ${result.phase} at the end`);
  if (result.phase !== 'live') throw new Error(`the camera was ${result.phase} at the end of the watch`);
  if (!result.alerted) throw new Error(`no possible sighting in ${WATCH_MS / 1000} s`);
  if (!result.sounds) throw new Error('the watch raised a sighting and started no sound');
  result.passed = true;
} catch (err) {
  result.passed = false;
  result.failed = err.message;
  console.error(`phone: failed: ${err.message}`);
} finally {
  if (page) await page.screenshot({ path: path.join(outDir, 'lost-found-phone.png') }).catch(() => {});
  if (screen) {
    // screenrecord finishes its file when it is interrupted on the phone.
    try { adb('shell', 'pkill', '-INT', 'screenrecord'); } catch { /* it ended at its time limit */ }
    await sleep(3_000);
    screen.kill();
    try { adb('pull', ON_PHONE.screen, path.join(outDir, 'lost-found-phone.mp4')); } catch (err) { console.error(`phone: no screen recording: ${err.message}`); }
  }
  if (context) await context.close().catch(() => {});
}
await writeFile(path.join(outDir, 'lost-found-phone.json'), `${JSON.stringify(result, null, 2)}\n`);
process.exit(result.passed ? 0 : 1);
