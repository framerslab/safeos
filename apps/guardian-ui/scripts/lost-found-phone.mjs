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
// Chrome starts once Android has finished its first boot. The emulator counts
// as booted well before that: Android posts BOOT_COMPLETED to the apps 23 to 40 s
// later, its delivery takes another 17 to 26 s and stops the apps whose parts it
// changes, and the phone's one-minute load stays above 15 for over a minute
// more. A watch started in that work read the boot, not the page: reads of the
// page stalled for up to 47 s, and in one run Chrome itself ended about 140 s
// after it started. So the walk first waits, for 240 s at most, until BOOT_COMPLETED has
// been posted, every broadcast queue is idle and the load is under 8, and keeps
// what it waited for in the result.
//
// It passes when the watch raised a possible sighting and a sound started after
// it went live, with the camera still live at the end. The phone's screen is
// recorded for the whole watch; once the watch keeps a sighting, its card is
// scrolled into view, so the recording shows the sighting with its picture.
// Chrome's own install message is turned down as the page loads (the walk
// cancels beforeinstallprompt), so it does not cover the page. The recording, a
// picture of the page at the end and lost-found-phone.json (the phone, its
// Android and Chrome versions, the result) go to <out-dir>. It exits 1
// otherwise, with the same files.
//
// The run also keeps the phone's own record of the watch in <out-dir>, so a run
// that ends early says why:
//   logcat.txt            the phone's whole log from before Chrome starts
//   logcat-chrome.txt     its lines about Chrome, ended processes and low memory
//   chrome-exit-info.txt  Android's reasons for each Chrome process that ended
//   meminfo-*.txt         Android's memory report for Chrome at the start, the
//                         middle and the end of the watch
//   kernel-log.txt        the kernel's log, where the phone lets it be read
//   phone-screen.png      the phone's screen at the end, as its display shows it
// and lost-found-phone.json holds a memory reading every 5 s, taken on its own
// timer so a page slow to answer a read does not thin them out: what the phone
// has free, its load, each Chrome process's resident memory and swap, and the
// page's script heap and element counts. When the walk fails, it records
// whether Chrome's browser process is the one that started the watch, so a
// lost connection is told apart from a Chrome that ended.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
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
const CHROME = 'com.android.chrome';
// The watch's length; WATCH_SECONDS sets a longer one, to read its memory over time.
const WATCH_MS = (Number(process.env.WATCH_SECONDS) || 85) * 1000;
const READ_EVERY_MS = 2_000;
const SETTLE_MS = 3_000;
const MEMORY_EVERY_MS = 5_000;
// The wait for the phone's first boot to end: its limit, and the one-minute load it waits for.
const BOOT_WAIT_MS = 240_000;
const SETTLED_LOAD = 8;
const ON_PHONE = { video: '/data/local/tmp/sample-clip.y4m', audio: '/data/local/tmp/sample-clip.wav', screen: '/sdcard/lost-found-phone.mp4' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms) => Math.round(ms / 100) / 10;
const mb = (kb) => (Number.isFinite(kb) ? Math.round(kb / 1024) : null);
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const run = promisify(execFile);

/** An adb command that cannot hold the walk: its output, or null with the reason logged. */
async function adbOut(args, { ms = 15_000, encoding = 'utf8' } = {}) {
  try {
    return (await run('adb', args, { encoding, timeout: ms, maxBuffer: 256 * 1024 * 1024 })).stdout;
  } catch (err) {
    console.log(`phone: adb ${args.slice(0, 3).join(' ')} gave nothing: ${String(err.message).split('\n')[0]}`);
    return null;
  }
}

/** The promise's value, or undefined once `ms` have passed; a late failure is dropped. */
const within = (promise, ms) => Promise.race([promise.catch(() => undefined), sleep(ms).then(() => undefined)]);

/**
 * The phone's memory at one moment: what the kernel counts free and available,
 * the share of the last 10 s its tasks stalled waiting for memory (where the
 * shell may read it), its load, and each
 * Chrome process's resident memory, split into its own pages, file pages and
 * shared pages, with what it has in swap.
 */
async function phoneMemory() {
  const out = await adbOut(['shell', 'cat /proc/meminfo; echo ==; cat /proc/pressure/memory; echo ==; ps -A -o PID,NAME; echo ==; cat /proc/loadavg']);
  if (!out) return null;
  const [meminfo = '', pressure = '', ps = '', loadavg = ''] = out.split(/^==\r?$/m);
  const kb = (name) => Number(meminfo.match(new RegExp(`^${name}:\\s+(\\d+) kB`, 'm'))?.[1] ?? NaN);
  const stalled = (kind) => Number(pressure.match(new RegExp(`^${kind} avg10=([\\d.]+)`, 'm'))?.[1] ?? NaN);
  const chrome = ps.split(/\r?\n/).map((line) => line.trim().match(/^(\d+)\s+(\S+)$/)).filter((found) => found && found[2].startsWith(CHROME))
    .map(([, pid, name]) => ({ pid: Number(pid), name: name === CHROME ? 'browser' : name.slice(CHROME.length + 1).split(':')[0] }));
  const reading = {
    load: Number(loadavg.trim().split(/\s+/)[0]),
    availableMb: mb(kb('MemAvailable')),
    freeMb: mb(kb('MemFree')),
    swapFreeMb: mb(kb('SwapFree')),
    stalledSome: stalled('some'),
    stalledFull: stalled('full'),
    processes: [],
  };
  if (chrome.length === 0) return reading;
  const status = await adbOut(['shell', `for p in ${chrome.map(({ pid }) => pid).join(' ')}; do echo "== $p"; grep -E "^(VmRSS|RssAnon|RssFile|RssShmem|VmSwap):" /proc/$p/status; done`]);
  // A failed read of their memory keeps the processes ps found, with no memory, so it is not taken for no Chrome.
  if (status === null) {
    reading.processMemoryUnread = true;
    reading.processes = chrome.map((entry) => ({ ...entry, residentMb: null, ownMb: null, fileMb: null, sharedMb: null, swapMb: null }));
    return reading;
  }
  for (const block of status.split(/^== /m).slice(1)) {
    const pid = Number(block.match(/^(\d+)/)?.[1]);
    const field = (name) => mb(Number(block.match(new RegExp(`^${name}:\\s+(\\d+) kB`, 'm'))?.[1] ?? NaN));
    const owner = chrome.find((entry) => entry.pid === pid);
    if (owner && field('VmRSS') !== null) {
      reading.processes.push({ ...owner, residentMb: field('VmRSS'), ownMb: field('RssAnon'), fileMb: field('RssFile'), sharedMb: field('RssShmem'), swapMb: field('VmSwap') });
    }
  }
  return reading;
}

/** Chrome's processes on the phone now: each one's pid and name. */
async function chromeProcesses() {
  const out = await adbOut(['shell', 'ps -A -o PID,NAME']);
  if (out === null) return null;
  return out.split(/\r?\n/).map((line) => line.trim().match(/^(\d+)\s+(\S+)$/)).filter((found) => found && found[2].startsWith(CHROME))
    .map(([, pid, name]) => ({ pid: Number(pid), name }));
}

/**
 * Waits, for BOOT_WAIT_MS at most, until Android has posted BOOT_COMPLETED to the
 * apps, its broadcast queues are idle and the phone's one-minute load is under
 * SETTLED_LOAD; it never fails the walk, and says what it saw.
 */
async function waitForBoot() {
  const began = Date.now();
  const left = () => BOOT_WAIT_MS - (Date.now() - began);
  const load = async () => Number((await adbOut(['shell', 'cat /proc/loadavg']))?.trim().split(/\s+/)[0] ?? NaN);
  // The events log names each user broadcast as it is sent; the pattern leaves out LOCKED_BOOT_COMPLETED, which comes first.
  let posted = false;
  while (!posted && left() > 0) {
    posted = /action\.BOOT_COMPLETED\b/.test((await adbOut(['shell', "logcat -d -b events | grep -m 1 'action[.]BOOT_COMPLETED'; true"])) ?? '');
    if (!posted) await sleep(2_000);
  }
  // Android's own last line, "All broadcast queues are idle!" once they are.
  let idle = 'not asked';
  if (posted && left() > 0) idle = (await adbOut(['shell', 'am wait-for-broadcast-idle'], { ms: Math.max(1_000, left()) }))?.trim().split(/\r?\n/).pop() || 'no answer';
  // Settled only on Android's own answer that the queues are idle: a failed or timed-out wait is not idle.
  const queuesIdle = /All broadcast queues are idle/.test(idle);
  let now = await load();
  let told = Date.now();
  while (!(now < SETTLED_LOAD) && left() > 0) {
    if (Date.now() - told >= 30_000) {
      console.log(`phone: load ${now}, ${seconds(Date.now() - began)} s after it booted`);
      told = Date.now();
    }
    await sleep(5_000);
    now = await load();
  }
  const boot = {
    waitedSeconds: seconds(Date.now() - began),
    bootCompletedPosted: posted,
    broadcastQueues: idle,
    broadcastQueuesIdle: queuesIdle,
    load: Number.isFinite(now) ? now : null,
    settled: posted && queuesIdle && now < SETTLED_LOAD,
  };
  console.log(`phone: waited ${boot.waitedSeconds} s for the boot to end: BOOT_COMPLETED ${posted ? 'posted' : 'not seen'}, `
    + `broadcast queues: ${idle}, load ${boot.load ?? '?'}${boot.settled ? '' : `; Chrome starts anyway after ${BOOT_WAIT_MS / 1000} s`}`);
  return boot;
}

await mkdir(outDir, { recursive: true });
const record = JSON.parse(await readFile(path.join(PUBLIC, 'home', 'lost-found', 'photos.json'), 'utf8'));
const photos = record.photos.map((photo) => path.join(PUBLIC, photo.file));

const result = { run: process.env.CAPTURE_RUN ?? null, commit: process.env.CAPTURE_COMMIT ?? null };
let context;
let page;
let screen;
let logcat;
let liveAt = null;
let browserPid = null;
let sampling = null;
const reports = [];
const since = () => (liveAt === null ? 'before the watch' : `${seconds(Date.now() - liveAt)} s into the watch`);
try {
  const [device] = await android.devices();
  if (!device) throw new Error('no Android device answered adb');
  // Playwright closes its hold on the phone when its own adb polling fails, and
  // every page with it.
  device.on('close', () => console.log(`phone: Playwright's connection to the phone closed, ${since()}`));
  result.phone = {
    model: device.model(),
    android: (await device.shell('getprop ro.build.version.release')).toString().trim(),
    sdk: (await device.shell('getprop ro.build.version.sdk')).toString().trim(),
    chrome: (await device.shell(`dumpsys package ${CHROME}`)).toString().match(/versionName=(\S+)/)?.[1] ?? null,
    memoryMb: mb(Number((await device.shell('cat /proc/meminfo')).toString().match(/^MemTotal:\s+(\d+) kB/m)?.[1] ?? NaN)),
  };
  console.log(`phone: ${JSON.stringify(result.phone)}`);

  adb('push', path.resolve(videoFile), ON_PHONE.video);
  adb('push', path.resolve(audioFile), ON_PHONE.audio);
  const port = new URL(baseUrl).port;
  adb('reverse', `tcp:${port}`, `tcp:${port}`);

  // Android 13 asks whether Chrome may post notifications on its first start, and
  // that prompt covered the page for the whole recording (run 46831639971).
  try { adb('shell', 'pm', 'grant', CHROME, 'android.permission.POST_NOTIFICATIONS'); } catch (err) { console.log(`phone: notification grant refused: ${err.message}`); }

  // Chrome starts once the phone's first boot has ended (see the top of this file).
  result.boot = await waitForBoot();

  // The phone's log from here on, every buffer it lets the shell read.
  await adbOut(['logcat', '-b', 'all', '-c']);
  const logFile = openSync(path.join(outDir, 'logcat.txt'), 'w');
  logcat = spawn('adb', ['logcat', '-b', 'all', '-v', 'threadtime'], { stdio: ['ignore', logFile, 'ignore'] });
  closeSync(logFile);

  context = await device.launchBrowser({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${ON_PHONE.video}`,
      `--use-file-for-fake-audio-capture=${ON_PHONE.audio}`,
      '--autoplay-policy=no-user-gesture-required',
      // The page's script heap is reported to the byte, not in coarse steps.
      '--enable-precise-memory-info',
    ],
  });
  context.on('close', () => console.log(`phone: Chrome's connection closed, ${since()}`));
  // The fake UI flag answers the camera prompt too; a grant Chrome on the phone refuses is logged.
  await context.grantPermissions(['camera', 'microphone'], { origin: baseUrl }).catch((err) => console.log(`phone: no permission grant: ${err.message}`));
  // The walk seeds a context it makes from a browser; on the phone Chrome gives
  // one context, so the walk is handed that one to seed.
  await seededContext({ newContext: async () => context }, { colorScheme: 'dark' });
  await context.addInitScript(() => {
    // Chrome for Android shows its own install message over the bottom of an
    // installable page unless the page cancels beforeinstallprompt; a person
    // would close it, and the recording should show the page.
    window.addEventListener('beforeinstallprompt', (event) => event.preventDefault());
    // The moment the watch's frame first shows the live picture, on the phone's
    // own clock, which stamps what the watch keeps. Read from the runner, it came
    // late by as long as the page took to answer, and an alert raised in that
    // time read as one raised before the watch went live.
    window.__liveAt = null;
    new MutationObserver((changes, observer) => {
      if (window.__liveAt === null && document.querySelector('.watch-frame[data-phase="live"]')) {
        window.__liveAt = Date.now();
        observer.disconnect();
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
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
  page.on('crash', () => console.log(`phone: the page's process ended, ${since()}`));
  page.on('close', () => console.log(`phone: the page closed, ${since()}`));
  page.on('pageerror', (err) => console.log(`phone: page error, ${since()}: ${String(err.message).slice(0, 300)}`));
  // Chrome's own counts for the page (script heap, elements, listeners, audio nodes), where it gives them.
  const counters = await context.newCDPSession(page).then(async (session) => { await session.send('Performance.enable'); return session; })
    .catch((err) => { console.log(`phone: no page counters: ${String(err.message).split('\n')[0]}`); return null; });

  await enrol(page, baseUrl, { name: NAME, photos });
  console.log(`enrolled ${NAME} with ${photos.length} photos`);
  // screenrecord stops at 180 s at most.
  screen = spawn('adb', ['shell', 'screenrecord', '--time-limit', String(Math.min(180, WATCH_MS / 1000 + 65)), ON_PHONE.screen], { stdio: 'ignore' });
  liveAt = await startWatch(page);
  // What the watch keeps is stamped by the phone's clock; the moment it went live
  // is the page's own record of it, on that clock.
  const phoneLiveAt = await page.evaluate(() => window.__liveAt);
  if (!phoneLiveAt) throw new Error('the page kept no moment the watch went live');
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-lost-found') || '{}').state?.settings ?? null);
  if (!settings) throw new Error('the phone holds no Lost and Found settings');
  result.alertLine = settings.minConfidenceForAlert;
  console.log(`phone: the watch is live; the page went live at ${new Date(phoneLiveAt).toISOString()} by the phone's clock`);

  /** Android's memory report for Chrome's processes, kept as a file; it is not waited for. */
  const report = (label) => reports.push(adbOut(['shell', 'dumpsys', 'meminfo', CHROME], { ms: 45_000 })
    .then((out) => (out ? writeFile(path.join(outDir, `meminfo-${label}.txt`), out) : null)));

  /** One memory reading of the phone and the page, logged and kept in the result. */
  result.memory = [];
  const readMemory = async () => {
    const at = seconds(Date.now() - liveAt);
    const phone = await phoneMemory();
    const pageHeap = await within(page.evaluate(() => ({
      heapUsedMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
      heapTotalMb: performance.memory ? Math.round(performance.memory.totalJSHeapSize / 1048576) : null,
      heapLimitMb: performance.memory ? Math.round(performance.memory.jsHeapSizeLimit / 1048576) : null,
      elements: document.getElementsByTagName('*').length,
      canvases: document.getElementsByTagName('canvas').length,
      pictures: document.images.length,
      soundsStarted: window.__soundsStarted?.length ?? null,
    })), 5_000);
    const counted = counters ? await within(counters.send('Performance.getMetrics'), 5_000) : undefined;
    const count = (name) => counted?.metrics?.find((metric) => metric.name === name)?.value ?? null;
    const reading = {
      at,
      ...phone,
      page: pageHeap ?? null,
      counters: counted ? { nodes: count('Nodes'), listeners: count('JSEventListeners'), audioHandlers: count('AudioHandlers'), documents: count('Documents'), resources: count('Resources'), layoutObjects: count('LayoutObjects') } : null,
    };
    result.memory.push(reading);
    browserPid ??= phone?.processes?.find((entry) => entry.name === 'browser')?.pid ?? null;
    const processes = (phone?.processes ?? []).map((entry) => `${entry.name} ${entry.pid} ${entry.residentMb ?? '?'} MB (own ${entry.ownMb ?? '?'}, shared ${entry.sharedMb ?? '?'}, swap ${entry.swapMb ?? '?'})`).join(', ')
      + (phone?.processMemoryUnread ? ' (their memory could not be read)' : '');
    console.log(`memory at ${at} s: phone load ${phone?.load ?? '?'}, available ${phone?.availableMb ?? '?'} MB, free ${phone?.freeMb ?? '?'} MB, swap free ${phone?.swapFreeMb ?? '?'} MB; `
      + `${processes || 'no Chrome process'}; `
      + (pageHeap ? `page heap ${pageHeap.heapUsedMb} of ${pageHeap.heapTotalMb} MB, ${pageHeap.elements} elements, ${pageHeap.soundsStarted} sounds started` : 'the page gave no heap reading in 5 s')
      + (reading.counters ? `, ${reading.counters.audioHandlers} audio nodes, ${reading.counters.listeners} listeners` : ''));
  };

  /** A read of what the watch kept, with a line when the page is slow to answer. */
  result.slowestReadSeconds = 0;
  // A read the page never answers fails the walk after READ_DEADLINE_MS, so the
  // failure path still writes the result and the phone's record.
  const READ_DEADLINE_MS = 90_000;
  const timedRead = async () => {
    const began = Date.now();
    const waiting = setInterval(() => console.log(`phone: the page has not answered a read for ${seconds(Date.now() - began)} s, ${since()}`), 5_000);
    const read = readWatch(page);
    read.catch(() => {});
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`the page did not answer a read in ${READ_DEADLINE_MS / 1000} s`)), READ_DEADLINE_MS);
    });
    try {
      return await Promise.race([read, deadline]);
    } finally {
      clearTimeout(timer);
      clearInterval(waiting);
      result.slowestReadSeconds = Math.max(result.slowestReadSeconds, seconds(Date.now() - began));
    }
  };

  /**
   * The sighting's card, with the camera's picture beside the pet's photo,
   * brought into view where the page shows it; a person on a small screen
   * scrolls to it. It never holds the walk.
   */
  const sightingCard = page.locator('.alert-card[data-kind="sighting"]').first();
  const showSighting = async () => {
    const shown = await within(sightingCard.evaluate((card) => {
      const box = card.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) card.scrollIntoView({ block: 'center' });
      return true;
    }, null, { timeout: 2_000 }), 4_000);
    if (shown && result.sightingInViewAt === undefined) {
      result.sightingInViewAt = seconds(Date.now() - liveAt);
      console.log(`phone: the sighting's card is in view, ${since()}`);
    }
  };

  // Memory is read on its own timer, so a page slow to answer a read does not thin it out.
  sampling = { on: true, done: null };
  sampling.done = (async () => {
    while (sampling.on) {
      await readMemory();
      if (sampling.on) await sleep(MEMORY_EVERY_MS);
    }
  })();

  report('start');
  let watch = { saved: [], sightings: [] };
  let reads = 0;
  let reportedMiddle = false;
  while (Date.now() - liveAt < WATCH_MS) {
    await sleep(READ_EVERY_MS);
    watch = await timedRead();
    reads += 1;
    await showSighting();
    if (!reportedMiddle && Date.now() - liveAt > WATCH_MS / 2) { reportedMiddle = true; report('middle'); }
  }
  await sleep(SETTLE_MS);
  watch = await timedRead();
  await showSighting();
  sampling.on = false;
  await sampling.done;
  report('end');
  result.phase = await watchPhase(page);
  const verdict = judgeWatch({ ...watch, liveAt: phoneLiveAt, watchMs: WATCH_MS, alertLine: result.alertLine });
  const sounds = await page.evaluate(() => window.__soundsStarted);
  // Sounds that started inside the watch window, as the sightings are counted.
  result.sounds = sounds.filter(({ at }) => at >= phoneLiveAt && at <= phoneLiveAt + WATCH_MS).length;
  result.sightings = verdict.sightings.length;
  result.saved = verdict.saved.length;
  result.alerted = verdict.alerted;
  result.firstAlertSeconds = verdict.firstAlert ? Math.round((verdict.firstAlert.at - phoneLiveAt) / 100) / 10 : null;
  console.log(`watch: ${result.saved} frames saved, ${result.sightings} sightings, alerted ${result.alerted}, `
    + `first alert ${result.firstAlertSeconds ?? 'none'} s, ${result.sounds} sounds started, camera ${result.phase} at the end, `
    + `${reads} reads, the slowest ${result.slowestReadSeconds} s`);
  if (result.phase !== 'live') throw new Error(`the camera was ${result.phase} at the end of the watch`);
  if (!result.alerted) throw new Error(`no possible sighting in ${WATCH_MS / 1000} s`);
  if (!result.sounds) throw new Error('the watch raised a sighting and started no sound');
  result.passed = true;
} catch (err) {
  result.passed = false;
  result.failed = err.message;
  result.failedAt = since();
  console.error(`phone: failed, ${since()}: ${err.message}`);
  // Whether Chrome's browser process that started the watch still runs: a lost
  // connection leaves it, a Chrome that ended does not.
  const now = await chromeProcesses();
  // Unknown until the browser's starting pid was read.
  const running = browserPid === null ? null : (now?.some(({ pid }) => pid === browserPid) ?? null);
  result.chromeAtFailure = { browserPidAtStart: browserPid, running, processes: now };
  console.log(`phone: Chrome's processes when the walk failed: ${now === null ? 'adb gave no list' : now.map(({ pid, name }) => `${name} ${pid}`).join(', ') || 'none'}; `
    + `the browser process that started the watch (pid ${browserPid ?? '?'}) is ${running === null ? 'unknown' : running ? 'still running' : 'gone'}`);
} finally {
  if (sampling) { sampling.on = false; await within(sampling.done, 30_000); }
  if (page) await page.screenshot({ path: path.join(outDir, 'lost-found-phone.png') }).catch(() => {});
  // The phone's screen as its display shows it, which a closed page cannot give.
  const shown = await adbOut(['exec-out', 'screencap', '-p'], { encoding: 'buffer' });
  if (shown?.length) await writeFile(path.join(outDir, 'phone-screen.png'), shown);
  if (screen) {
    // screenrecord finishes its file when it is interrupted on the phone.
    try { adb('shell', 'pkill', '-INT', 'screenrecord'); } catch { /* it ended at its time limit */ }
    await sleep(3_000);
    screen.kill();
    try { adb('pull', ON_PHONE.screen, path.join(outDir, 'lost-found-phone.mp4')); } catch (err) { console.error(`phone: no screen recording: ${err.message}`); }
  }

  // Why each Chrome process that ended did, in Android's own words.
  const exits = await adbOut(['shell', 'dumpsys', 'activity', 'exit-info', CHROME]);
  if (exits) {
    await writeFile(path.join(outDir, 'chrome-exit-info.txt'), exits);
    const ended = exits.split(/\r?\n/).filter((line) => /ApplicationExitInfo|timestamp=|process=|reason=|subreason=|description=|pss=|rss=/.test(line));
    console.log(`phone: Android's record of ended Chrome processes (${ended.length} lines):`);
    for (const line of ended.slice(0, 60)) console.log(`  ${line.trim()}`);
  }
  await Promise.allSettled(reports);
  const kernel = (await adbOut(['shell', 'su', '0', 'dmesg'])) ?? (await adbOut(['shell', 'dmesg']));
  if (kernel) await writeFile(path.join(outDir, 'kernel-log.txt'), kernel);
  if (logcat) {
    logcat.kill();
    await sleep(500);
    const lines = (await readFile(path.join(outDir, 'logcat.txt'), 'utf8').catch(() => '')).split(/\r?\n/);
    // Ended processes, low memory and crashes; and, for the file, every line about Chrome.
    const ENDED = /lowmemorykiller|lmkd|killinfo|am_kill|am_proc_died|am_crash|am_anr|am_low_memory|am_wtf|Killing \d+:|has died|Low on memory|Out of memory|oom_reaper|FATAL EXCEPTION|Fatal signal|F DEBUG|ANR in|Watchdog|WIN DEATH|crashpad|Force stopping|force-stop|Scheduling restart of crashed/i;
    const ABOUT_CHROME = /chromium|cr_[A-Za-z]+|com\.android\.chrome|sandboxed_process|privileged_process/;
    await writeFile(path.join(outDir, 'logcat-chrome.txt'), `${lines.filter((line) => ENDED.test(line) || ABOUT_CHROME.test(line)).join('\n')}\n`);
    const ended = lines.filter((line) => ENDED.test(line));
    console.log(`phone: ${lines.length} log lines kept; ${ended.length} about ended processes, low memory or crashes${ended.length > 150 ? ', the last 150 shown' : ''}:`);
    for (const line of ended.slice(-150)) console.log(`  ${line.slice(0, 400)}`);
  }
  if (context) await context.close().catch(() => {});
}
await writeFile(path.join(outDir, 'lost-found-phone.json'), `${JSON.stringify(result, null, 2)}\n`);
process.exit(result.passed ? 0 : 1);
