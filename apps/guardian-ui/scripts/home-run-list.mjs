import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALERT_STILL_CLIP, checkCropWords, cropWords, greyPicture, pictureDifference, SAME_PICTURE } from './home-run-frames.mjs';
import { recordingSettings as settings } from './home-run-seed.mjs';
import { enrol } from './lost-found-walk.mjs';

export const omittedRuns = [
  { id: 'alert', reason: 'Requires a garden recording with a kept movement picture and its close-up.' },
];

const SECOND = 1000;
const WATCH = '/monitor/';
const CAMERA = '.watch-frame__picture video';
const MOTION_WALK = { from: 25.2, to: 26.8 };
const ALERT_HOLD_SECONDS = 2.5;
const WATCH_CLIP_START = 20;
const WATCH_POSTER_AT = 22.25;
// Lost and Found: Toffee is enrolled from photo 1 alone, the photo taken on
// another day. Photos 2 and 3 are stills from the recording the clip comes
// from, so they would compare the clip with itself.
const PET = 'Toffee';
const LOST_FOUND_PHOTOS = ['home/lost-found/photo-1.jpg'];
const LOST_FOUND_START_AT = 2;
const LOST_FOUND_HOLD_AT = 5;
const between = (value, { from, to }) => value >= from && value <= to;
const pose = (page, name) => page.getByRole('button', { name, exact: true });

async function open(page, baseUrl, route) {
  const response = await page.goto(new URL(route, baseUrl).href, { waitUntil: 'load' });
  assert.ok(response?.ok(), `${route} returned ${response?.status()}`);
  await page.waitForFunction(() => document.documentElement.dataset.appStarted === 'true');
  await page.evaluate(() => document.fonts.ready.then(() => {}));
}

async function openWatch(page, baseUrl) {
  await open(page, baseUrl, WATCH);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-settings')).state);
  assert.equal(saved.activePresetId, 'custom', 'Expected the Custom preset');
  assert.equal(saved.globalSettings.pixelDetectionEnabled, false, 'Expected picture change off on the sample clip');
  await pose(page, 'Start watching').waitFor();
}

// The page and DevTools use the same wall-clock time base.
// A fake camera that is slow to start is the runner's, not the app's: a recipe marks the failure
// with slowStart and the variant is recorded again in a new context, at most twice.
export async function recordAgainOnSlowStart(record, log = console.log) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await record();
    } catch (error) {
      if (!(error.slowStart || error.cause?.slowStart) || attempt === 3) throw error;
      log(`${error.message}; recording again, ${attempt} of 2`);
    }
  }
}

// The failure of a camera slow to start, marked slowStart. Times are seconds on the page's clock:
// the run's start, the press of Start watching and the frame's first live picture. The camera's
// time counts from the press, and the press's time counts from the run's start.
export function slowStartError({ start, press, live }) {
  return Object.assign(new Error(`The camera took ${((live ?? Infinity) - press).toFixed(2)} s to start`
    + ` (Start watching pressed at ${(press - start).toFixed(2)} s)`), { slowStart: true });
}

// The longest a Node timer waits, in milliseconds; Node runs a longer one after 1 ms.
const LONGEST_TIMER_MS = 2 ** 31 - 1;

// The seconds HOME_RUN_LATE_ANSWERS names, 0 when it is not set: a delay a timer waits as it is
// given, whole milliseconds from 1 to 2147483647. Node runs a timer of less than 1 ms after 1 ms and
// cuts a fraction of a millisecond off. A number of seconds times 1000 can miss its whole number of
// milliseconds by a rounding error (1.005 * 1000 is 1004.9999999999999), so the milliseconds are
// rounded, and answerLate waits the rounded milliseconds.
export function lateAnswerSeconds(text) {
  const seconds = Number(text ?? 0);
  const milliseconds = Math.round(seconds * 1000);
  const waits = seconds === 0 || (Math.abs(seconds * 1000 - milliseconds) < 1e-6
    && milliseconds >= 1 && milliseconds <= LONGEST_TIMER_MS);
  assert.ok(waits, 'HOME_RUN_LATE_ANSWERS must be 0 or whole milliseconds from 0.001 to'
    + ` ${LONGEST_TIMER_MS / 1000} seconds: ${text}`);
  return seconds === 0 ? 0 : milliseconds / 1000;
}

// The moment the held entry shows from, among recorded frames in their order: the first frame of
// the last unbroken run of frames for which `shows` holds, so a frame that shows something else
// inside the hold moves its start past that frame.
export function heldFrom(recorded, shows) {
  let first = recorded.length;
  while (first > 0 && shows(recorded[first - 1])) first -= 1;
  assert.ok(first < recorded.length, 'The last recorded frame does not show the held entry');
  return recorded[first].at;
}

// The page as a slow runner's recorder meets it. From the moment the watch shows its live picture,
// when the page starts to compare the camera's frames on its main thread, each answer the page
// gives the recorder comes `seconds` late, as an answer waits there behind a comparison. Calls
// that answer at once, as page.locator(), stay as they are, and so do the objects' own fields,
// which Playwright compares (a locator's frame). Gives the page to record with.
export async function answerLate(context, page, seconds) {
  let late = false;
  await context.exposeBinding('homeRunWatchLive', () => { late = true; });
  await context.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.watch-frame[data-phase="live"]')) return;
      observer.disconnect();
      window.homeRunWatchLive();
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
  });
  const kinds = new Set(['Page', 'Frame', 'Locator', 'FrameLocator', 'ElementHandle', 'JSHandle', 'Mouse', 'Keyboard', 'Touchscreen']);
  const wrap = (value) => (value && typeof value === 'object' && kinds.has(value.constructor?.name) ? slow(value) : value);
  const slow = (target) => new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object);
      if (typeof value !== 'function') return value;
      return (...args) => {
        const result = value.apply(object, args);
        if (!result || typeof result.then !== 'function') return wrap(result);
        return result.then(async (answer) => {
          if (late) await new Promise((resolve) => setTimeout(resolve, Math.round(seconds * 1000)));
          return wrap(answer);
        });
      };
    },
  });
  return slow(page);
}

export const browserTime = (page) => page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000);

function sleepUntil(page, start, offset) {
  return page.evaluate(({ start, offset }) => new Promise((resolve) => {
    const delay = (start + offset) * 1000 - (performance.timeOrigin + performance.now());
    setTimeout(resolve, Math.max(0, delay));
  }), { start, offset });
}

async function markStart(page) {
  await page.evaluate(() => {
    document.addEventListener('click', (event) => {
      if (event.target.closest('button')?.textContent.trim() === 'Start watching') {
        window.homeWatchClick = (performance.timeOrigin + performance.now()) / 1000;
      }
    }, { capture: true });
  });
  await pose(page, 'Start watching').click();
  const at = await page.evaluate(() => window.homeWatchClick);
  assert.ok(at, 'Start watching did not receive a click');
  return at;
}

function trackWatchAlerts(page, offset = 0) {
  return page.evaluate(({ offset, camera }) => {
    const watch = document.querySelector('.watch-list__body');
    if (!watch) throw Error('The watch has no alert list');
    window.homeWatchEvents = [];
    const seen = new Set();
    const observer = new MutationObserver(() => {
      const clipAt = document.querySelector(camera)?.currentTime + offset;
      if (!Number.isFinite(clipAt)) return;
      for (const card of watch.querySelectorAll('[data-alert-card][data-kind][data-alert-at]')) {
        const { kind, alertAt: at } = card.dataset;
        const identity = kind + ':' + at;
        if (seen.has(identity)) continue;
        seen.add(identity);
        window.homeWatchEvents.push({
          kind, at, clipAt,
          observedAt: (performance.timeOrigin + performance.now()) / 1000,
        });
      }
    });
    observer.observe(watch, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-alert-at'] });
  }, { offset, camera: CAMERA });
}

function alertCard(page, { kind, at }) {
  return page.locator(`.watch-list__body [data-alert-card][data-kind="${kind}"][data-alert-at="${at}"]`);
}

async function readPicture(picture, timeout = 3000) {
  await picture.waitFor({ state: 'visible', timeout });
  await picture.evaluate((image) => image.decode());
  assert.match(await picture.getAttribute('src'), /^blob:/, 'Expected the alert’s own saved picture');
}

async function viewingTop(page, selector) {
  return page.evaluate((selector) => {
    const subject = document.querySelector(selector);
    if (!subject) throw Error(`Missing recording subject ${selector}`);
    return subject.getBoundingClientRect().top + scrollY;
  }, selector);
}

export async function placeSubject(page, recipe) {
  const header = await page.locator('.app-header').first().boundingBox();
  // The crop starts under the fixed header, below its scroll shadow.
  const cropTop = Math.ceil(header ? header.y + header.height : 0) + 4;
  const top = await viewingTop(page, recipe.anchor);
  // Lost and Found sets Watch for 8 px under the crop's top; Watching sets the camera 3 px under it.
  const space = recipe.id === 'lost-found' ? 8 : 3;
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.max(0, top - cropTop - space));
  return cropTop;
}

async function scrollSubject(page, selector, top, seconds, edge = 'start', frameHeight = 0) {
  return page.evaluate(({ selector, top, seconds, edge, frameHeight }) => {
    const subject = document.querySelector(selector);
    if (!subject) throw Error(`Missing scroll destination ${selector}`);
    const box = subject.getBoundingClientRect();
    const start = scrollY;
    const desired = edge === 'end' ? start + box.bottom - top - frameHeight : start + box.top - top;
    const target = Math.min(document.scrollingElement.scrollHeight - innerHeight, Math.max(0, desired));
    return new Promise((resolve) => {
      const began = performance.now();
      const tick = (now) => {
        const progress = seconds === 0 ? 1 : Math.min(1, (now - began) / (seconds * 1000));
        window.scrollTo({ top: start + (target - start) * progress, behavior: 'instant' });
        if (progress < 1) requestAnimationFrame(tick);
        else resolve({ from: start, to: scrollY, target });
      };
      requestAnimationFrame(tick);
    });
  }, { selector, top, seconds, edge, frameHeight });
}

function fits(box, { x, y, width, height }) {
  return box && box.x >= x - 0.5 && box.x + box.width <= x + width + 0.5
    && box.y >= y - 0.5 && box.y + box.height <= y + height + 0.5;
}

// Move a held page by the fewest CSS pixels so that no visible line of words
// crosses the crop's top or bottom edge, keeping the named parts inside it.
// The search runs in one task, so no in-between position is ever painted.
// settlePage is the search, in the page; it uses nothing outside itself, so a
// longer task in the page can run it too.
function settlePage({ crop, keep, whole = true }) {
  const box = document.scrollingElement;
  const from = box.scrollTop;
  const top = crop.y;
  const bottom = crop.y + crop.height;
  const words = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('script, style, [hidden], template, noscript, .sr-only')) continue;
    const style = getComputedStyle(parent);
    if (style.visibility !== 'visible' || style.opacity === '0') continue;
    for (const word of node.textContent.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      words.push({ range, parent, word: word[0] });
    }
  }
  // A key or a switch cut at the edge reads as broken as a cut word.
  const controls = !whole ? [] : [...document.body.querySelectorAll(
    'button, a[href], input, select, textarea, [role="switch"], [role="button"]',
  )].filter((control) => getComputedStyle(control).visibility === 'visible');
  const parts = keep.map((selector) => {
    const part = document.querySelector(selector);
    if (!part) throw Error(`Missing held part ${selector}`);
    return part;
  });
  const crossing = () => {
    for (const part of parts) {
      const rect = part.getBoundingClientRect();
      if (rect.top < top - 0.5 || rect.bottom > bottom + 0.5) return 'part';
    }
    for (const control of controls) {
      const rect = control.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.right <= crop.x || rect.left >= crop.x + crop.width) continue;
      for (const edge of [top, bottom]) {
        if (rect.top >= edge - 0.5 || rect.bottom <= edge + 0.5) continue;
        const y = edge === top ? (top + Math.min(bottom, rect.bottom)) / 2 : (Math.max(top, rect.top) + bottom) / 2;
        const hit = document.elementFromPoint(Math.min(crop.x + crop.width - 0.1, Math.max(crop.x + 0.1, rect.left + rect.width / 2)), y);
        if (hit && (control.contains(hit) || hit.contains(control))) return control.getAttribute('aria-label') || control.textContent.trim() || control.tagName;
      }
    }
    for (const { range, parent, word } of words) {
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height || rect.right <= crop.x || rect.left >= crop.x + crop.width) continue;
        for (const edge of [top, bottom]) {
          if (rect.top >= edge - 0.5 || rect.bottom <= edge + 0.5) continue;
          const y = edge === top ? (top + Math.min(bottom, rect.bottom)) / 2 : (Math.max(top, rect.top) + bottom) / 2;
          const hit = document.elementFromPoint(Math.min(crop.x + crop.width - 0.1, Math.max(crop.x + 0.1, rect.left + rect.width / 2)), y);
          if (hit && (parent.contains(hit) || hit.contains(parent))) return word;
        }
      }
    }
    return null;
  };
  const max = box.scrollHeight - box.clientHeight;
  for (let step = 0; step <= 160; step += 1) {
    for (const to of step ? [from - step, from + step] : [from]) {
      if (to < 0 || to > max) continue;
      // The page asks for smooth scrolling; a held frame must not glide.
      box.scrollTo({ top: to, behavior: 'instant' });
      if (Math.abs(box.scrollTop - to) > 0.5) continue;
      if (!crossing()) return { from, to };
    }
  }
  // No position held: say what stood at the edges at each reachable position,
  // and where the held parts and the crop were, so the failure can be read.
  const blocks = [];
  for (let to = Math.max(0, from - 160); to <= Math.min(max, from + 160); to += 4) {
    box.scrollTo({ top: to, behavior: 'instant' });
    blocks.push(`${to}:${crossing()}`);
  }
  box.scrollTo({ top: from, behavior: 'instant' });
  const rect = (element) => {
    const { y, height } = element.getBoundingClientRect();
    return [Math.round(y), Math.round(y + height)];
  };
  return {
    from, to: null, word: crossing(), max, crop: [top, bottom],
    parts: parts.map(rect), blocks: blocks.join(' '),
  };
}

function checkSettled(settled, keep) {
  assert.ok(settled.to !== null,
    `No position within 160 px keeps every word whole at the crop's edges: ${JSON.stringify({ ...settled, keep })}`);
  if (settled.to !== settled.from) console.log(`Held page settled: ${JSON.stringify(settled)}`);
}

async function settleEdges(page, crop, keep, { controls: whole = true } = {}) {
  const settled = await page.evaluate(settlePage, { crop, keep, whole });
  checkSettled(settled, keep);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return settled;
}

// Wait for a screencast frame painted at or after a moment. A page that stops
// changing sends none, so its held state is then read by a screenshot.
async function frameAfter(page, { nextFrameAfter, captureFrame }, at) {
  const frame = await nextFrameAfter(at);
  if (frame) return frame;
  return captureFrame(await browserTime(page));
}

async function holdThrough(page, end, check) {
  for (let at = await browserTime(page); at < end; at = await browserTime(page)) {
    await check();
    await sleepUntil(page, Math.min(at + 0.12, end), 0);
  }
  await check();
}

async function prepareWatching({ page, baseUrl, view }) {
  await openWatch(page, baseUrl);
  const height = view.size === 'square' ? view.width : view.width * 5 / 8;
  const square = view.size === 'square';
  // Fit the live camera and meters into one native capture. The home player
  // surrounds the recording with its own ticks.
  await page.addStyleTag({ content: `
    .watch-grid__frame { width: 100vw; justify-self: center; }
    .watch-frame .corner-ticks { display: none; }
    .watch-frame[data-phase="live"] .watch-frame__screen {
      height: ${square ? height - 104 : view.width * 9 / 16}px;
      max-height: none;
    }
    .watch-frame__picture video { object-fit: cover; }
    .watch-meters {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      ${square ? '' : 'padding-block: 6px;'}
    }
    .watch-meters .watch-meter:not(.watch-meter--pet):not(.watch-meter--problem) {
      grid-template-columns: ${square ? 'minmax(0, 1fr)' : 'auto minmax(0, 1fr) auto'};
      grid-template-areas: ${square ? '"name" "track" "state"' : '"name track state"'};
    }
    .watch-list .alert-picture[data-form="large"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
    }
    .watch-list .alert-picture[data-form="large"] > .alert-picture__notes { grid-column: 1 / -1; }
  ` });
  await trackWatchAlerts(page, WATCH_CLIP_START);
  await markStart(page);
  await pose(page, 'Stop watching').waitFor({ timeout: 4 * SECOND });
  await page.locator(CAMERA).waitFor({ state: 'visible', timeout: 4 * SECOND });
}

function readWatch(page) {
  return page.evaluate(({ camera, offset }) => {
    const motion = document.querySelector('[role="meter"][aria-label="Motion level"]');
    const sound = document.querySelector('[role="meter"][aria-label="Sound level"]');
    return {
      at: (performance.timeOrigin + performance.now()) / 1000,
      clipAt: document.querySelector(camera).currentTime + offset,
      motion: Number(motion?.getAttribute('aria-valuenow') ?? 0),
      motionOverLine: motion?.closest('.watch-meter')?.dataset.state === 'over',
      sound: Number(sound?.getAttribute('aria-valuenow') ?? 0),
      events: window.homeWatchEvents,
    };
  }, { camera: CAMERA, offset: WATCH_CLIP_START });
}

async function watching({ page, crop, view, sample, whole, nextFrameAfter, captureFrame }) {
  const camera = page.locator(CAMERA).first();
  const cameraBox = await camera.boundingBox();
  const meters = await page.locator('.watch-meters').boundingBox();
  assert.ok(cameraBox && Math.abs(cameraBox.x - crop.x) <= 0.5
    && Math.abs(cameraBox.width - crop.width) <= 0.5 && fits(cameraBox, crop) && fits(meters, crop),
    `Watching must frame the full-width camera and both meters: ${JSON.stringify({ cameraBox, meters, crop })}`);
  assert.equal(await camera.evaluate((element) => getComputedStyle(element).objectFit), 'cover');
  const size = await camera.evaluate(({ videoWidth, videoHeight }) => ({ videoWidth, videoHeight }));
  assert.ok(size.videoWidth > 0 && cameraBox.height >= cameraBox.width * size.videoHeight / size.videoWidth - 0.5,
    `The Watching poster cuts off the camera picture vertically: ${JSON.stringify({ cameraBox, size })}`);
  assert.equal(await page.locator('.watch-frame .corner-ticks').isVisible(), false, 'The watch’s ticks show inside the home recording');

  await page.waitForFunction(({ camera, offset }) => document.querySelector(camera).currentTime + offset >= 22,
    { camera: CAMERA, offset: WATCH_CLIP_START });
  const first = await readWatch(page);
  assert.ok(first.clipAt < 22.75, 'The Watching recording missed the start of the kitten’s face window');
  const start = first.at;
  const end = start + view.seconds;
  const peaks = { motion: 0, sound: 0 };
  const line = 100 - settings.globalSettings.motionSensitivity;
  let poster;
  let posterReading;
  let words;
  let motionOverAt;
  let arrival;
  const readings = [];
  let reading = first;
  while (reading.clipAt <= MOTION_WALK.to + 0.2 && reading.at < start + 6) {
    if (readings.at(-1)?.motion !== reading.motion) {
      readings.push({ clipAt: Number(reading.clipAt.toFixed(3)), motion: reading.motion });
    }
    peaks.motion = Math.max(peaks.motion, reading.motion);
    peaks.sound = Math.max(peaks.sound, reading.sound);
    if (!poster && reading.clipAt >= WATCH_POSTER_AT && reading.clipAt <= 25 && !reading.motionOverLine) {
      // The word boxes must describe the actual compositor frame. A meter
      // can update between a frame arriving and the page reporting its words.
      const candidate = await sample();
      const frame = await nextFrameAfter(await browserTime(page));
      if (frame && frame - reading.at <= 25 - reading.clipAt) {
        const confirmed = await sample();
        const text = (entries) => entries.map(({ word }) => word).join(' ');
        if (text(candidate) === 'Motion Quiet Sound Quiet' && text(candidate) === text(confirmed)) {
          words = candidate;
          poster = frame;
          posterReading = { clipAt: reading.clipAt + frame - reading.at };
        }
      }
    }
    if (!motionOverAt && between(reading.clipAt, MOTION_WALK)
      && reading.motionOverLine && reading.motion > line) {
      motionOverAt = await nextFrameAfter(reading.at);
    }
    arrival ??= reading.events.find(({ kind, clipAt }) => kind === 'motion' && between(clipAt, MOTION_WALK));
    if (arrival && motionOverAt) break;
    await sleepUntil(page, reading.at, 0.04);
    reading = await readWatch(page);
  }
  assert.ok(poster, 'No frame showed the kitten facing the camera in the poster window');
  assert.ok(motionOverAt, `Motion never went over its line during the walk (peak ${peaks.motion}, line ${line}): ${JSON.stringify(readings)}`);
  assert.ok(arrival, 'No motion alert arrived during the walk: ' + JSON.stringify({ readings, events: reading.events }));
  console.log(`Watching Motion peak ${peaks.motion}, line ${line}, alert at clip ${arrival.clipAt.toFixed(3)} s`);
  const alert = alertCard(page, arrival);
  const picture = alert.locator('.alert-picture__frame img').first();
  // Bring the entry into view in one scroll. Intermediate frames of a fast
  // scroll repeatedly swap the camera and the white background in the light look.
  await scrollSubject(page, '.watch-list__head', crop.y + 8, 0);
  await readPicture(picture).catch(async (cause) => {
    const cards = await page.locator('.watch-list__body [data-alert-card]').evaluateAll((cards) => cards.map((card) => ({
      ...card.dataset,
      picture: card.querySelector('.alert-picture')?.dataset.status,
    })));
    throw Error('The new motion card did not show its picture: ' + JSON.stringify(cards), { cause });
  });
  const card = `.watch-list__body [data-alert-card][data-kind="${arrival.kind}"][data-alert-at="${arrival.at}"]`;
  await settleEdges(page, crop, ['.watch-list__head', card, `${card} .alert-picture__frame img`]);
  const checkAlert = async () => {
    const heading = page.getByRole('heading', { name: 'Alerts', exact: true });
    const boxes = await Promise.all([heading, alert, picture].map((part) => part.boundingBox()));
    assert.ok(boxes.every((box) => fits(box, crop)),
      'The motion alert and its picture were not in frame: ' + JSON.stringify({ boxes, crop }));
    await whole('The held Watching alert');
  };
  await checkAlert();
  // The alert counts as shown from the first recorded frame that holds it.
  const pictureAt = await frameAfter(page, { nextFrameAfter, captureFrame }, await browserTime(page));
  assert.ok(end - pictureAt >= ALERT_HOLD_SECONDS,
    'The motion alert and its picture did not stay in frame for 2.5 seconds');
  await holdThrough(page, end, checkAlert);
  const events = await page.evaluate(() => window.homeWatchEvents);
  assert.equal(events.length, 1, 'The Watching recording must show one alert: ' + JSON.stringify(events));
  const notices = await page.evaluate(() => window.homeRunNotifications);
  assert.ok(notices.some(({ title }) => /^Motion alert/i.test(title)), 'The watch saved a motion alert without a recorded notification');
  return {
    start, end, poster, posterFrame: poster, posterReading, words,
    event: arrival.observedAt, peaks, line, motionOverAt, pictureAt,
    notices, watchEvents: events,
  };
}

// The alert still, the first picture of the Watching run on the use pages: the Motion meter past
// its line with the new movement alert and its picture under it, in one picture of the run's crop.
// The run's own hold brings Alerts to the crop's top, so the meter and the alert never share one
// of its frames. The still comes from a short take of its own, after the run's variants, in a new
// context with no screencast: the run, its hold and their checks are left as they are. In the
// take the alert list stands straight under the camera and its meters, and Stop watching and the
// camera menu after it.
const ALERT_STILL_STYLE = `
  .watch-grid.watch-grid {
    grid-template-areas: "bar" "nap" "frame" "side" "wait" "controls" "camera" "statement" "settings";
  }
`;
// The fewest CSS pixels of camera picture over the meters for the still to show the whole alert
// entry, keys and all, rather than ending under its picture.
const ALERT_STILL_STRIP = 40;

// A take that missed the alert's moment: the recorder takes the still again.
const missedMoment = (message, details) => Object.assign(Error(`${message}: ${JSON.stringify(details)}`), { again: true });

// In the page, from Start watching to the moment the motion alert from the walk shows its picture
// while Motion is over its line. Then, in one task, the page brings the meters and the alert into
// the crop, settles it and reads its words and the meter, so the next frame drawn shows what was
// read. The page notes each change of the Motion meter's state, so the recorder can tell Motion
// stayed over its line while it took the screenshot. Times are seconds on the page's clock.
async function holdAlertStill({ crop, latest, camera, offset, walk, strip }) {
  const now = () => (performance.timeOrigin + performance.now()) / 1000;
  const meter = () => document.querySelector('[role="meter"][aria-label="Motion level"]');
  const over = () => meter()?.closest('.watch-meter')?.dataset.state === 'over';
  window.homeStillMeter = [];
  new MutationObserver(() => window.homeStillMeter.push({ over: over(), at: now() }))
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
  const moment = () => {
    if (!over()) return null;
    const arrival = window.homeWatchEvents.find(({ kind, clipAt }) => kind === 'motion' && clipAt >= walk.from && clipAt <= walk.to);
    if (!arrival) return null;
    const card = `.watch-list__body [data-alert-card][data-kind="motion"][data-alert-at="${arrival.at}"]`;
    const image = document.querySelector(`${card} .alert-picture__frame img`);
    const shown = image?.getBoundingClientRect();
    if (!image?.getAttribute('src')?.startsWith('blob:') || !image.complete || !image.naturalWidth || !shown?.width) return null;
    return { arrival, card, image };
  };
  // Looked for at each frame the page draws, until the latest moment it may come.
  const found = await new Promise((resolve) => {
    const look = () => {
      const value = moment();
      if (value || now() > latest) resolve(value);
      else requestAnimationFrame(look);
    };
    look();
  });
  if (!found) return { missing: 'no motion alert with its picture while Motion was over its line', events: window.homeWatchEvents, over: over() };
  await found.image.decode();
  if (!over()) return { missing: 'Motion fell under its line as the alert’s picture was decoded', events: window.homeWatchEvents };

  // The whole entry when it fits under the meters with a strip of the camera over them; else the
  // entry down to its picture, the crop's foot just under it.
  const box = (selector) => document.querySelector(selector).getBoundingClientRect();
  const meters = box('.watch-meters');
  const entry = box(found.card);
  const picture = found.image.getBoundingClientRect();
  const foot = entry.bottom - meters.top + strip + 8 <= crop.height ? entry.bottom + 8 : picture.bottom + 6;
  window.scrollTo({ top: Math.max(0, scrollY + foot - (crop.y + crop.height)), behavior: 'instant' });
  const keep = ['.watch-meters', '.watch-list__head', `${found.card} .alert-picture__frame img`];
  const settled = window.homeRunPage.settle({ crop, keep });
  const boxes = keep.map((selector) => {
    const part = box(selector);
    return { x: part.x, y: part.y, width: part.width, height: part.height };
  });
  const read = window.homeRunPage.words(crop);
  const reading = {
    clipAt: document.querySelector(camera).currentTime + offset,
    motion: Number(meter().getAttribute('aria-valuenow')),
    over: over(),
  };
  const shownStrip = box('.watch-frame__screen').bottom - crop.y;
  const from = now();
  // By the third frame after this task, the page has drawn it (holdSighting says why).
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return { card: found.card, arrival: found.arrival, keep, settled, boxes, read, reading, strip: shownStrip, from };
}

// A reading the alert still may be taken on: Motion over its line, inside the stretch of the clip the
// bundle check accepts. A reading that fails is a missed moment, and the take runs again, so a take
// is never saved that the bundle check then refuses.
export function checkAlertReading(reading, line) {
  if (!reading.over || !(reading.motion > line)) throw missedMoment('Motion was under its line when the alert still was read', { reading, line });
  if (!(reading.clipAt >= ALERT_STILL_CLIP.from && reading.clipAt <= ALERT_STILL_CLIP.to)) {
    throw missedMoment('The alert still was read outside its stretch of the clip', { clipAt: reading.clipAt, stretch: ALERT_STILL_CLIP });
  }
}

async function watchingAlertStill({ page, crop, capture }) {
  await page.addStyleTag({ content: ALERT_STILL_STYLE });
  await page.evaluate(`void (window.homeRunPage = { settle: ${settlePage}, words: ${cropWords} })`);
  const line = 100 - settings.globalSettings.motionSensitivity;
  const held = await page.evaluate(holdAlertStill, {
    crop, latest: await browserTime(page) + 15, camera: CAMERA, offset: WATCH_CLIP_START, walk: MOTION_WALK, strip: ALERT_STILL_STRIP,
  });
  if (held.missing) throw missedMoment(`The alert still missed its moment: ${held.missing}`, held);
  checkAlertReading(held.reading, line);
  checkSettled(held.settled, held.keep);
  assert.ok(held.boxes.every((part) => fits(part, crop)), 'The meters and the alert left the alert still: ' + JSON.stringify({ boxes: held.boxes, crop }));
  const words = checkCropWords(held.read, { poster: true, controls: true, moment: 'The alert still' });
  const shown = words.map(({ word }) => word).join(' ');
  assert.ok(/\bMotion\b/.test(shown) && /\bAlerts\b/.test(shown), 'The alert still shows no Motion meter or no Alerts: ' + shown);
  const png = await capture();
  const after = await page.evaluate(() => window.homeStillMeter);
  const fell = after.find(({ over, at }) => !over && at >= held.from);
  if (fell) throw missedMoment('Motion fell under its line while the alert still was taken', { from: held.from, fell });
  console.log(`Watching alert still: clip ${held.reading.clipAt.toFixed(3)} s, Motion ${held.reading.motion} over its line ${line},`
    + ` alert at clip ${held.arrival.clipAt.toFixed(3)} s, ${Math.round(held.strip)} px of camera picture over the meters`);
  return { png, clipAt: held.reading.clipAt, motion: held.reading.motion, words };
}

// The possible sighting's entry gets its pictures when the page's two JPEGs of the camera's frame
// are encoded. On the page's main thread Chromium encodes a canvas's JPEG a few rows at a time in
// the thread's idle time, and starts it at once only when no idle time has come in one second
// (canvas_async_blob_creator.cc in Blink). On a slow runner the watch's comparison leaves the page
// little idle time, and the pictures came back 2.2 s after the page asked for them (run
// 46256620773), so the entry's first held frame came past 6.5 s. The recorder's browser must
// encode them without waiting for idle time: on a page kept busy with no idle time, a JPEG the
// size of the kept frame comes back before that one second.
async function checkPromptEncode(page) {
  const seconds = await page.evaluate(() => new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext('2d');
    const shade = context.createLinearGradient(0, 0, 640, 480);
    shade.addColorStop(0, '#203040');
    shade.addColorStop(1, '#c0a080');
    context.fillStyle = shade;
    context.fillRect(0, 0, 640, 480);
    // One task always waits: each posts the next before it works for 2 ms.
    const channel = new MessageChannel();
    let busy = true;
    channel.port1.onmessage = () => {
      if (!busy) return;
      channel.port2.postMessage(0);
      const until = performance.now() + 2;
      while (performance.now() < until);
    };
    const finish = (value) => {
      busy = false;
      resolve(value);
    };
    const asked = performance.now();
    const timer = setTimeout(() => finish(null), 5 * 1000);
    channel.port2.postMessage(0);
    canvas.toBlob((blob) => {
      clearTimeout(timer);
      finish(blob ? (performance.now() - asked) / 1000 : -1);
    }, 'image/jpeg', 0.85);
  }));
  assert.ok(seconds !== -1, 'The browser gave no JPEG of the canvas');
  assert.ok(seconds !== null && seconds < 1,
    `The browser waited for the page's idle time to encode a JPEG: on a page with no idle time it came back ${seconds === null ? 'after more than 5' : `after ${seconds.toFixed(2)}`} s`);
}

// The files the recorder gives the page come from the run's photos alone; the
// run's entry in runs.json lists the files the page was given, by their place
// under public/, with the SHA-256 of the bytes handed over.
async function prepareLostFound({ page, baseUrl, view, photos }) {
  assert.ok(Array.isArray(photos) && photos.length, 'The Lost and Found run names no photos');
  const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
  const { given } = await enrol(page, baseUrl, { name: PET, photos: photos.map((file) => path.join(publicDir, file)) });
  const enrolled = given.map(({ file, sha256 }) => ({ file: path.relative(publicDir, file).split(path.sep).join('/'), sha256 }));
  // The Lost & Found page opens the watch with Lost and Found and its pet.
  await page.getByRole('button', { name: 'Start Monitoring' }).first().click();
  await page.waitForURL((url) => url.pathname === WATCH, { timeout: 15 * SECOND });
  await page.waitForFunction(() => document.documentElement.dataset.appStarted === 'true');
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-settings')).state);
  assert.equal(saved.activePresetId, 'custom', 'Expected the Custom preset');
  assert.equal(saved.globalSettings.motionSensitivity, 0, 'Motion starts at its least sensitive setting');
  // The run sets none of Lost and Found's own settings: the comparison runs at the app's defaults.
  const lostFound = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-lost-found') || '{}').state?.settings ?? null);
  assert.ok(!lostFound || (lostFound.minConfidenceForAlert === 70 && lostFound.processingMode === 'local'),
    'Lost and Found must compare at the app’s default settings: ' + JSON.stringify(lostFound));
  assert.equal(await page.getByRole('radio', { name: 'Lost and Found', exact: true }).isChecked(), true,
    'The watch must have Lost and Found chosen');
  const photo = page.locator('.watch-pet .watch-pet__photo').first();
  await photo.waitFor();
  await photo.evaluate((image) => image.decode());
  await pose(page, 'Start watching').waitFor();
  // Open the fake camera and microphone once and close them before the recording. The first
  // open in a new browser starts Chromium's capture service, which took up to 2.3 s on a CI
  // runner. A start slower than the run's 1.5 seconds is recorded again.
  await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  });
  if (view.size === 'wide') {
    // Set the camera's picture beside the pair and the words, so the whole entry fits the capture.
    await page.addStyleTag({ content: `
      .watch-list .alert-picture[data-kind='sighting'][data-form='large'][data-status] {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        column-gap: 16px;
      }
      .watch-list .alert-picture[data-kind='sighting'][data-form='large'] > .alert-picture__frame { grid-row: 1 / span 3; }
    ` });
  }
  await checkPromptEncode(page);
  await trackWatchAlerts(page);
  return { enrolled };
}

// The parts of the held entry that must stay in the crop, after the entry's own selector.
const LOST_FOUND_KEEP = {
  wide: [' .alert-picture__frame img', ' .alert-picture__pair', ' .alert-picture__words'],
  square: [' .alert-picture__pair', ' .alert-picture__lead'],
};

// In the page, from the possible sighting to the first held frame. The watch compares the
// camera's frames on the page's main thread, and on a slow runner each call from the recorder
// waits there behind a comparison, so these steps make none: the page notes the sighting, waits
// for its entry's pictures and decodes them, then waits for five seconds. From then, in one
// task, it stops keeping the pet's row, brings the entry into view in one jump, settles it and
// reads its parts and its words, so the first frame drawn after that task shows what was read.
// Times are seconds on the page's clock.
async function holdSighting({ crop, sightingBy, holdAt, latest, savedName, wide, keep }) {
  const now = () => (performance.timeOrigin + performance.now()) / 1000;
  // What `ready` finds, as soon as a change to the page lets it find it, or null at `by`.
  const when = (ready, by) => new Promise((resolve) => {
    let observer = null;
    let timer = null;
    const finish = (value) => {
      observer?.disconnect();
      clearTimeout(timer);
      resolve(value);
    };
    observer = new MutationObserver(() => {
      const value = ready();
      if (value) finish(value);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    timer = setTimeout(() => finish(ready() || null), Math.max(0, (by - now()) * 1000));
    const value = ready();
    if (value) finish(value);
  });
  const times = {};
  const events = () => window.homeWatchEvents;
  const arrival = await when(() => events().find(({ kind }) => kind === 'sighting'), sightingBy);
  if (!arrival) return { events: events(), times };
  times.sighting = arrival.observedAt;

  // The close-up and the camera's picture come into the entry a moment after the sighting, from the
  // alert's own copies; until then the pair holds the saved photo alone.
  const card = `.watch-list__body [data-alert-card][data-kind="sighting"][data-alert-at="${arrival.at}"]`;
  const shown = (image) => {
    const box = image?.getBoundingClientRect();
    return Boolean(box?.width && box.height && getComputedStyle(image).visibility === 'visible');
  };
  const entryPictures = () => {
    const entry = document.querySelector(card);
    const saved = entry && [...entry.querySelectorAll('img')].find((image) => image.alt === savedName);
    const own = [entry?.querySelector('.alert-picture__pair img'), ...(wide ? [entry?.querySelector('.alert-picture__frame img')] : [])];
    return { entry, saved, own };
  };
  // The first moment each of the entry's own pictures is in, for the run's times.
  times.own = [];
  const pictures = await when(() => {
    const { saved, own } = entryPictures();
    const ready = own.map((image) => shown(image) && Boolean(image.getAttribute('src')?.startsWith('blob:')));
    ready.forEach((isIn, index) => {
      if (isIn) times.own[index] ??= now();
    });
    return shown(saved) && ready.every(Boolean) ? [saved, ...own] : null;
  }, latest);
  if (!pictures) {
    const { entry, saved, own } = entryPictures();
    return {
      events: events(), times, card,
      missing: { entry: Boolean(entry), savedPhoto: shown(saved), own: own.map((image) => image ? { shown: shown(image), src: image.getAttribute('src')?.slice(0, 5) ?? null } : null) },
    };
  }
  await Promise.all(pictures.map((image) => image.decode()));
  times.pictures = now();

  await new Promise((resolve) => setTimeout(resolve, Math.max(0, (holdAt - now()) * 1000)));
  times.hold = now();
  window.homeStopKeepingRow?.();
  const subject = document.querySelector(wide ? card : `${card} .alert-picture__pair`);
  if (!subject) throw Error(`Missing scroll destination ${wide ? card : `${card} .alert-picture__pair`}`);
  const top = scrollY + subject.getBoundingClientRect().top - (crop.y + 6);
  window.scrollTo({ top: Math.min(document.scrollingElement.scrollHeight - innerHeight, Math.max(0, top)), behavior: 'instant' });
  const parts = keep.map((selector) => card + selector);
  const settled = window.homeRunPage.settle({ crop, keep: parts });
  const boxes = parts.map((selector) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  });
  const read = window.homeRunPage.words(crop);
  times.held = now();
  // The next frame commits the jump. The frame after it may run before that commit's tree is
  // drawn, but the third cannot: its commit waits for that tree. By the third, the page has drawn
  // the jump.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  times.drawn = now();
  return { events: events(), times, card, settled, boxes, read };
}

async function lostFound({ page, crop, view, whole, nextFrameAfter, captureFrame, framesBetween }) {
  // The page's own copies of the settling search and the word read, for its longer tasks.
  await page.evaluate(`void (window.homeRunPage = { settle: ${settlePage}, words: ${cropWords} })`);
  // 0–2 seconds: Watch for, Lost and Found chosen, with Toffee's one saved photo.
  // The wide crop cannot hold the heading with the whole Start watching key under the pet's row,
  // so it keeps the choice, Lost and Found, and the photo, with the heading above the crop.
  // The square crop keeps the heading where its foot finds a clean line; with the page at its
  // top and the comparison switch under the pet's row, its foot can fall in the camera's frame
  // with no such line, and then it keeps the choice and the photo too.
  const choice = ['.watch-for__options', '.watch-pet .watch-pet__photo'];
  if (view.size === 'wide') await settleEdges(page, crop, choice);
  else {
    const heading = ['.watch-for__heading', '.watch-pet .watch-pet__photo'];
    const withHeading = await page.evaluate(settlePage, { crop, keep: heading, whole: true });
    // Settled with the heading, the page holds where the search left it.
    await settleEdges(page, crop, withHeading.to === null ? choice : heading);
  }
  await whole('Watch for with Toffee’s saved photo');
  const start = await browserTime(page);
  const end = start + view.seconds;

  // 2 seconds: the camera's frame comes into the crop in one step and Start watching is pressed.
  await sleepUntil(page, start, LOST_FOUND_START_AT);
  await scrollSubject(page, '.watch-frame__screen', crop.y + 4, 0);
  await settleEdges(page, crop, ['.watch-frame__screen'], { controls: false });
  if (view.size === 'square') {
    // The square crop cannot hold the whole frame with the meters under it: from the press, when
    // the meters come in, the pet's row "Comparing with Toffee’s photos" would run past the crop's
    // foot. Each time the page lays out, before it paints, the page moves up by the fewest pixels
    // that bring the row whole into the crop, 4 px above its foot; the camera's picture gives up
    // its top instead. It never moves back, and it stops before the hold at five seconds.
    await page.evaluate((foot) => {
      const keepRow = () => {
        const row = document.querySelector('.watch-meter--pet');
        if (!row) return;
        const over = row.getBoundingClientRect().bottom - foot;
        if (over > 0.5) window.scrollBy({ top: Math.ceil(over), behavior: 'instant' });
      };
      const mutations = new MutationObserver(keepRow);
      mutations.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      const sizes = new ResizeObserver(keepRow);
      sizes.observe(document.body);
      for (const part of document.querySelectorAll('.watch-grid__frame, .watch-frame')) sizes.observe(part);
      window.homeStopKeepingRow = () => { mutations.disconnect(); sizes.disconnect(); };
    }, crop.y + crop.height - 4);
  }
  // The page notes the press and the moment the frame shows the live picture, so the time the
  // recorder takes to ask is not counted as the camera's. The frame was settled in view just
  // now, so the press skips the waits that make sure a key is still and in view.
  await page.evaluate(() => {
    const now = () => (performance.timeOrigin + performance.now()) / 1000;
    window.homeStartTimes = { press: null, live: null };
    let shown;
    window.homeLive = new Promise((resolve) => { shown = resolve; });
    document.addEventListener('click', (event) => {
      if (event.target.closest('button')?.textContent.trim() === 'Start watching') window.homeStartTimes.press ??= now();
    }, { capture: true });
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.watch-frame[data-phase="live"]')) return;
      window.homeStartTimes.live = now();
      observer.disconnect();
      shown();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
  });
  await pose(page, 'Start watching').click({ force: true });
  // One call, answered by the page when the live picture comes or at the latest moment it may.
  const { press: pressAt, live: liveAt } = await page.evaluate((by) => Promise.race([
    window.homeLive,
    new Promise((resolve) => setTimeout(resolve, Math.max(0, by * 1000 - (performance.timeOrigin + performance.now())))),
  ]).then(() => window.homeStartTimes), start + LOST_FOUND_START_AT + 1.5);
  assert.ok(pressAt, 'Start watching did not receive a click');
  if (!liveAt || liveAt - start > LOST_FOUND_START_AT + 1.5) throw slowStartError({ start, press: pressAt, live: liveAt });
  await whole('The watch’s live picture with the meters', { controls: false });

  // 2–5 seconds: the watch compares the clip with Toffee's photo; the possible sighting arrives.
  // 5–9 seconds: the possible sighting's entry, the camera's picture beside the saved photo.
  const sightingBy = start + LOST_FOUND_HOLD_AT - 0.25;
  const latest = end - ALERT_HOLD_SECONDS;
  const held = await page.evaluate(holdSighting, {
    crop, sightingBy, holdAt: start + LOST_FOUND_HOLD_AT, latest,
    savedName: `${PET}’s saved photo`, wide: view.size === 'wide', keep: LOST_FOUND_KEEP[view.size],
  });
  const arrival = held.events.find(({ kind }) => kind === 'sighting');
  assert.ok(arrival && arrival.observedAt <= sightingBy,
    `No possible sighting ${LOST_FOUND_HOLD_AT - LOST_FOUND_START_AT} s after Start watching: ` + JSON.stringify({ liveAt: liveAt - start, events: held.events }));
  const at = (time) => `${(time - start).toFixed(2)} s`;
  const sighted = `Start watching pressed at ${at(pressAt)}, camera live at ${at(liveAt)}, possible sighting at ${at(arrival.observedAt)}`
    + ` (clip ${arrival.clipAt.toFixed(3)} s)`;
  const own = (view.size === 'wide' ? ['close-up', 'camera’s picture'] : ['close-up'])
    .map((name, index) => `its ${name} ${held.times.own?.[index] ? `in at ${at(held.times.own[index])}` : 'not in'}`).join(', ');
  assert.ok(held.times.pictures,
    `The possible sighting's pictures were not all in by ${at(latest)}: ${sighted}, ${own}; ${JSON.stringify(held.missing)}`);
  const keep = LOST_FOUND_KEEP[view.size].map((selector) => held.card + selector);
  checkSettled(held.settled, keep);
  assert.ok(held.boxes.every((box) => fits(box, crop)), 'The possible sighting left the frame: ' + JSON.stringify({ boxes: held.boxes, crop }));
  const words = checkCropWords(held.read, { poster: true, controls: true, moment: 'The held possible sighting' });
  // A page that stops changing sends no frame; its held state is then read by a screenshot, kept as
  // the frame at that moment, so the hold has a frame from its start.
  await nextFrameAfter(held.times.drawn) ?? await captureFrame(held.times.drawn);
  const checkEntry = async () => {
    const boxes = await Promise.all(keep.map((selector) => page.locator(selector).first().boundingBox()));
    assert.ok(boxes.every((box) => fits(box, crop)), 'The possible sighting left the frame: ' + JSON.stringify({ boxes, crop }));
    await whole('The held possible sighting');
  };
  await holdThrough(page, end, checkEntry);
  // The entry counts as shown from the first frame recorded after the task that brought it in that
  // shows what the run's last frame shows. The camera's own frames are drawn apart from the page's,
  // so a frame recorded after that task can still show the page from before it, with the camera
  // where the entry comes; such a frame does not count.
  const recorded = await framesBetween(held.times.held, end);
  assert.ok(recorded.length, 'No frame was recorded after the possible sighting came into view');
  const picture = (file) => greyPicture(file, { crop, scale: view.scale });
  const last = picture(recorded.at(-1).file);
  const pictureAt = heldFrom(recorded, ({ file }) => pictureDifference(picture(file), last) <= SAME_PICTURE);
  const timeline = `${sighted}, ${own}, its pictures decoded at ${at(held.times.pictures)}, held from ${at(held.times.hold)},`
    + ` read by ${at(held.times.held)}, drawn by ${at(held.times.drawn)}, first held frame at ${at(pictureAt)}`;
  console.log(`Lost and Found ${view.size}-${view.look}: ${timeline}`);
  assert.ok(end - pictureAt >= ALERT_HOLD_SECONDS, `The possible sighting did not stay in frame for 2.5 seconds: ${timeline}`);
  const seen = await page.evaluate(() => window.homeWatchEvents);
  assert.deepEqual(seen.map(({ kind }) => kind), ['sighting'], 'The Lost and Found recording must show one possible sighting and no other alert: ' + JSON.stringify(seen));
  const notices = await page.evaluate(() => window.homeRunNotifications);
  return {
    start, end, poster: pictureAt, words, event: arrival.observedAt, pictureAt,
    notices, watchEvents: seen,
  };
}

// The feeding station's run. The Animals page (/wildlife/) watches a clip of its own with the
// object-detection model, which the device has agreed to download. The page draws a box on each animal the model names,
// with the kind's name on its plate and no number, and lists each visit with the time it came into
// view. The run shows the camera while the clip plays, then scrolls to the visits in one jump and holds
// them in view.
const ANIMALS = '/wildlife/';
const ANIMALS_CAMERA = '[data-animals-camera]';
const ANIMALS_VIDEO = ANIMALS_CAMERA + ' video';
const ANIMALS_VISITS = '[data-animals-visits]';
// The least movement that starts the check, as a person sets it in the page's settings
// (lib/watch-numbers.ts WILDLIFE_MOVEMENT_LINE): a cat eating at a bowl moves little between checks.
const ANIMALS_MOVEMENT_LINE = 5;
const ANIMALS_HOLD_SECONDS = 3;

async function prepareAnimals({ page, baseUrl }) {
  // The page's own settings, chosen as a person chooses them: the least movement to start the check,
  // and no flashing screen over the recording.
  await page.addInitScript((settings) => {
    if (window.top !== window || localStorage.getItem('safeos-animal-alerts')) return;
    localStorage.setItem('safeos-animal-alerts', JSON.stringify({ version: 0, state: { settings } }));
  }, { motionThreshold: ANIMALS_MOVEMENT_LINE, flashScreen: false });
  await open(page, baseUrl, ANIMALS);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('safeos-animal-alerts')).state.settings);
  assert.equal(saved.motionThreshold, ANIMALS_MOVEMENT_LINE, 'The Animals page must start its check on the least movement');
  // Start Monitoring is offered once the model is loaded on this device.
  await page.waitForFunction(() => {
    const key = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Start Monitoring');
    return Boolean(key && !key.disabled);
  }, null, { timeout: 120 * SECOND });
  await page.locator(ANIMALS_CAMERA).waitFor();
  // Open the fake camera once and close it before the recording, as Lost and Found does: the first
  // open in a new browser starts Chromium's capture service.
  await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  });
}

// What the page shows at a moment: the plates on the live picture, the kinds in the visit list and the
// clip's time.
function readAnimals(page) {
  return page.evaluate(({ video, visits }) => ({
    at: (performance.timeOrigin + performance.now()) / 1000,
    clipAt: document.querySelector(video)?.currentTime ?? 0,
    live: Boolean(document.querySelector(video)?.readyState >= 2),
    plates: [...document.querySelectorAll('.alert-live__plate')]
      .filter((plate) => getComputedStyle(plate).visibility === 'visible')
      .map((plate) => plate.textContent.trim()),
    visits: [...document.querySelectorAll(`${visits} [data-visit-kind]`)].map((kind) => kind.textContent.trim()),
  }), { video: ANIMALS_VIDEO, visits: ANIMALS_VISITS });
}

// The words in the crop with the plates among them. A plate takes no press (pointer-events: none), so
// the word reader's hit test passes over its words; while they are read the plates alone take part in
// it, not the layers over the whole picture that hold them, which changes nothing on the screen. One call reads them: on a busy runner each call to the page
// waits behind the model's check, and a plate can go between two calls.
async function plateWords(page, crop) {
  const read = await page.evaluate(`(() => {
    const layers = [...document.querySelectorAll('.alert-live__plate')];
    for (const layer of layers) layer.style.pointerEvents = 'auto';
    try {
      return (${cropWords.toString()})(${JSON.stringify(crop)});
    } finally {
      for (const layer of layers) layer.style.pointerEvents = '';
    }
  })()`);
  return checkCropWords(read, { poster: true });
}

// The words two readings of the crop agree on: each word that is not a plate where both readings hold
// it, and of each kind's plates as many as both readings hold, from the first; or none, when a word
// that is not a plate differs.
function agreedWords(first, second, kinds) {
  const plate = ({ word }) => kinds.includes(word);
  const same = (a, b) => a.word === b.word && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
  const others = first.filter((word) => !plate(word));
  const secondOthers = second.filter((word) => !plate(word));
  if (others.length !== secondOthers.length || others.some((word, index) => !same(word, secondOthers[index]))) return null;
  const plates = kinds.flatMap((kind) => {
    const count = Math.min(...[first, second].map((reading) => reading.filter(({ word }) => word === kind).length));
    return first.filter(({ word }) => word === kind).slice(0, count);
  });
  return first.filter((word) => !plate(word) || plates.includes(word));
}

// The camera's own marks over its picture, LIVE and the two meters, each whole inside the picture and
// none over another, at the width the run is recorded.
async function checkCameraMarks(page) {
  const { picture, marks } = await page.evaluate((video) => {
    const movie = document.querySelector(video);
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    return {
      picture: box(movie),
      // Each piece as drawn: the LIVE mark, and each meter on its own, since a meter can run past the
      // row that holds the two.
      marks: [...movie.parentElement.querySelectorAll('[data-live-mark]')].flatMap((mark) => {
        const meters = [...mark.querySelectorAll('[role="status"]')];
        return meters.length > 0
          ? meters.map((meter) => ({ name: meter.getAttribute('aria-label'), ...box(meter) }))
          : [{ name: mark.textContent.trim(), ...box(mark) }];
      }),
    };
  }, ANIMALS_VIDEO);
  assert.ok(marks.length >= 3, `The camera shows ${marks.length} of its marks, not LIVE and its two meters`);
  const px = (value) => value.toFixed(1);
  for (const mark of marks) {
    assert.ok(mark.left >= picture.left - 0.5 && mark.right <= picture.right + 0.5
      && mark.top >= picture.top - 0.5 && mark.bottom <= picture.bottom + 0.5,
    `The camera's mark "${mark.name}" (x ${px(mark.left)} to ${px(mark.right)}) runs past its picture (x ${px(picture.left)} to ${px(picture.right)})`);
  }
  for (const [index, mark] of marks.entries()) {
    for (const other of marks.slice(index + 1)) {
      const apart = mark.right <= other.left + 0.5 || other.right <= mark.left + 0.5
        || mark.bottom <= other.top + 0.5 || other.bottom <= mark.top + 0.5;
      assert.ok(apart, `The camera's mark "${mark.name}" (x ${px(mark.left)} to ${px(mark.right)}) covers "${other.name}" (x ${px(other.left)} to ${px(other.right)})`);
    }
  }
}

// The run of one clip on the Animals page, naming `kinds` and no other. The poster is the first frame
// that holds the plate of `posterKind`, its words read with it.
function animalsRun({ kinds, posterKind, clipSeconds }) {
  return async function record({ page, crop, view, whole, nextFrameAfter, captureFrame }) {
    await settleEdges(page, crop, [ANIMALS_CAMERA]);
    await whole('The Animals page before Start Monitoring');
    // The key is pressed where it stands, so the page does not scroll to it.
    const pressed = await page.evaluate(() => {
      const key = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Start Monitoring');
      key?.click();
      return Boolean(key);
    });
    assert.ok(pressed, 'The Animals page has no Start Monitoring key');
    await page.waitForFunction((video) => {
      const movie = document.querySelector(video);
      return movie?.readyState >= 2 && movie.currentTime > 0 && !movie.paused;
    }, ANIMALS_VIDEO, { timeout: 6 * SECOND }).catch((cause) => {
      throw Object.assign(new Error('The camera did not show its picture within 6 s of Start Monitoring', { cause }), { slowStart: true });
    });
    await checkCameraMarks(page);
    const first = await readAnimals(page);
    assert.ok(first.clipAt < 1.5, `The camera started ${first.clipAt.toFixed(2)} s into the clip`);
    const start = first.at;
    const end = start + view.seconds;
    const named = new Map();
    let poster;
    let words;
    let reading = first;
    // The camera's picture, until the clip has played to its end or as long as the clip lasts: on a
    // busy runner the camera's frames, and its clock, fall behind the run's, and the visits still
    // need three seconds in frame before the run ends. With no poster yet, the camera's last frame
    // stays and the search goes on for up to two seconds more.
    const attempts = [];
    const watching = () => (reading.clipAt < clipSeconds - 0.05 && reading.at < start + clipSeconds + 0.5)
      || (!poster && reading.at < start + clipSeconds + 2.5);
    // Each kind on a plate, at its first showing; no plate holds a number.
    const note = (seenNow) => {
      for (const plate of seenNow.plates) {
        assert.doesNotMatch(plate, /\d|%/, `A plate on the live picture holds a number: ${plate}`);
        if (!named.has(plate)) named.set(plate, { kind: plate, at: seenNow.at, clipAt: Number(seenNow.clipAt.toFixed(3)) });
      }
    };
    while (watching()) {
      note(reading);
      // The page's checks come every two seconds or so and redraw the plates, moving them as the
      // animals move and adding or dropping one, so a frame's words are those two readings around it
      // agree on: every word that is not a plate where it stood, and as many plates of each kind as
      // both readings hold. Up to three attempts follow each other while a plate shows.
      for (let attempt = 0; !poster && attempt < 3 && reading.plates.includes(posterKind); attempt += 1) {
        const failed = (cause) => ({ cause: String(cause?.message ?? cause).split('\n')[0].slice(0, 160) });
        const candidate = await plateWords(page, crop).catch(failed);
        const frame = Array.isArray(candidate) ? await nextFrameAfter(await browserTime(page)) : null;
        const confirmed = frame ? await plateWords(page, crop).catch(failed) : null;
        const agreed = Array.isArray(confirmed) ? agreedWords(candidate, confirmed, kinds) : null;
        if (frame && agreed?.some(({ word }) => word === posterKind)) {
          poster = frame;
          words = agreed;
        } else {
          attempts.push({
            at: Number((reading.at - start).toFixed(2)),
            ...(Array.isArray(candidate) ? { candidate: candidate.map(({ word }) => word).join(' ') } : { candidate }),
            frame: Boolean(frame),
            ...(Array.isArray(confirmed) ? { confirmed: confirmed.map(({ word }) => word).join(' ') } : { confirmed }),
          });
          reading = await readAnimals(page);
          note(reading);
        }
      }
      await sleepUntil(page, reading.at, 0.1);
      reading = await readAnimals(page);
    }
    const seen = [...named.values()];
    assert.deepEqual(seen.map(({ kind }) => kind).sort(), [...kinds].sort(),
      `The Animals page must name ${kinds.join(', ')} and no other kind: ${JSON.stringify(seen)}`);
    assert.ok(poster, `No frame held the ${posterKind} plate with its words: ${JSON.stringify(seen)}; attempts ${JSON.stringify(attempts.slice(-6))}`);

    // The clip has played: the watch is stopped, as a person stops it, so the camera's held last frame
    // is not checked on while the visits are held.
    const stopped = await page.evaluate(() => {
      const key = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Stop Monitoring');
      key?.click();
      return Boolean(key);
    });
    assert.ok(stopped, 'The Animals page has no Stop Monitoring key');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Start Monitoring'),
      null, { timeout: 6 * SECOND });

    // The visits: the list comes into the crop in one jump and stays.
    await scrollSubject(page, ANIMALS_VISITS, crop.y + 8, 0);
    const keep = await page.evaluate(({ visits, room }) => {
      const panel = document.querySelector(visits);
      return panel.getBoundingClientRect().height <= room
        ? [visits]
        : [`${visits} h3`, ...[...panel.querySelectorAll('[data-visit]')].map((visit) => `[data-visit="${visit.dataset.visit}"] [data-visit-kind]`)];
    }, { visits: ANIMALS_VISITS, room: crop.height - 12 });
    await settleEdges(page, crop, keep);
    const listed = (await readAnimals(page)).visits;
    assert.deepEqual([...new Set(listed)].sort(), [...kinds].sort(), `The visits listed differ from the kinds named: ${JSON.stringify(listed)}`);
    const checkVisits = async () => {
      const boxes = await Promise.all(keep.map((selector) => page.locator(selector).first().boundingBox()));
      assert.ok(boxes.every((box) => fits(box, crop)), 'The visits left the frame: ' + JSON.stringify({ boxes, crop }));
      const held = (await readAnimals(page)).visits;
      assert.deepEqual([...new Set(held)].sort(), [...kinds].sort(), `A visit of another kind came in while the visits were held: ${JSON.stringify(held)}`);
      await whole('The held visits');
    };
    await checkVisits();
    const pictureAt = await frameAfter(page, { nextFrameAfter, captureFrame }, await browserTime(page));
    assert.ok(end - pictureAt >= ANIMALS_HOLD_SECONDS - 0.5,
      `The visits did not stay in frame for ${ANIMALS_HOLD_SECONDS - 0.5} seconds: held from ${(pictureAt - start).toFixed(2)} s of ${view.seconds}`);
    await holdThrough(page, end, checkVisits);
    const notices = await page.evaluate(() => window.homeRunNotifications);
    console.log(`Animals ${view.size}-${view.look}: named ${seen.map(({ kind, clipAt }) => `${kind} at clip ${clipAt} s`).join(', ')};`
      + ` visits ${listed.join(', ')}, held from ${(pictureAt - start).toFixed(2)} s`);
    return {
      start, end, poster, posterFrame: poster, words, event: seen[0].at, pictureAt, notices,
      named: seen.map(({ kind, at, clipAt }) => ({ kind, at: Number((at - start).toFixed(3)), clipAt })),
      visits: listed,
    };
  };
}

// The runs, in the home page's order: Lost and Found, then Watching; then the feeding station's,
// which its use page plays.
export const recipes = [
  {
    id: 'lost-found',
    key: 'Lost and Found',
    route: WATCH,
    state: 'sighting',
    clip: 'home/sample-clip.mp4',
    photos: LOST_FOUND_PHOTOS,
    // The microphone hears nothing, so the clip's bark at 0:06 raises no sound alert over the entry.
    microphone: 'silence',
    seconds: 9,
    anchor: '.watch-for',
    settings: {
      ...settings,
      globalSettings: { ...settings.globalSettings, motionSensitivity: 0 },
    },
    description: 'The kitten clip compared with a photo from another day, and a possible sighting.',
    longDescription: [
      '0–2 seconds. Lost and Found holds Toffee’s one saved photo, a kitten lying on a beige carpet.',
      '2–5 seconds. The watch compares the kitten clip, on a grey carpet, with that photo twice a second.',
      '5–9 seconds. A possible sighting asks "Could this be Toffee?" with the camera’s picture beside the saved photo, to check by eye.',
    ],
    prepare: prepareLostFound,
    record: lostFound,
  },
  {
    id: 'watching',
    key: 'Watching',
    route: WATCH,
    state: 'motion-alert',
    clip: 'home/sample-clip.wide.mp4',
    inputOffset: WATCH_CLIP_START,
    settings: {
      ...settings,
      severityCooldowns: { info: 10, low: 10, medium: 10, high: 10, critical: 10 },
    },
    seconds: 9,
    anchor: '.watch-frame__screen',
    description: 'On a kitten clip, the kitten walks past, Motion crosses its line and the alert arrives.',
    longDescription: [
      'The kitten faces the camera on a grey carpet, then gets up and walks past.',
      'Motion crosses its line and a movement alert arrives.',
      'The watch scrolls to Alerts and holds the movement alert and its picture in view.',
    ],
    prepare: prepareWatching,
    record: watching,
    // The use pages show this still before the run plays; the home page shows the run's poster.
    alertStill: {
      description: 'The kitten clip on the watch, with the Motion meter past its line and the new movement alert under it with its picture.',
      take: watchingAlertStill,
    },
  },
  {
    id: 'feeding-station',
    key: 'Feeding station',
    route: ANIMALS,
    state: 'visits',
    clip: 'home/feeding-station-clip.mp4',
    model: true,
    // The clip's ten seconds, then the visits: on a busy runner the page answers the recorder
    // seconds late while the model checks each frame, so the hold is given room past its three seconds.
    seconds: 20,
    anchor: ANIMALS_CAMERA,
    description: 'Cats at a food bowl: the Animals check says cat for each and keeps one entry a visit.',
    longDescription: [
      'The Animals page watches a clip of a white and calico cat eating from a bowl on the ground, with an orange cat at a second bowl behind it.',
      'The camera picture shows a box on each cat the model names, its plate saying Cat. No box carries a number.',
      'Once the clip has played, the watch is stopped and the page scrolls to Recent visits: one entry, Cat, with the time it came into view.',
    ],
    prepare: prepareAnimals,
    record: animalsRun({ kinds: ['Cat'], posterKind: 'Cat', clipSeconds: 9.9 }),
  },
];
