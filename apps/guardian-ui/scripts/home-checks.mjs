// Checks the home page on the built static site in a real browser.
//
// scripts/capture-pictures.mjs runs it for the pull request's own build when
// the home page is among the routes. Each block walks one part of the page as
// a visitor would: the page before any script runs, the header, the look
// switch, the headline, the start key, the recorded runs, the six uses, how it
// works, what stays on the device, the closing block with the price and the QR
// code, the footer and what a search result or a shared link shows. It also saves the page from
// top to bottom at 820 and 1920 pixels in both looks. Every finding is
// printed, and the count of findings is returned; any finding fails the run.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { barredWording, homeWordingInputs } from './home-wording.cjs';
import { checkPublicChrome, starsHanded } from './public-chrome-checks.mjs';
import { homeRunsOf } from './home-run-checks.mjs';

const LOOKS = ['light', 'dark'];
// The H1 and the title say different things: the H1 the lost pet and the old
// phone, the title what the camera detects and where, with the name last.
const HEADLINE = 'Open a web page on an old phone and it watches for your lost pet';
const TITLE = 'Free motion, people and animal detection camera from an old phone or webcam | SafeOS Guardian';
const LEAD = 'The phone becomes a free camera in your browser. It sounds its alert on a possible sighting of your pet, and names cats, dogs, birds and seven other kinds of animal as they come into view.';
// The four jobs under the lead, each a link to its use's page.
const JOBS = [
  ['A lost cat or dog coming back to the door', '/uses/lost-pet/'],
  ['Strays at the food bowl', '/uses/feeding-station/'],
  ['Birds at a feeder or in the yard', '/uses/wildlife/'],
  ['People, motion and sound in a room', '/uses/'],
];
const WAYS_HEADING = 'Computer vision in your browser for motion, people and animal detection';
const STATEMENT = 'SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the camera, so stay within reach.';
const NEEDS_SCRIPT = 'Setup needs JavaScript. The rest of this page reads without it.';
// The calls beside the recorded runs: each link's words, the way its address
// names to setup, and the start line of the dashboard a device whose setup is
// done is sent on to.
const CALLS = [
  ['Watch for your lost pet', 'lost-found', "Start watching uses Lost and Found. Add your pet's photos first."],
  ['Start watching', 'monitor', 'Start watching uses Motion and sound.'],
];
const DESCRIPTION = 'Turn an old phone or webcam into a free camera that shows a possible sighting of your lost pet and names 10 kinds of animal, from cats at a food bowl to birds. '
  + 'SafeOS Guardian also alerts you to motion, loud sound and people, and its open-source computer vision runs in your browser.';
// What each run's poster shows; the caption under the player says what the run does.
const RUN_ALTS = {
  'lost-found': 'A possible sighting in SafeOS Lost and Found: a close-up from the camera beside Toffee’s saved photo of a kitten, over the words Could this be Toffee?',
  watching: 'SafeOS watching a kitten that sits on a grey carpet and faces the camera, with the Motion and Sound meters under the picture both reading Quiet.',
};
const PAGE_COLOURS = { light: 'rgb(248, 249, 250)', dark: 'rgb(11, 19, 27)' };
const PANEL_COLOURS = { light: 'rgb(241, 243, 244)', dark: 'rgb(16, 26, 36)' };
const INK = { light: 'rgb(15, 18, 21)', dark: 'rgb(244, 245, 246)' };
const THEME_COLOURS = { light: '#f8f9fa', dark: '#0b131b' };
// A solid key's fill and label in each look.
const SOLID_KEY = {
  light: { fill: 'rgb(20, 83, 45)', label: 'rgb(255, 255, 255)' },
  dark: { fill: 'rgb(74, 222, 128)', label: 'rgb(11, 19, 27)' },
};
// The repository's star count, when the build was handed one: the GitHub link
// then shows it and is named with it, and the footer's last line says it.
const STARS = starsHanded();
const GITHUB_NAME = STARS ? STARS.name : 'SafeOS on GitHub';
const GITHUB_HEADER_NAME = STARS?.headerName ?? GITHUB_NAME;
// The longest walk takes about fifteen seconds on the CI runner.
const WALK_LIMIT_MS = 180_000;

// Straight and curly apostrophes are one character to a reader; so are a
// space and a non-breaking space.
export const plain = (text) => (text || '').replace(/’/g, "'").replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// A person who has finished setup on this device. Seeded on the first page of
// the visit only: later pages read what the earlier ones left, so a page that
// cleared the saved setup is seen. It has answered the notice about alert
// pictures, as a device that has watched once has.
export const SETUP_DONE = () => {
  if (sessionStorage.getItem('home-checks-seeded')) return;
  sessionStorage.setItem('home-checks-seeded', '1');
  localStorage.setItem('safeos-onboarding', JSON.stringify({ state: {
    isComplete: true, selectedScenario: 'pet',
    acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
  }, version: 0 }));
  localStorage.setItem('guardian-onboarding-complete', 'true');
  localStorage.setItem('safeos-alert-pictures', JSON.stringify({ state: {
    keep: true, deleteAfterDays: 3, noticeAnswered: true, inNotifications: false,
  }, version: 0 }));
};

// Reads what the readability rule measures: every visible piece of text with
// its size, face and contrast against the colour behind it, and every element
// that scrolls sideways.
export function measureText(root) {
  const parse = (value) => {
    const n = (value.match(/[\d.]+/g) || ['0', '0', '0', '0']).map(Number);
    return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
  };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const luminance = (c) => [c.r, c.g, c.b]
    .map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const backgroundOf = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const background = parse(getComputedStyle(node).backgroundColor);
      if (background.a > 0) layers.push(background);
      if (background.a >= 1) break;
    }
    let background = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) background = over(layer, background);
    return background;
  };
  const out = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const words = walker.currentNode.textContent.trim();
    const element = walker.currentNode.parentElement;
    if (!words || !element || seen.has(element)) continue;
    if (element.closest('script, style, [hidden], .sr-only')) continue;
    if (element.closest('details:not([open])') && !element.closest('summary')) continue;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (box.width === 0 || box.height === 0 || style.visibility === 'hidden' || style.clipPath === 'inset(50%)') continue;
    seen.add(element);
    const background = backgroundOf(element);
    const text = over(parse(style.color), background);
    const a = luminance(text);
    const b = luminance(background);
    out.push({
      words: words.slice(0, 40),
      tag: element.tagName.toLowerCase(),
      body: !!element.closest('main') && !!element.closest('h1, h2, h3, p, summary') && !element.closest('a, figcaption, [data-run-caption], [data-run-note], .home-detection__tags'),
      size: parseFloat(style.fontSize),
      face: style.fontFamily,
      weight: style.fontWeight,
      figures: style.fontVariantNumeric,
      contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
    });
  }
  return out;
}

// Reads a picture of words the way the readability rule measures it, in a
// blank page of its own: the ground is the picture's commonest colour; the
// ink is every pixel on the words' side of the ground at 1.5:1 or more; the
// core is the median of the ink's strongest 4 per cent; the strokes are the
// median of the ink at least half way (in contrast) from the ground to the
// core. The strokes' figure keeps the anti-aliased half of each stroke, so a
// thin face reads under its computed colour; it is the figure the minimum is
// held to. Returns null when the picture holds too little ink to read.
export function readStrokes(base64) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('the picture of the words did not load'));
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const drawing = canvas.getContext('2d');
      drawing.drawImage(image, 0, 0);
      const { data, width, height } = drawing.getImageData(0, 0, canvas.width, canvas.height);
      const count = width * height;
      const linear = (value) => { const s = value / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const medianOf = (indexes) => [0, 1, 2].map((channel) => {
        const values = indexes.map((i) => data[i * 4 + channel]).sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
      });
      // The ground: the commonest colour to 16 levels a channel, then the
      // median of every pixel within 12 levels of it.
      const buckets = new Map();
      for (let i = 0; i < count; i += 1) {
        const key = ((data[i * 4] >> 4) << 8) | ((data[i * 4 + 1] >> 4) << 4) | (data[i * 4 + 2] >> 4);
        buckets.set(key, (buckets.get(key) || 0) + 1);
      }
      const top = [...buckets.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const first = medianOf([...Array(count).keys()].filter((i) => (((data[i * 4] >> 4) << 8) | ((data[i * 4 + 1] >> 4) << 4) | (data[i * 4 + 2] >> 4)) === top));
      const ground = medianOf([...Array(count).keys()].filter((i) => [0, 1, 2].every((c) => Math.abs(data[i * 4 + c] - first[c]) <= 12)));
      const groundLight = luminance(...ground);
      const lights = new Float64Array(count);
      let lighter = 0;
      let darker = 0;
      for (let i = 0; i < count; i += 1) {
        lights[i] = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        if (ratio(lights[i], groundLight) >= 1.5) {
          if (lights[i] > groundLight) lighter += 1;
          else darker += 1;
        }
      }
      const wordsLighter = lighter >= darker;
      const ink = new Uint8Array(count);
      for (let i = 0; i < count; i += 1) {
        ink[i] = ratio(lights[i], groundLight) >= 1.5 && (lights[i] > groundLight) === wordsLighter ? 1 : 0;
      }
      // A thin run of rows that is nearly all ink is a rule or an underline, not words.
      if (width >= 40) {
        let start = -1;
        for (let y = 0; y <= height; y += 1) {
          let filled = 0;
          if (y < height) for (let x = 0; x < width; x += 1) filled += ink[y * width + x];
          const full = y < height && filled >= 0.85 * width;
          if (full && start < 0) start = y;
          if (!full && start >= 0) {
            if (y - start <= 4) for (let r = start; r < y; r += 1) ink.fill(0, r * width, (r + 1) * width);
            start = -1;
          }
        }
      }
      const inked = [];
      for (let i = 0; i < count; i += 1) if (ink[i]) inked.push(i);
      if (inked.length < Math.max(20, 0.002 * count)) { resolve(null); return; }
      const distance = (i) => Math.abs(Math.log(ratio(lights[i], groundLight)));
      const distances = inked.map(distance).sort((a, b) => b - a);
      const strongest = Math.max(Math.min(inked.length, 6), Math.round(inked.length * 0.04));
      const cut = distances[strongest - 1];
      const core = medianOf(inked.filter((i) => distance(i) >= cut));
      const coreRatio = ratio(luminance(...core), groundLight);
      const half = inked.filter((i) => distance(i) >= 0.5 * Math.log(coreRatio));
      const strokes = half.length ? medianOf(half) : core;
      resolve({ core: coreRatio, strokes: ratio(luminance(...strokes), groundLight) });
    };
    image.src = `data:image/png;base64,${base64}`;
  });
}

// Allow the browser to paint a newly decoded SVG before taking a screenshot.
const paint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export async function loadHomeQr(page) {
  const qr = page.locator('#start .home-qr img');
  // The exported page keeps its lazy image; the camera captures the whole
  // document at once and needs the image painted even beyond the viewport.
  await qr.evaluate((image) => { image.loading = 'eager'; });
  await qr.scrollIntoViewIfNeeded({ timeout: 15_000 });
  await page.waitForFunction((image) => image.complete && image.naturalWidth > 0,
    await qr.elementHandle(), { timeout: 15_000 });
  await qr.evaluate((image) => image.decode());
  await page.evaluate(paint);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.evaluate(paint);
}

export async function screenshotWithHomeQr(page, options) {
  const qr = await page.locator('#start .home-qr img').evaluate((image, { clip, scale }) => {
    const rect = image.getBoundingClientRect();
    const density = scale === 'css' ? 1 : window.devicePixelRatio;
    return {
      x: Math.round((rect.left + window.scrollX - (clip?.x ?? 0)) * density),
      y: Math.round((rect.top + window.scrollY - (clip?.y ?? 0)) * density),
      width: Math.round(rect.width * density),
      height: Math.round(rect.height * density),
    };
  }, options);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const png = await page.screenshot(options);
    const visible = await page.evaluate(async ({ png, qr }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const drawing = canvas.getContext('2d');
      drawing.imageSmoothingEnabled = false;
      drawing.drawImage(image, qr.x, qr.y, qr.width, qr.height, 0, 0, size, size);
      const { data } = drawing.getImageData(0, 0, size, size);
      let black = 0;
      let white = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const colour = data.slice(i, i + 3);
        if (colour.every((channel) => channel < 32)) black += 1;
        if (colour.every((channel) => channel > 223)) white += 1;
      }
      return black > size * size * 0.12 && white > size * size * 0.25;
    }, { png: png.toString('base64'), qr });
    if (visible) return;
    await page.evaluate(paint);
  }
  throw new Error('The QR code is missing from the captured pixels');
}

async function withOpenDisclosures(page, read) {
  for (const card of await page.locator('.home-detection__card').all()) {
    const id = await card.evaluate((details) => {
      details.open = true;
      return details.dataset.card;
    });
    try {
      await read(id, card.locator('.home-detection__body'));
    } finally {
      await card.evaluate((details) => { details.open = false; });
    }
  }
}

// Read text from each visible CSS range. Canvas glyph extents let the pixel
// sampler tell a short glyph at 18 px from a longer glyph at a smaller size.
function pageWordBoxes(disclosure) {
  const shell = document.querySelector('.visitor-shell');
  const root = disclosure ? shell.querySelector(`[data-card="${disclosure}"] .home-detection__body`) : shell;
  let clip;
  if (disclosure) {
    const rect = root.getBoundingClientRect();
    const x = Math.floor(rect.left + window.scrollX);
    const y = Math.floor(rect.top + window.scrollY);
    clip = {
      x, y,
      width: Math.ceil(rect.right + window.scrollX) - x,
      height: Math.ceil(rect.bottom + window.scrollY) - y,
    };
  }
  const canvas = document.createElement('canvas').getContext('2d');
  const boxes = [];
  const rectangle = (rect) => ({
    x: rect.x + window.scrollX - (clip?.x ?? 0),
    y: rect.y + window.scrollY - (clip?.y ?? 0),
    width: rect.width, height: rect.height,
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (element.closest('script, style, [hidden], .sr-only, .skip-link, #site-menu, svg')) continue;
    if (element.closest('details:not([open])') && !element.closest('summary')) continue;
    const style = getComputedStyle(element);
    if (!element.getClientRects().length || style.visibility === 'hidden' || style.clipPath === 'inset(50%)') continue;
    const body = element.closest('main :is(h1,h2,h3,p,.home-detection__summary,.home-diagram__node,.home-server__list)')
      && !element.closest('a, button, figcaption, [data-run-caption], [data-run-note], .home-detection__tags, .home-diagram__inputs');
    const range = document.createRange();
    canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    for (const word of node.textContent.matchAll(/\S+/g)) {
      const label = word[0];
      range.setStart(node, word.index);
      range.setEnd(node, word.index + label.length);
      const rects = Array.from(range.getClientRects());
      if (!rects.length) continue;
      const metrics = canvas.measureText(label);
      const meaningful = /[\p{L}\p{N}]/u.test(label);
      for (const rect of rects) {
        if (rect.width < 1 || rect.height < 1) continue;
        // A frame's title, or a phone frame's step key, names its run, so the sampler can find each title's letters.
        const runTitle = element.closest('[data-step]')?.dataset.step
          ?? (element.closest('.home-run__title') ? element.closest('[data-player]')?.dataset.player : null);
        boxes.push({
          name: label, type: meaningful ? body ? 'body' : 'label' : 'glyph',
          ...(runTitle ? { runTitle } : {}),
          size: parseFloat(style.fontSize),
          expectedInkHeight: rects.length === 1 ? metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent : null,
          ...rectangle(rect),
        });
      }
    }
  }
  if (clip) return { scale: window.devicePixelRatio, width: clip.width, height: clip.height, clip, boxes };

  for (const element of shell.querySelectorAll('main .home-benefit svg, main .home-use .home-h3 svg, main .home-detection__glyph svg, main .home-diagram__glyph svg, main .home-server__list svg')) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 1 && rect.height > 1) boxes.push({ name: element.closest('li, details').textContent.trim().slice(0, 45), type: 'glyph', ...rectangle(rect) });
  }
  for (const element of shell.querySelectorAll('.home-use__key, .home-diagram__node, .home-detection__card')) {
    const rect = element.getBoundingClientRect();
    // Sample the actual top edge and a strip of its backing colour.
    boxes.push({ name: element.textContent.trim().slice(0, 45), type: 'edge',
      x: rect.x + rect.width / 4 + window.scrollX, y: rect.y - 3 + window.scrollY,
      width: rect.width / 2, height: 4 });
  }
  return { scale: window.devicePixelRatio, width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight, boxes };
}

// Reads the calls under the recorded runs as a visitor sees them: each shown
// frame's call at the end of its caption, under the frame's key row. The
// frames that are not displayed at the page's width are left out.
function readCalls() {
  const region = document.querySelector('.home-runs');
  const line = region.querySelector('.home-run__people');
  const box = (element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  };
  const read = (link) => {
    const style = getComputedStyle(link);
    return {
      words: link.textContent.replace(/\s+/g, ' ').trim(),
      href: link.getAttribute('href'),
      ...box(link),
      targets: [...link.getClientRects()].map((rect) => rect.height),
      lines: link.getClientRects().length,
      size: parseFloat(style.fontSize), weight: style.fontWeight, ink: style.color,
      underline: style.textDecorationLine, underlineColour: style.textDecorationColor, underlineThickness: style.textDecorationThickness,
    };
  };
  const players = [...region.querySelectorAll('.home-run')].filter((player) => player.getClientRects().length > 0).map((player) => {
    const call = player.querySelector('.home-run__call');
    const caption = player.querySelector('.home-run__caption');
    return {
      id: player.dataset.player,
      call: call ? read(call) : null,
      inCaption: Boolean(call && caption?.contains(call)),
      row: box(player.querySelector('.home-run__row')),
      caption: box(caption),
      frame: box(player.querySelector('.home-run__frame')),
      captionInk: getComputedStyle(player.querySelector('[data-run-caption]')).color,
      bottom: player.getBoundingClientRect().bottom,
    };
  });
  const lineStyle = line && getComputedStyle(line);
  return {
    players,
    calls: players.map(({ call }) => call).filter(Boolean),
    captionInk: players[0]?.captionInk,
    playersBottom: Math.max(...players.map(({ bottom }) => bottom)),
    line: line ? {
      words: line.textContent.replace(/\s+/g, ' ').trim(),
      top: line.getBoundingClientRect().top,
      size: parseFloat(lineStyle.fontSize), ink: lineStyle.color,
      rows: Math.round(line.getBoundingClientRect().height / parseFloat(lineStyle.lineHeight)),
      link: line.querySelector('a') ? read(line.querySelector('a')) : null,
      links: [...line.querySelectorAll('a')].map(read),
    } : null,
    steps: region.querySelectorAll('[data-run]').length,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

function readLines(selector) {
  const root = document.querySelector(selector);
  const lines = new Map();
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length; i += 1) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0) continue;
      const top = Math.round(rect.top * 2) / 2;
      lines.set(top, (lines.get(top) || '') + node.data[i]);
    }
  }
  return [...lines].sort(([a], [b]) => a - b).map(([top, text]) => ({ top, text: text.trim() }));
}

export async function checkHomePage(browser, baseUrl, outDir) {
  const problems = [];
  const home = new URL('/', baseUrl).toString();
  const origin = new URL(baseUrl).origin;
  const runResponse = await fetch(new URL('/home/runs/runs.json', baseUrl));
  if (!runResponse.ok) throw Error('The exported home has no run manifest');
  const runRecord = await runResponse.json();
  // The home page's runs; the manifest also holds the feeding station's, which its use page plays.
  const homeRuns = homeRunsOf(runRecord.runs);
  const firstRun = homeRuns[0];
  const fail = (message) => problems.push(message);
  const expect = (ok, message) => { if (!ok) fail(message); };

  const open = async (options, run, { setupDone = false, script = null } = {}) => {
    const { width, height = 844, look = 'light', ...rest } = options;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 768,
      hasTouch: width < 768,
      colorScheme: look,
      ...rest,
    });
    if (setupDone) await context.addInitScript(SETUP_DONE);
    if (script) await context.addInitScript(script);
    const page = await context.newPage();
    // A call that waits on the page for ever (one that waits for an event
    // the page never sends) would hold the job until its own time limit.
    // Each walk gets three minutes; one that runs over is a finding with its
    // name, and closing its context ends the call it was waiting on.
    let limit;
    const ranOver = new Promise((_, reject) => {
      limit = setTimeout(() => reject(new Error(`did not finish in ${WALK_LIMIT_MS / 1000} seconds`)), WALK_LIMIT_MS);
    });
    try {
      await Promise.race([run(page, context), ranOver]);
    } catch (err) {
      fail(`${options.name || 'home page'} at ${width} px, ${look}: ${err.message.split('\n')[0]}`);
    } finally {
      clearTimeout(limit);
      await context.close();
    }
  };
  const visit = (page, address = home) => page.goto(address, { waitUntil: 'networkidle', timeout: 60_000 });
  const sidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  await open({ name: 'home explanation', width: 390 }, async (page) => {
    await visit(page);
    const section = page.locator('#how-it-works');
    const heading = section.getByRole('heading', { name: WAYS_HEADING, exact: true });
    if (!(await heading.isVisible())) throw new Error(`How it works: ${WAYS_HEADING} missing`);
    const cards = section.locator('details');
    if (await cards.count() !== 6) throw new Error('How it works must have six disclosures');
    const first = cards.first();
    await first.locator('summary').press('Space');
    if (!(await first.evaluate((card) => card.open))) throw new Error('Space did not open the first disclosure');
  });

  for (const width of [390, 1440]) {
    await open({ name: 'diagram and disclosure accessibility', width }, async (page, context) => {
      await visit(page);
      const sources = await page.locator('[data-node="lost-found"]').ariaSnapshot();
      expect(/From[\s\S]*Camera[\s\S]*Your pet[’']s photos/.test(sources),
        `diagram at ${width} px: Lost and Found sources missing from the accessibility snapshot`);
      const alert = await page.locator('[data-node="alert"]').ariaSnapshot();
      expect(/From[\s\S]*Motion[\s\S]*People and Animals/.test(alert),
        `diagram at ${width} px: the alert inputs are missing from the accessibility snapshot`);

      const session = await context.newCDPSession(page);
      try {
        const { root } = await session.send('DOM.getDocument');
        const { nodeIds } = await session.send('DOM.querySelectorAll', {
          nodeId: root.nodeId, selector: '.home-detection__card > summary',
        });
        const summaries = await page.locator('.home-detection__card > summary').allInnerTexts();
        expect(nodeIds.length === 6, `disclosures at ${width} px: expected six accessible summaries`);
        for (const [index, nodeId] of nodeIds.entries()) {
          const { nodes: [summary] } = await session.send('Accessibility.getPartialAXTree', {
            nodeId, fetchRelatives: false,
          });
          expect(plain(summary?.name?.value) === plain(summaries[index]),
            `disclosure at ${width} px: Chromium names "${summaries[index]}" as "${summary?.name?.value}"`);
        }
      } finally {
        await session.detach();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // The page reads before any script runs and asks for nothing
  // ---------------------------------------------------------------------------

  for (const look of LOOKS) {
    await open({ name: 'first visit, scripts off', width: 390, look, javaScriptEnabled: false }, async (page) => {
      await visit(page);
      const seen = await page.evaluate((NEEDS) => {
        const visible = (element) => !!element && element.getBoundingClientRect().height > 0 && getComputedStyle(element).visibility !== 'hidden';
        const line = document.getElementById('home-needs-script');
        const statement = document.querySelector('.home-statement');
        let opacity = 1;
        for (let node = document.querySelector('h1'); node; node = node.parentElement) opacity *= parseFloat(getComputedStyle(node).opacity);
        return {
          h1: visible(document.querySelector('h1')),
          lead: visible(document.querySelector('.home-lead')) ? document.querySelector('.home-lead').textContent.replace(/\s+/g, ' ').trim() : '',
          benefits: document.querySelectorAll('.home-benefit').length,
          start: document.querySelector('.home-first a.key--start')?.getAttribute('href'),
          startWords: document.querySelector('.home-first a.key--start')?.textContent.trim(),
          statement: visible(statement),
          line: visible(line) && line.textContent.trim() === NEEDS,
          lineUnderStatement: !!line && !!statement && line.getBoundingClientRect().top >= statement.getBoundingClientRect().bottom,
          sections: [...document.querySelectorAll('main h2')].filter((heading) => visible(heading) && !heading.classList.contains('sr-only')).length,
          footer: visible(document.querySelector('footer nav[aria-label="Site links"]')),
          menu: document.querySelector('nav[aria-label="Site"] .site-header__menu-key')?.getAttribute('href'),
          menuTag: document.querySelector('nav[aria-label="Site"] .site-header__menu-key')?.tagName,
          switchShown: !!document.querySelector('.look-switch'),
          footerStart: document.querySelector('footer nav a')?.textContent.trim(),
          background: getComputedStyle(document.body).backgroundColor,
          opacity,
          // On a phone one frame shows, at the first run, with a step key for each run.
          posters: [...document.querySelectorAll('.home-run__first-poster')].filter(visible).map((poster) => getComputedStyle(poster).backgroundImage),
          labels: [...document.querySelectorAll('.home-runs .home-run__step')].filter(visible).map((title) => title.textContent.trim()),
          captions: [...document.querySelectorAll('.home-runs [data-run-caption]')].filter(visible).map((caption) => caption.textContent.trim()),
          calls: [...document.querySelectorAll('.home-run__call')].filter((link) => link.getClientRects().length > 0)
            .map((link) => `${link.textContent.trim()} ${link.getAttribute('href')}`),
          people: document.querySelector('.home-run__people')?.textContent.replace(/\s+/g, ' ').trim(),
          jobs: [...document.querySelectorAll('.home-first .home-jobs a')]
            .map((link) => `${link.textContent.trim()} ${link.getAttribute('href')}${visible(link) ? '' : ' (not shown)'}`),
          steps: document.querySelectorAll('.home-runs [data-run]').length,
        };
      }, NEEDS_SCRIPT);
      expect(seen.h1 && seen.lead === LEAD && seen.benefits === 0 && seen.statement, `first visit, scripts off, ${look}: the headline, lead or statement is missing, or the benefits show`);
      expect(/^\/setup\/?$/.test(seen.start || '') && seen.startWords === 'Start setup', `first visit, scripts off, ${look}: the start key is "${seen.startWords}" to ${seen.start}`);
      expect(seen.line && seen.lineUnderStatement, `first visit, scripts off, ${look}: "${NEEDS_SCRIPT}" does not show under the statement`);
      expect(seen.sections === 3, `first visit, scripts off, ${look}: ${seen.sections} part headings show, expected 3`);
      expect(seen.footer, `first visit, scripts off, ${look}: the footer's links do not show`);
      expect(seen.menuTag === 'A' && seen.menu === '#site-links', `header, scripts off, ${look}: Menu is a ${seen.menuTag} to ${seen.menu}, not a link to the footer's links`);
      expect(!seen.switchShown, `look switch, scripts off, ${look}: a look switch is shown`);
      expect(seen.footerStart === 'Start setup', `footer, scripts off, ${look}: the footer's start link reads "${seen.footerStart}"`);
      expect(seen.background === PAGE_COLOURS[look], `first visit, scripts off, ${look}: the page is ${seen.background}, not ${PAGE_COLOURS[look]}`);
      expect(seen.opacity === 1, `first visit, scripts off, ${look}: the headline's opacity is ${seen.opacity}`);
      expect(seen.posters.length === 1 && seen.posters[0].includes(firstRun.variants.square[look].poster.webp.path),
        'Scripts off: the phone\'s frame shows the first run\'s poster in ' + look + ': ' + seen.posters.join(', '));
      expect(seen.labels.join(',') === homeRuns.map(({ key }) => key).join(','), 'Scripts off: a step key shows for every run: ' + seen.labels.join(', '));
      expect(seen.captions.join(' | ') === firstRun.description, 'Scripts off: the first run\'s caption shows: ' + seen.captions.join(' | '));
      expect(seen.calls.join(' | ') === `${CALLS[0][0]} /dashboard/?way=${CALLS[0][1]}`
        && seen.people === undefined, `calls, scripts off, ${look}: the links are ${seen.calls.join(' | ')} and the People line reads "${seen.people}"`);
      expect(seen.jobs.join(' | ') === JOBS.map(([words, href]) => `${words} ${href}`).join(' | '),
        `jobs, scripts off, ${look}: the jobs read ${seen.jobs.join(' | ')}`);
      expect(seen.steps === 0, `players, scripts off, ${look}: ${seen.steps} step keys show`);
      // A disclosure opens with scripts off.
      const question = page.locator('details.home-detection__card').nth(1);
      await question.locator('summary').click();
      expect(await question.evaluate((element) => element.open), `disclosures, scripts off, ${look}: a pressed card does not open`);
      await page.screenshot({ path: path.join(outDir, `home-scripts-off-390-${look}.png`), fullPage: true });
    });

    // The main script blocked, scripts on: the page still reads and the line stays.
    await open({ name: 'first visit, main script blocked', width: 390, look }, async (page, context) => {
      await context.route('**/_next/static/chunks/**', (route) => route.abort());
      await page.goto(home, { waitUntil: 'load', timeout: 60_000 });
      // The line comes back once the page has waited five seconds for the app.
      await page.waitForTimeout(7_000);
      const seen = await page.evaluate(() => {
        let opacity = 1;
        for (let node = document.querySelector('h1'); node; node = node.parentElement) opacity *= parseFloat(getComputedStyle(node).opacity);
        const line = document.getElementById('home-needs-script');
        return { opacity, line: !!line && line.getBoundingClientRect().height > 0, h1: document.querySelector('h1')?.textContent.trim() };
      });
      expect(seen.opacity === 1 && plain(seen.h1) === HEADLINE, `first visit, main script blocked, ${look}: the headline is not readable (opacity ${seen.opacity})`);
      expect(seen.line, `first visit, main script blocked, ${look}: "${NEEDS_SCRIPT}" does not show`);
    });
  }

  // Scripts on and the app still loading (a slow phone or connection): the
  // line does not tell this visitor that setup needs JavaScript.
  await open({ name: 'first visit, app still loading', width: 390 }, async (page, context) => {
    await context.route('**/_next/static/chunks/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await route.continue().catch(() => {});
    });
    await page.goto(home, { waitUntil: 'commit', timeout: 60_000 });
    await page.waitForFunction(() => document.getElementById('home-needs-script')?.nextElementSibling?.tagName === 'SCRIPT', null, { timeout: 30_000 });
    const seen = await page.evaluate(() => {
      const line = document.getElementById('home-needs-script');
      return { shown: !!line && line.getBoundingClientRect().height > 0, started: document.documentElement.getAttribute('data-app-started') };
    });
    expect(!seen.shown, `first visit, app still loading: "${NEEDS_SCRIPT}" shows to a visitor whose scripts run (app started: ${seen.started})`);
  });

  function observePermissionRequests() {
    window.homePermissionRequests = [];
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = () => {
        window.homePermissionRequests.push('camera or microphone');
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      };
    }
    if (window.Notification) {
      Notification.requestPermission = () => {
        window.homePermissionRequests.push('notifications');
        return Promise.resolve('denied');
      };
    }
  }

  // Nothing blocked: the line hides once the app has started; every request
  // stays on the site; no cookie; no card or sheet appears, however long the
  // visitor stays, before setup or after it.
  for (const setupDone of [false, true]) {
    await open({ name: 'first visit, requests', width: setupDone ? 390 : 1280, height: setupDone ? 844 : 800 }, async (page, context) => {
      const hosts = new Set();
      context.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'ws:' || url.protocol === 'wss:') hosts.add(url.origin);
      });
      await visit(page);
      await page.waitForTimeout(8_000);
      const elsewhere = [...hosts].filter((host) => host !== origin);
      const permissionRequests = await page.evaluate(() => window.homePermissionRequests);
      expect(permissionRequests.length === 0, `first visit requested permission: ${permissionRequests.join(', ')}`);
      expect(elsewhere.length === 0, `first visit: the page asked ${elsewhere.join(', ')}`);
      expect((await page.evaluate(() => document.cookie)) === '', 'first visit: the page set a cookie');
      expect(await page.locator('#home-needs-script').isHidden(), `first visit: "${NEEDS_SCRIPT}" still shows after the app started`);
      for (const words of ['Enable notifications', 'Install SafeOS', 'Install App']) {
        expect((await page.getByText(words).count()) === 0, `first visit: "${words}" shows on the home page${setupDone ? ' after setup' : ''}`);
      }
    }, { setupDone, script: observePermissionRequests });
  }

  // A saved server address: every request that leaves the site goes to it.
  await open({ name: 'first visit, saved server', width: 1280, height: 800 }, async (page, context) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    await context.route('https://server.example.test/**', (route) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"status":"ok"}' }));
    const hosts = new Set();
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^(https?|wss?):$/.test(url.protocol) && url.origin !== origin) hosts.add(url.host);
    });
    await visit(page);
    await page.waitForTimeout(3_000);
    const others = [...hosts].filter((host) => host !== 'server.example.test');
    expect(others.length === 0, `first visit, saved server: the page asked ${others.join(', ')}`);
    expect(hosts.has('server.example.test'), 'first visit, saved server: the saved address was not checked');
  }, { script: () => localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'https://server.example.test', wsUrl: 'wss://server.example.test/ws' })) });

  // The skip link, the landmarks and the headings.
  await open({ name: 'first visit, skip link', width: 1280, height: 800, look: 'dark' }, async (page) => {
    await visit(page);
    await page.keyboard.press('Tab');
    const skip = await page.evaluate(() => {
      const element = document.activeElement;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { words: element.textContent.trim(), shown: box.width >= 120 && box.height >= 44 && box.top >= 0 && style.opacity === '1' && style.clipPath === 'none', outline: style.outlineStyle, width: Math.round(box.width), height: Math.round(box.height) };
    });
    expect(skip.words === 'Skip to content' && skip.shown, `first visit: the first Tab stop is "${skip.words}", ${skip.width} by ${skip.height} px, shown ${skip.shown}`);
    expect(skip.outline !== 'none', 'first visit: the skip link shows no ring');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id === 'main-content'), 'first visit: Enter on the skip link does not move focus to the main content');
    const marks = await page.evaluate(() => ({
      mains: document.querySelectorAll('main').length,
      h1s: document.querySelectorAll('h1').length,
      navs: [...document.querySelectorAll('nav')].map((nav) => nav.getAttribute('aria-label')),
      footers: document.querySelectorAll('footer').length,
    }));
    expect(marks.mains === 1 && marks.h1s === 1, `first visit: ${marks.mains} main landmarks and ${marks.h1s} H1 headings`);
    expect(marks.navs.join(' | ') === 'Site | Site links', `first visit: the navigation landmarks are ${marks.navs.join(' | ')}`);
    // The Tab order of the header, from a fresh visit: a reload would keep
    // the skip link's #main-content and start Tab there.
    await visit(page);
    const order = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => {
        const element = document.activeElement;
        return element.getAttribute('aria-label') || element.textContent.trim();
      }));
    }
    // The brand links home on the home page too, so it is the first stop after the skip link.
    const wanted = ['Skip to content', 'SafeOS Guardian, home', 'How it works', 'Uses', 'Guides', 'FAQ', 'Privacy', 'About', 'Contact', GITHUB_HEADER_NAME, 'Switch to the light look', 'Start setup'];
    expect(order.join(' > ') === wanted.join(' > '), `header: the Tab order is ${order.join(' > ')}`);
  });

  // No sideways scroll, the readable sizes and contrast, at each width in
  // both looks; the page from top to bottom at 820 and 1920 pixels.
  for (const width of [320, 390, 820, 1280, 1440, 1920]) {
    for (const look of LOOKS) {
      await open({ name: 'first visit, readable', width, height: width >= 1440 ? 900 : width >= 768 ? 800 : 844, look }, async (page) => {
        await visit(page);
        expect((await sidewaysScroll(page)) <= 0, `first visit at ${width} px, ${look}: the page scrolls sideways`);
        if (width === 820 || width === 1920) {
          await loadHomeQr(page);
          expect(await page.locator('.home-qr img').evaluate((image) => image.complete && image.naturalWidth > 0),
            `full page at ${width} px, ${look}: the QR has not loaded`);
          await screenshotWithHomeQr(page, { path: path.join(outDir, `home-${width}-${look}.png`), fullPage: true });
        }
        if (![390, 820, 1280, 1440, 1920].includes(width)) return;

        const shell = await page.locator('.visitor-shell').elementHandle();
        const texts = await page.evaluate(measureText, shell);
        expect(texts.length > 60, `readability at ${width} px, ${look}: only ${texts.length} pieces of text were measured`);
        await withOpenDisclosures(page, async (id, body) => {
          const disclosure = await page.evaluate(measureText, await body.elementHandle());
          expect(disclosure.some((text) => text.body), `readability at ${width} px, ${look}: no CSS readings for ${id}`);
          texts.push(...disclosure);
        });

        const bodySize = width >= 1440 ? 20 : 18;
        for (const text of texts) {
          const where = `at ${width} px, ${look}: "${text.words}"`;
          if (text.size < 16) fail(`readability ${where} is ${text.size} px, under 16`);
          if (/mono/i.test(text.face.split(',')[0])) fail(`readability ${where} is set in ${text.face.split(',')[0]}`);
          if (!['400', '700'].includes(text.weight)) fail(`readability ${where} has weight ${text.weight}`);
          if (text.body && text.tag === 'p' && text.size < bodySize) fail(`readability ${where} is body text at ${text.size} px, under ${bodySize}`);
          if (text.contrast < (text.body ? 12 : 7)) fail(`readability ${where} has contrast ${text.contrast.toFixed(2)}, under ${text.body ? 12 : 7}`);
        }
        // Tabular figures for the numbers only: a word set with them takes
        // Inter's figure-width hyphen ("loud - sound").
        const figures = await page.evaluate(() => {
          const out = { numbers: [], hyphens: [] };
          const walker = document.createTreeWalker(document.querySelector('.visitor-shell'), NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const words = walker.currentNode.textContent;
            const element = walker.currentNode.parentElement;
            if (!element || !words.trim() || element.closest('script, style, [hidden], .sr-only')) continue;
            if (element.getBoundingClientRect().width === 0 || getComputedStyle(element).visibility === 'hidden') continue;
            const tabular = /tabular-nums/.test(getComputedStyle(element).fontVariantNumeric);
            if (/\d/.test(words) && !tabular) out.numbers.push(words.trim().slice(0, 40));
            if (/\p{L}-\p{L}/u.test(words) && tabular) out.hyphens.push(words.trim().slice(0, 40));
          }
          return out;
        });
        for (const words of figures.numbers) fail(`readability at ${width} px, ${look}: "${words}" holds a number without tabular figures`);
        for (const words of figures.hyphens) fail(`readability at ${width} px, ${look}: "${words}" is set with tabular figures, which widen its hyphen`);
      });
    }
  }

  // Pair the full page and each open disclosure with their exact CSS word
  // ranges at both widths and in both looks.
  const readability = [];
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    for (const look of LOOKS) {
      await open({ name: 'readability pictures', width, height, look, deviceScaleFactor: 2, reducedMotion: 'reduce' }, async (page) => {
        await visit(page);
        await page.evaluate(() => document.fonts.ready);
        await loadHomeQr(page);
        expect(await page.locator('.home-qr img').evaluate((image) => image.complete && image.naturalWidth > 0),
          `readability at ${width} px, ${look}: the QR has not loaded`);
        const file = `home-readability-${width}-${look}.png`;
        const sample = await page.evaluate(pageWordBoxes);
        expect(sample.boxes.length > 100, `readability ${file}: only ${sample.boxes.length} ranges`);
        await screenshotWithHomeQr(page, { path: path.join(outDir, file), fullPage: true, scale: 'device', caret: 'hide' });
        const variant = [{ file, ...sample }];
        await withOpenDisclosures(page, async (id) => {
          const file = `home-readability-${id}-${width}-${look}.png`;
          const { clip, ...sample } = await page.evaluate(pageWordBoxes, id);
          await page.screenshot({
            path: path.join(outDir, file), clip, fullPage: true, scale: 'device', caret: 'hide',
            style: 'nav[aria-label="Site"] { visibility: hidden !important; }',
          });
          variant.push({ file, disclosure: id, ...sample });
        });
        readability.push(...variant);
        const titled = new Set(variant.flatMap(({ boxes }) => boxes.map(({ runTitle }) => runTitle)));
        expect(homeRuns.every(({ id }) => titled.has(id)), `readability at ${width} px, ${look}: missing a player title's visible letters`);
        const disclosureIds = await page.locator('.home-detection__card').evaluateAll((cards) => cards.map((card) => card.dataset.card));
        const measured = new Set(variant.filter((entry) => entry.boxes.some((box) => box.type === 'body'))
          .map(({ disclosure }) => disclosure));
        expect(disclosureIds.length === 6 && disclosureIds.every((id) => measured.has(id)),
          `readability at ${width} px, ${look}: missing open disclosure words for ${disclosureIds.filter((id) => !measured.has(id)).join(', ')}`);
        expect(variant.some((entry) => entry.disclosure === 'storage' &&
          entry.boxes.some((box) => box.name === 'privacy' && box.type === 'label')),
        `readability at ${width} px, ${look}: missing the open privacy link`);
      });
    }
  }
  // Each displayed recording uses the recorded crop-relative CSS rectangles.
  // Project through native recorded pixels to the actual image's size on /.
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    const height = width < 768 ? 844 : 900;
    for (const look of LOOKS) {
      await open({ name: 'recorded poster pixels', width, height, look, deviceScaleFactor: 2,
        reducedMotion: 'reduce', serviceWorkers: 'block' }, async (page) => {
        await visit(page);
        await page.evaluate(() => document.fonts.ready);
        for (const run of homeRuns) {
          const variant = run.variants.square[look];
          const posterWords = variant.words.map(({ word }) => word).join(' ');
          if (run.id === 'lost-found') {
            expect(posterWords.includes('Could this be Toffee?'),
              'Lost and Found poster omits the possible sighting’s question at ' + width + ' px, ' + look);
          }
          if (run.id === 'watching') {
            expect(posterWords.includes('Motion') && posterWords.includes('Sound'),
              'Watching poster omits a meter at ' + width + ' px, ' + look);
          }
          // On a phone the one frame shows a run at its step key.
          if (width < 768) {
            const step = page.locator(`.home-run[data-place="phone"] [data-step="${run.id}"]`);
            if ((await step.getAttribute('aria-pressed')) !== 'true') await step.click();
          }
          const poster = page.locator(`.home-run[data-player="${run.id}"]:visible`).locator('.home-run__poster img');
          await page.waitForFunction(({ id, name }) => {
            const shown = [...document.querySelectorAll(`.home-run[data-player="${id}"]`)].find((element) => element.getClientRects().length > 0);
            const image = shown?.querySelector('.home-run__poster img');
            return image?.complete && image.naturalWidth > 0 && new URL(image.currentSrc).pathname.startsWith(name);
          }, { id: run.id, name: '/' + variant.poster.webp.path.replace(/\.webp$/, '') }, { timeout: 15000 });
          await poster.evaluate((image) => image.decode());
          await poster.scrollIntoViewIfNeeded();
          await page.evaluate(paint);
          const frame = await poster.boundingBox();
          if (!frame || !variant.words.length) throw Error('No poster word ranges for ' + run.id);
          const media = variant.poster.webp;
          const display = Math.min(frame.width / media.width, frame.height / media.height);
          const startX = frame.x + (frame.width - media.width * display) / 2;
          const startY = frame.y + (frame.height - media.height * display) / 2;
          const factor = variant.scale * display;
          const boxes = variant.words.map((word) => ({
            name: word.word, type: 'poster', size: word.size * factor,
            expectedInkHeight: word.inkHeight === undefined ? null : word.inkHeight * factor,
            x: startX + word.x * factor, y: startY + word.y * factor,
            width: word.width * factor, height: word.height * factor,
          }));
          const file = 'home-readability-run-' + run.id + '-' + width + '-' + look + '.png';
          await page.screenshot({ path: path.join(outDir, file), scale: 'device', caret: 'hide' });
          readability.push({ file, run: run.id, width, height, scale: 2, boxes });
        }
      });
    }
  }
  await writeFile(path.join(outDir, 'home-readability-boxes.json'), JSON.stringify(readability));

  await open({ name: 'narrow diagram', width: 320 }, async (page) => {
    await visit(page);
    expect((await sidewaysScroll(page)) === 0, '320 px: the page scrolls sideways');
    const columns = await page.locator('.home-diagram__band').evaluateAll((bands) =>
      bands.every((band) => new Set([...band.children].map((node) => Math.round(node.getBoundingClientRect().left))).size === 1)
    );
    expect(columns, '320 px: the diagram is in more than one column');
  });

  // Text at 200 per cent with the spacing overrides: nothing scrolls sideways
  // and the header keeps one row.
  for (const width of [320, 390, 820, 1280]) {
    await open({ name: 'first visit, larger text', width, height: 800 }, async (page) => {
      await visit(page);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; } * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }' });
      await page.waitForTimeout(500);
      expect((await sidewaysScroll(page)) <= 0, `larger text at ${width} px: the page scrolls sideways`);
      const row = await page.evaluate(() => {
        const stacked = (group) => {
          const children = [...group.children].map((child) => child.getBoundingClientRect());
          return children.every((box, index) => index === 0 ||
            (Math.abs(box.left - children[0].left) < 1 && box.top >= children[index - 1].bottom - 0.5));
        };
        const bar = document.querySelector('nav[aria-label="Site"] .site-header__bar');
        const tops = [...bar.querySelectorAll('a, button')].filter((element) => element.getBoundingClientRect().width > 0)
          .map((element) => { const box = element.getBoundingClientRect(); return Math.round(box.top + box.height / 2); });
        const cut = [...document.querySelectorAll('main a.key, main .link-row, main .home-run__call, main summary')].filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.textContent.trim());
        const wordmark = bar.querySelector('.wordmark');
        // Each shown frame: its key row one row, and its call whole on the screen at the end of its caption.
        const frames = [...document.querySelectorAll('.home-runs .home-run')].filter((player) => player.getClientRects().length > 0);
        return {
          calls: frames.length >= 1 && frames.every((player) => {
            const parts = [...player.querySelector('.home-run__row').children].filter((part) => part.getClientRects().length > 0)
              .map((part) => part.getBoundingClientRect().top);
            const call = player.querySelector('.home-run__call');
            const box = call.getBoundingClientRect();
            return parts.every((top) => Math.abs(top - parts[0]) < 1) && call.getClientRects().length === 1
              && box.left >= -0.5 && box.right <= document.documentElement.clientWidth + 0.5;
          }),
          rows: new Set(tops).size,
          over: bar.scrollWidth > bar.clientWidth + 1,
          menu: !!document.querySelector('.site-header__menu-key')?.getBoundingClientRect().width,
          cut,
          diagramStacks: [...document.querySelectorAll('.home-diagram__band')].every(stacked),
          cardsStack: stacked(document.querySelector('.home-detection__cards')),
          closingInside: [...document.querySelectorAll('#start a, #start img')].every((element) => {
            const box = element.getBoundingClientRect();
            return box.left >= -0.5 && box.right <= document.documentElement.clientWidth + 0.5;
          }),
          wordmark: !!wordmark && wordmark.getBoundingClientRect().width > 0 && getComputedStyle(wordmark).visibility !== 'hidden',
        };
      });
      expect(row.rows === 1 && !row.over, `header, larger text at ${width} px: the header is not one row`);
      // The row keeps the mark, the wordmark, the look switch and Menu; only
      // the links move into the Menu. At 320 px a Menu key in 200 per cent
      // text leaves no room for the wordmark beside the look switch.
      if (width >= 390) expect(row.wordmark, `header, larger text at ${width} px: the wordmark left the row`);
      else console.log(`header, larger text at ${width} px: the wordmark is ${row.wordmark ? 'in' : 'out of'} the row`);
      expect(row.diagramStacks, `larger text at ${width} px: diagram has not stacked`);
      expect(row.cardsStack, `larger text at ${width} px: the six cards have not stacked`);
      expect(row.closingInside, `larger text at ${width} px: a link, key or the QR code of the closing block runs off the screen`);
      if (width === 820) expect(row.menu, 'header, larger text at 820 px: the links did not move into the Menu');
      expect(row.cut.length === 0, `larger text at ${width} px: cut labels: ${row.cut.join(', ')}`);
      expect(row.calls, `calls, larger text at ${width} px: a frame's key row wraps or its call is not whole on the screen`);
      await page.screenshot({ path: path.join(outDir, `home-larger-text-${width}-light.png`) });
    });
  }

  // Scripts off, text at 200 per cent: nothing can move the links into the
  // Menu, so they scroll sideways inside the row; the page does not, and
  // every key of the header stays on the screen.
  for (const width of [820, 1280]) {
    await open({ name: 'header, scripts off, larger text', width, height: 800, javaScriptEnabled: false }, async (page) => {
      await visit(page);
      // page.addStyleTag waits for the style element's load event, which a
      // page with scripts off never sends; the element is added directly.
      await page.evaluate(() => {
        const style = document.createElement('style');
        style.textContent = 'html { font-size: 200% !important; }';
        document.head.appendChild(style);
      });
      await page.waitForTimeout(300);
      expect((await sidewaysScroll(page)) <= 0, `header, scripts off, larger text at ${width} px: the page scrolls sideways`);
      const row = await page.evaluate(() => {
        const screen = document.documentElement.clientWidth;
        const bar = document.querySelector('nav[aria-label="Site"] .site-header__bar');
        const links = bar.querySelector('.site-header__links');
        const shown = [...bar.querySelectorAll('a, button')].filter((element) => element.getBoundingClientRect().width > 0);
        const off = shown.filter((element) => {
          const box = element.getBoundingClientRect();
          return (box.left < -0.5 || box.right > screen + 0.5) && !links.contains(element);
        }).map((element) => element.getAttribute('aria-label') || element.textContent.trim());
        const linksBox = links.getBoundingClientRect();
        return {
          off,
          over: bar.scrollWidth > bar.clientWidth + 1,
          linksInside: linksBox.left >= -0.5 && linksBox.right <= screen + 0.5,
          linksScroll: links.scrollWidth <= links.clientWidth + 1 || getComputedStyle(links).overflowX === 'auto',
        };
      });
      expect(row.off.length === 0 && !row.over, `header, scripts off, larger text at ${width} px: ${row.off.join(', ') || 'the row'} runs off the screen`);
      expect(row.linksInside && row.linksScroll, `header, scripts off, larger text at ${width} px: the links do not stay inside the row (inside ${row.linksInside}, scroll ${row.linksScroll})`);
    });
  }

  // ---------------------------------------------------------------------------
  // Visitor header
  // ---------------------------------------------------------------------------

  for (const width of [320, 360, 390, 430, 480, 768, 820, 1024, 1280, 1440, 1920]) {
    for (const look of LOOKS) {
      await open({ name: 'header, header', width, height: 800, look }, async (page) => {
        await visit(page);
        const header = page.locator('nav[aria-label="Site"]');
        if (look === 'light') await header.screenshot({ path: path.join(outDir, `header-${width}-light.png`) });
        const found = await header.evaluate((nav, githubName) => {
          const out = [];
          const bar = nav.querySelector('.site-header__bar');
          const barBox = bar.getBoundingClientRect();
          const screen = document.documentElement.clientWidth;
          const phone = screen < 768;
          const height = phone ? 56 : 64;
          if (Math.abs(barBox.height - height) > 0.5) out.push(`the bar is ${Math.round(barBox.height)} px tall, not ${height}`);
          const controls = [...bar.querySelectorAll('a, button')].filter((element) => element.getBoundingClientRect().width > 0 && getComputedStyle(element).visibility !== 'hidden');
          const names = controls.map((element) => element.getAttribute('aria-label') || element.textContent.trim());
          const centres = new Set(controls.map((element) => { const box = element.getBoundingClientRect(); return Math.round(box.top + box.height / 2); }));
          if (centres.size !== 1) out.push(`its items sit on ${centres.size} rows`);
          for (const element of controls) {
            const box = element.getBoundingClientRect();
            const name = element.getAttribute('aria-label') || element.textContent.trim();
            if (box.left < -0.5 || box.right > screen + 0.5) out.push(`${name} runs off the screen`);
            if (box.height < 43.5) out.push(`${name} is ${Math.round(box.height)} px tall`);
          }
          const brand = 'SafeOS Guardian, home';
          const want = phone ? [brand, githubName, 'Switch to the dark look|Switch to the light look', 'Menu']
            : screen < 1024 ? [brand, 'How it works', 'Uses', 'Guides', 'FAQ', githubName, 'Switch to the dark look|Switch to the light look', 'Start setup']
              : screen < 1280 ? [brand, 'How it works', 'Uses', 'Guides', 'FAQ', 'Privacy', githubName, 'Switch to the dark look|Switch to the light look', 'Start setup']
                : [brand, 'How it works', 'Uses', 'Guides', 'FAQ', 'Privacy', 'About', 'Contact', githubName, 'Switch to the dark look|Switch to the light look', 'Start setup'];
          if (names.length !== want.length || names.some((name, i) => !want[i].split('|').includes(name))) out.push(`its items are ${names.join(', ')}`);
          if (nav.querySelector('[aria-label="Help"], [aria-label*="otification"]')) out.push('it holds a bell or a shortcuts key');
          const links = nav.querySelector('.site-header__links');
          if (!phone) {
            const box = links.getBoundingClientRect();
            const centre = box.left + box.width / 2;
            if (screen >= 1440 && Math.abs(centre - screen / 2) > 2) out.push(`the links are centred at ${Math.round(centre)} of ${screen}`);
            if (screen < 1440 && centre > screen / 2) out.push('the links do not follow the mark');
          }
          if (getComputedStyle(nav).boxShadow !== 'none') out.push('the bar draws a line in the first screen');
          return out;
        }, GITHUB_HEADER_NAME);
        for (const p of found) fail(`header at ${width} px, ${look}: ${p}`);
        await page.keyboard.press('Tab');
        const headerKeys = await header.locator('.site-header__bar :is(a,button):visible').all();
        for (const key of headerKeys) {
          const focus = await key.evaluate((control) => {
            control.focus();
            const style = getComputedStyle(control);
            const rect = control.getBoundingClientRect();
            return { active: document.activeElement === control, ring: style.outlineWidth, offset: style.outlineOffset,
              covered: document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('a,button') !== control };
          });
          expect(focus.active && focus.ring === '2px' && focus.offset === '2px' && !focus.covered,
            `header at ${width} px, ${look}: ${await key.textContent()} focus ${JSON.stringify(focus)}`);
        }
        expect((await sidewaysScroll(page)) <= 0, `header at ${width} px, ${look}: the page scrolls sideways`);
        // Once the page has moved under the bar, a 1 px line in the line colour.
        await page.evaluate(() => window.scrollTo(0, 600));
        await page.waitForFunction(() => getComputedStyle(document.querySelector('nav[aria-label="Site"]')).boxShadow !== 'none', null, { timeout: 5_000 })
          .catch(() => fail(`header at ${width} px, ${look}: no line under the bar once the page has moved under it`));
      });
    }
  }

  for (const look of LOOKS) {
    await open({ name: 'header, Menu', width: 390, look }, async (page) => {
      await visit(page);
      const key = page.locator('nav[aria-label="Site"] button.site-header__menu-key');
      const menu = page.locator('#site-menu');
      const sizes = await page.evaluate(() => {
        const look = document.querySelector('.look-switch').getBoundingClientRect();
        const menuKey = document.querySelector('.site-header__menu-key').getBoundingClientRect();
        return { look: [look.width, look.height], key: [menuKey.width, menuKey.height], gap: menuKey.left - look.right };
      });
      expect(sizes.look[0] === 44 && sizes.look[1] === 44, `look switch: the look switch is ${sizes.look.join(' by ')} px`);
      expect(sizes.key[0] >= 64 && sizes.key[1] >= 44, `header: the Menu key is ${sizes.key.join(' by ')} px`);
      expect(Math.abs(sizes.gap - 8) < 0.5, `header: the look switch and Menu are ${sizes.gap} px apart`);
      await key.click();
      await menu.waitFor({ timeout: 5_000 });
      const opened = await page.evaluate(() => {
        const menuKey = document.querySelector('.site-header__menu-key');
        const rows = [...document.querySelectorAll('#site-menu a')];
        return {
          words: [...menuKey.querySelectorAll('.menu-key__words span')].filter((span) => getComputedStyle(span).visibility !== 'hidden').map((span) => span.textContent).join(''),
          name: menuKey.getAttribute('aria-label'),
          expanded: menuKey.getAttribute('aria-expanded'),
          controls: menuKey.getAttribute('aria-controls'),
          width: menuKey.getBoundingClientRect().width,
          rows: rows.map((row) => row.textContent.trim()),
          heights: rows.map((row) => Math.round(row.getBoundingClientRect().height)),
          animation: getComputedStyle(document.getElementById('site-menu')).animationName,
        };
      });
      expect(opened.words === 'Close' && opened.name === 'Close menu' && opened.expanded === 'true' && opened.controls === 'site-menu',
        `header: the open Menu key shows "${opened.words}", is named "${opened.name}", aria-expanded ${opened.expanded}`);
      expect(Math.abs(opened.width - sizes.key[0]) < 0.5, `header: the Menu key changes width when open (${sizes.key[0]} to ${opened.width})`);
      const wantedRows = `Start setup, How it works, Uses, Guides, FAQ, Privacy, About, Contact, Blog, ${STARS ? GITHUB_NAME : 'GitHub'}`;
      expect(opened.rows.join(', ') === wantedRows, `header: the Menu's rows are ${opened.rows.join(', ')}`);
      expect(opened.heights.every((height) => height >= 48), `header: the Menu's rows are ${opened.heights.join(', ')} px tall`);
      expect(opened.animation === 'site-menu-in', `header: the Menu panel's animation is ${opened.animation}`);
      // The picture shows the Menu as a visitor reads it, after its fade.
      await menu.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)).then(() => true));
      const drawn = await menu.evaluate((element) => ({
        opacity: getComputedStyle(element).opacity,
        fading: element.getAnimations().filter((animation) => animation.playState === 'running').length,
      }));
      expect(drawn.opacity === '1' && drawn.fading === 0, `header: the open Menu is pictured while its panel fades in (opacity ${drawn.opacity})`);
      await page.screenshot({ path: path.join(outDir, `home-menu-open-390-${look}.png`) });
      await page.keyboard.press('Escape');
      expect(await menu.isHidden(), 'header: Escape leaves the Menu open');
      expect(await key.evaluate((element) => element === document.activeElement), 'header: after Escape, focus is not on the Menu key');
      await key.click();
      await menu.waitFor({ timeout: 5_000 });
      await page.mouse.click(8, 760);
      expect(await menu.isHidden(), 'header: a press outside leaves the Menu open');
      expect(await key.evaluate((element) => element === document.activeElement), 'header: after a press outside, focus is not on the Menu key');
    });
  }

  // The Menu on a short screen scrolls inside itself; with reduced motion it shows at once.
  await open({ name: 'header, short screen', width: 320, height: 300, reducedMotion: 'reduce' }, async (page) => {
    await visit(page);
    await page.locator('nav[aria-label="Site"] button.site-header__menu-key').click();
    const menu = page.locator('#site-menu');
    await menu.waitFor({ timeout: 5_000 });
    const last = await menu.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      const rows = [...element.querySelectorAll('a')];
      const box = rows[rows.length - 1].getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, screen: window.innerHeight, duration: getComputedStyle(element).animationDuration, name: getComputedStyle(element).animationName };
    });
    expect(last.bottom <= last.screen + 0.5 && last.top >= 0, `header at 320 by 300: the Menu's last row sits at ${Math.round(last.top)} to ${Math.round(last.bottom)} of ${last.screen} px and the Menu does not scroll to it`);
    expect(last.name === 'none' || parseFloat(last.duration) < 0.001, `header, reduced motion: the Menu panel still fades (${last.name}, ${last.duration})`);
  });

  // How it works, Guides, FAQ, Privacy, About and Contact open with their own H1 and the same header and footer.
  await open({ name: 'header, links', width: 1280, height: 800 }, async (page) => {
    await visit(page);
    const footerGroups = await page.evaluate(() => [...document.querySelectorAll('footer h2')].map((heading) => heading.textContent.trim()).join(', '));
    for (const [link, address] of [['How it works', '/how-it-works/'], ['Guides', '/guides/'], ['FAQ', '/faq/'], ['Privacy', '/privacy/'], ['About', '/about/'], ['Contact', '/contact/']]) {
      await visit(page);
      await Promise.all([
        page.waitForURL((url) => url.pathname === address, { timeout: 15_000 }),
        page.locator('nav[aria-label="Site"] .site-header__links').getByRole('link', { name: link, exact: true }).click(),
      ]);
      await page.locator('h1').first().waitFor({ timeout: 15_000 });
      const there = await page.evaluate(() => ({
        current: document.querySelector('nav[aria-label="Site"] [aria-current="page"]')?.textContent.trim(),
        groups: [...document.querySelectorAll('footer h2')].map((heading) => heading.textContent.trim()).join(', '),
        h1: document.querySelector('h1')?.textContent.trim(),
      }));
      expect(there.current === link, `header: on ${address} the link of the page being read is "${there.current}"`);
      expect(there.groups === footerGroups, `footer: ${address} has the footer groups ${there.groups}`);
      expect(!!there.h1 && there.h1 !== HEADLINE, `header: ${address} has no H1 of its own`);
    }
    await visit(page);
    const github = page.locator('nav[aria-label="Site"]').getByRole('link', { name: 'SafeOS on GitHub' });
    expect((await github.getAttribute('href')) === 'https://github.com/framerslab/safeos' && !(await github.getAttribute('target')),
      'header: the GitHub link does not open the repository in the same tab');
  });

  // After setup the start key reads "Open dashboard" in the header, the first
  // screen, the closing block, the Menu and the footer.
  for (const width of [390, 1280]) {
    await open({ name: 'start key, setup done', width, height: width === 390 ? 844 : 800 }, async (page) => {
      await visit(page);
      await page.getByText('Setup is done on this device.', { exact: true }).waitFor({ timeout: 10_000 });
      const seen = await page.evaluate(() => ({
        first: [...document.querySelectorAll('.home-first a')].map((a) => `${a.textContent.trim()} ${a.getAttribute('href')}`),
        closing: document.querySelector('.home-closing a.key--start')?.textContent.trim(),
        footer: document.querySelector('footer nav a')?.textContent.trim(),
        header: document.querySelector('.site-header__start')?.textContent.trim(),
        menu: document.querySelector('#site-menu a')?.textContent.trim(),
        h1: document.querySelector('h1').textContent.trim(),
      }));
      // The first screen's links after the four jobs: the start key, How it works beside it, then Run setup again.
      const keys = seen.first.filter((link) => !JOBS.some(([words]) => link.startsWith(`${words} `)));
      expect(/^Open dashboard \/dashboard\/?$/.test(keys[0] || '') && /^How it works \/how-it-works\/?$/.test(keys[1] || '')
        && /^Run setup again \/setup\/?\?again=1$/.test(keys[2] || ''),
        `start key, setup done at ${width} px: the first screen's keys are ${seen.first.join(' | ')}`);
      expect([seen.closing, seen.footer, seen.header, seen.menu].every((words) => words === 'Open dashboard'),
        `start key, setup done at ${width} px: the start links read ${[seen.closing, seen.footer, seen.header, seen.menu].join(', ')}`);
      expect(plain(seen.h1) === HEADLINE, 'headline, setup done: the headline changed');
      await page.screenshot({ path: path.join(outDir, `home-setup-done-${width}-light.png`) });
      // "Run setup again" opens setup at its first step and stays there.
      await Promise.all([
        page.waitForURL((url) => /^\/setup\/?$/.test(url.pathname), { timeout: 15_000 }),
        page.getByRole('link', { name: 'Run setup again', exact: true }).click(),
      ]);
      await page.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).waitFor({ timeout: 15_000 });
      await page.waitForTimeout(2_000);
      const address = new URL(page.url());
      expect(/^\/setup\/?$/.test(address.pathname) && address.search === '?again=1', `start key: "Run setup again" ended at ${address.pathname}${address.search}`);
      const kept = await page.evaluate(() => ({
        complete: JSON.parse(localStorage.getItem('safeos-onboarding') || '{}').state?.isComplete ?? null,
        flag: localStorage.getItem('guardian-onboarding-complete'),
      }));
      expect(kept.complete === true && kept.flag === 'true', `start key: opening "Run setup again" changed the saved setup (${JSON.stringify(kept)})`);
      // Nothing was reset: the home page still says setup is done, and setup
      // with no parameter goes on to the dashboard.
      await visit(page);
      await page.getByText('Setup is done on this device.', { exact: true }).waitFor({ timeout: 10_000 });
      await page.goto(new URL('/setup/', baseUrl).toString(), { waitUntil: 'load' });
      await page.waitForURL((url) => /^\/dashboard\/?$/.test(url.pathname), { timeout: 15_000 })
        .catch(() => fail('start key: setup with no parameter does not go on to the dashboard after setup is done'));
    }, { setupDone: true });
  }

  // ---------------------------------------------------------------------------
  // Look switch
  // ---------------------------------------------------------------------------

  // Presses the look switch and reads every frame from the press on: in the
  // first frame the page shows the new look, each solid key shown already has
  // the new look's fill and label.
  const pressLookSwitch = async (page, look, width) => {
    const other = look === 'light' ? 'dark' : 'light';
    await page.evaluate((want) => {
      window.__lookFrames = null;
      const keys = () => [...document.querySelectorAll('.key--solid')].filter((key) => key.getClientRects().length > 0);
      const read = () => {
        if (getComputedStyle(document.body).backgroundColor === want) {
          window.__lookFrames = keys().map((key) => ({
            name: key.textContent.trim(),
            fill: getComputedStyle(key).backgroundColor,
            label: getComputedStyle(key).color,
          }));
          return;
        }
        requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }, PAGE_COLOURS[other]);
    await page.getByRole('button', { name: `Switch to the ${other} look`, exact: true }).click();
    await page.getByRole('button', { name: `Switch to the ${look} look`, exact: true }).waitFor({ timeout: 5_000 });
    await page.waitForFunction(() => window.__lookFrames !== null, null, { timeout: 5_000 })
      .catch(() => fail(`look switch, ${width}: the page never showed the new look in a frame`));
    const firstFrame = (await page.evaluate(() => window.__lookFrames)) || [];
    expect(firstFrame.length > 0, `look switch, ${width}: no solid key is shown`);
    for (const solid of firstFrame) {
      expect(solid.fill === SOLID_KEY[other].fill && solid.label === SOLID_KEY[other].label,
        `look switch, ${width}: in the first frame of the ${other} look, "${solid.name}" is ${solid.label} on ${solid.fill}, not ${SOLID_KEY[other].label} on ${SOLID_KEY[other].fill}`);
    }
  };

  for (const look of LOOKS) {
    const other = look === 'light' ? 'dark' : 'light';
    await open({ name: 'look switch, look switch', width: 390, look, reducedMotion: 'reduce' }, async (page) => {
      await visit(page);
      await page.waitForFunction(() => document.querySelector('.home-run__poster img')?.complete);
      const state = () => page.evaluate(() => ({
        background: getComputedStyle(document.body).backgroundColor,
        scheme: document.documentElement.style.colorScheme,
        theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.getAttribute('content')).join(','),
        said: document.querySelector('.site-header [role="status"]')?.textContent.trim(),
        poster: document.querySelector('.home-run__poster img')?.currentSrc,
      }));
      const before = await state();
      expect(before.background === PAGE_COLOURS[look], `look switch: with the device set to ${look} the page is ${before.background}`);
      await pressLookSwitch(page, look, 390);
      const after = await state();
      expect(after.background === PAGE_COLOURS[other], `look switch: after a press the page is ${after.background}, not ${PAGE_COLOURS[other]}`);
      expect(after.said === `${other === 'dark' ? 'Dark' : 'Light'} look on`, `look switch: the press announced "${after.said}"`);
      // Every theme-color tag the page carries reads the chosen look's colour.
      expect(after.scheme === other && !!after.theme && after.theme.split(',').every((colour) => colour === THEME_COLOURS[other]),
        `look switch: after a press color-scheme is ${after.scheme} and theme-color ${after.theme}`);
      await page.waitForFunction((look) => document.querySelector('.home-run__poster img')?.currentSrc.endsWith('-' + look + '.webp'), other);
      await page.screenshot({ path: path.join(outDir, `home-after-look-switch-390-${look}.png`) });
      // The choice is kept: a reload and another page are in the chosen look.
      await page.reload({ waitUntil: 'networkidle' });
      expect((await state()).background === PAGE_COLOURS[other], 'look switch: the chosen look is lost on reload');
      await visit(page, new URL('/faq/', baseUrl).toString());
      expect(await page.evaluate((want) => document.documentElement.classList.contains(want), other), 'look switch: the FAQ page is not in the chosen look');
      // Space and Enter press the key.
      await visit(page);
      await page.getByRole('button', { name: `Switch to the ${look} look`, exact: true }).focus();
      await page.keyboard.press('Space');
      await page.getByRole('button', { name: `Switch to the ${other} look`, exact: true }).waitFor({ timeout: 5_000 });
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: `Switch to the ${look} look`, exact: true }).waitFor({ timeout: 5_000 });
    });

    // At 1280 pixels the header's start key is shown beside the first
    // screen's: both turn in the frame the page turns.
    await open({ name: 'look switch, 1280', width: 1280, look }, async (page) => {
      await visit(page);
      await pressLookSwitch(page, look, 1280);
      await page.screenshot({ path: path.join(outDir, `home-after-look-switch-1280-${look}.png`) });
    });

    // A browser that refuses storage: the look changes for the visit and no error shows.
    await open({ name: 'look switch, storage refused', width: 390, look }, async (page) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await visit(page);
      await page.getByRole('button', { name: `Switch to the ${other} look`, exact: true }).click();
      await page.waitForFunction((want) => getComputedStyle(document.body).backgroundColor === want, PAGE_COLOURS[other], { timeout: 5_000 })
        .catch(() => fail('look switch, storage refused: the look does not change'));
      expect(errors.length === 0, `look switch, storage refused: the page reported ${errors.join('; ')}`);
      expect(await page.locator('h1').isVisible(), 'first visit, storage refused: the page does not read');
    }, { script: () => {
      // This browser will not store the look choice.
      const store = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(key, value) {
        if (key === 'guardian-theme') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return store.call(this, key, value);
      };
    } });
  }

  // ---------------------------------------------------------------------------
  // The two runs: Lost and Found, then Watching.
  // ---------------------------------------------------------------------------

  // From 768 px each run has a frame of its own, Lost and Found on the left,
  // with its title on the row under its recording; on a phone one frame holds
  // both, with a step key each on that row, the run on screen pressed. Each
  // frame's Play or Pause key stands at the start of that row, 44 px or more,
  // under the recording. Each run plays its own square recording, muted, once
  // its frame is in view; on a phone the second plays at its step key.
  for (const width of [390, 1280]) {
    for (const look of LOOKS) {
      await open({ name: 'both demos', width, height: width >= 768 ? 800 : 844, look,
        reducedMotion: 'no-preference', serviceWorkers: 'block' }, async (page) => {
        await visit(page);
        const at = `at ${width} px, ${look}`;
        const region = page.locator('section[aria-label="Recorded runs of SafeOS Guardian"]');
        const seen = await region.evaluate((section) => {
          const box = (element) => {
            const rect = element?.getBoundingClientRect();
            return rect ? { left: rect.left, right: rect.right, top: rect.top + scrollY, bottom: rect.bottom + scrollY, width: rect.width, height: rect.height } : null;
          };
          return {
            steps: section.querySelectorAll('[data-run]').length,
            players: [...section.querySelectorAll('[role="group"][data-player]')].filter((player) => player.getClientRects().length > 0).map((player) => {
              const frame = player.querySelector('.home-run__frame');
              const row = player.querySelector('.home-run__row');
              const key = row?.querySelector('.home-run__toggle');
              const recording = player.querySelector('.home-run__screen') ?? frame;
              const title = document.getElementById(player.getAttribute('aria-labelledby') ?? '');
              const titleStyle = title && getComputedStyle(title);
              return {
                id: player.dataset.player,
                runs: player.dataset.runs,
                title: title?.textContent.trim(),
                titleShown: Boolean(title && title.getBoundingClientRect().height > 0 && titleStyle.visibility !== 'hidden'),
                titleSize: titleStyle ? parseFloat(titleStyle.fontSize) : 0,
                stepKeys: [...(row?.querySelectorAll('button.home-run__step') ?? [])].map((step) => `${step.textContent.trim()} ${step.getAttribute('aria-pressed')}`),
                videos: frame?.querySelectorAll('video').length ?? 0,
                keysInFrame: frame?.querySelectorAll('button, a').length ?? 0,
                frame: box(frame),
                recording: box(recording),
                key: key ? { words: key.textContent.trim(), label: key.getAttribute('aria-label'), ...box(key) } : null,
              };
            }),
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        expect(seen.steps === 0, `both demos ${at}: the region holds ${seen.steps} [data-run] sections`);
        const ids = homeRuns.map(({ id }) => id);
        if (width >= 768) {
          expect(seen.players.map(({ runs }) => runs).join(',') === ids.join(','),
            `both demos ${at}: the frames play ${seen.players.map(({ runs }) => runs).join(', ') || 'nothing'}`);
          const [lostFound, watching] = seen.players;
          if (lostFound?.frame && watching?.frame) {
            expect(lostFound.frame.right <= watching.frame.left && Math.abs(lostFound.frame.top - watching.frame.top) < 1,
              `both demos ${at}: Lost and Found and Watching are not side by side, Lost and Found on the left`);
          }
        } else {
          expect(seen.players.length === 1 && seen.players[0].runs === ids.join(' '),
            `both demos ${at}: the phone shows ${seen.players.map(({ runs }) => runs).join(', ') || 'nothing'}`);
          expect(seen.players[0]?.stepKeys.join(', ') === homeRuns.map(({ key }, index) => `${key} ${index === 0}`).join(', '),
            `both demos ${at}: the step keys read ${seen.players[0]?.stepKeys.join(', ')}`);
        }
        for (const player of seen.players) {
          const run = homeRuns.find(({ id }) => id === player.id);
          expect(player.titleShown && player.title === run?.key && player.titleSize >= 14,
            `both demos ${at}: ${player.id} shows the title "${player.title}" at ${player.titleSize} px`);
          expect(player.videos === 1 && player.keysInFrame === 0 && player.frame?.width > 0 && player.frame.height > 0,
            `both demos ${at}: ${player.id} has ${player.videos} videos and ${player.keysInFrame} keys in a frame of ${player.frame?.width} by ${player.frame?.height} px`);
          const { key, frame, recording } = player;
          expect(key && frame && key.top >= frame.bottom - 0.5 && key.left >= frame.left - 0.5 && key.width >= 43.5 && key.height >= 43.5
            && ['Play', 'Pause'].includes(key.words) && key.label === `${key.words} ${player.title}`,
          `both demos ${at}: ${player.id}'s key is ${JSON.stringify(key)} under a frame at ${JSON.stringify(frame)}`);
          expect(recording && Math.abs(recording.width - recording.height) < 1,
            `both demos ${at}: ${player.id}'s recording is ${recording?.width} by ${recording?.height} px, not square`);
        }
        expect(seen.sideways <= 0, `both demos ${at}: the page scrolls sideways`);
        for (const run of homeRuns) {
          if (width < 768) {
            const step = region.locator(`.home-run[data-place="phone"] [data-step="${run.id}"]`);
            if ((await step.getAttribute('aria-pressed')) !== 'true') await step.click();
          }
          await region.locator(`.home-run[data-player="${run.id}"]:visible`).scrollIntoViewIfNeeded().catch(() => {});
          const file = '/' + run.variants.square[look].video.path;
          const playing = await page.waitForFunction(({ id, file }) => {
            const shown = [...document.querySelectorAll(`.home-run[data-player="${id}"]`)].find((element) => element.getClientRects().length > 0);
            const movie = shown?.querySelector('video');
            return Boolean(movie && !movie.hidden && movie.muted && movie.readyState >= 2 && !movie.paused
              && movie.currentTime > 0.2 && new URL(movie.currentSrc, location.href).pathname === file);
          }, { id: run.id, file }, { timeout: 15_000 }).then(() => true, () => false);
          expect(playing, `both demos ${at}: ${run.key} does not play its own muted recording, ${file}, in view`);
        }
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: path.join(outDir, `home-both-demos-${width}-${look}.png`) });
        if (await region.count()) await region.screenshot({ path: path.join(outDir, `home-both-demos-player-${width}-${look}.png`) });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Headline, setup and first-screen player.
  // ---------------------------------------------------------------------------

  const firstScreenBounds = [];
  const H1_LINES = { 320: [4, 4], 390: [4, 4], 768: [3, 3], 820: [3, 3], 1024: [2, 4], 1280: [4, 4], 1440: [4, 4], 1920: [4, 4] };
  for (const width of Object.keys(H1_LINES).map(Number)) {
    for (const look of LOOKS) {
      const height = width === 1440 || width === 1920 ? 900 : width >= 768 ? 800 : 844;
      await open({ name: 'first screen', width, height, look, reducedMotion: 'reduce' }, async (page) => {
        await visit(page);
        const expectedPoster = '/' + firstRun.variants.square[look].poster.webp.path;
        await page.waitForFunction((url) => {
          const image = [...document.querySelectorAll('.home-run__poster img')].find((element) => element.getClientRects().length > 0);
          return image?.currentSrc.endsWith(url) && image.complete && image.naturalWidth > 0;
        }, expectedPoster);
        const seen = await page.evaluate(() => {
          const h1 = document.querySelector('h1');
          const style = getComputedStyle(h1);
          // The runs' parts are read from the frames shown at this width: on a phone one frame holds
          // both runs, from 768 px each run has its own; the others are not displayed.
          const shownAll = (selector) => [...document.querySelectorAll(selector)].filter((element) => element.getClientRects().length > 0);
          const box = (selector) => (selector.includes('home-run') ? shownAll(selector)[0] : document.querySelector(selector))?.getBoundingClientRect();
          const image = shownAll('.home-run__poster img')[0];
          const frame = box('.home-run__frame');
          const recording = box('.home-run__screen') ?? frame;
          const caption = shownAll('[data-run-caption]')[0];
          const captionHeight = caption.getBoundingClientRect().height;
          const captionStyle = getComputedStyle(caption);
          const order = ['h1', '.home-lead', '.home-first a.key--start', '.home-statement', '.home-run__frame'];
          const key = document.querySelector('.home-first a.key--start');
          const keyStyle = getComputedStyle(key);
          return {
            h1s: document.querySelectorAll('h1').length,
            headline: h1.textContent.trim(),
            lead: document.querySelector('.home-lead')?.textContent.replace(/\s+/g, ' ').trim(),
            lines: Math.round(h1.getBoundingClientRect().height / parseFloat(style.lineHeight)),
            ink: style.color,
            face: style.fontFamily,
            lockup: box('.home-lockup').height > 0,
            mark: box('.home-lockup .site-mark').width,
            lockupName: document.querySelector('.home-lockup').getAttribute('aria-label'),
            statement: document.querySelector('.home-statement').textContent.trim(),
            caption: caption.textContent.trim(),
            captionLines: Math.round(captionHeight / parseFloat(captionStyle.lineHeight)),
            captionBottom: caption.getBoundingClientRect().bottom,
            rowBottom: box('.home-run__row').bottom,
            order: order.map((selector) => Math.round(box(selector).top)),
            bottoms: order.map((selector) => Math.round(box(selector).bottom)),
            lefts: { text: box('.home-first__text').left, textRight: box('.home-first__text').right, capture: frame.left, captureRight: frame.right, wrap: box('.home-first__grid').left, wrapRight: box('.home-first__grid').right },
            tops: { text: box('.home-first__text').top, capture: frame.top },
            keys: document.querySelectorAll('.home-first__start a, .home-first__start button').length,
            pair: (() => {
              const row = document.querySelector('.home-first__start .key-pair');
              const keys = row ? [...row.querySelectorAll('a')] : [];
              const tops = keys.map((one) => Math.round(one.getBoundingClientRect().top));
              return {
                one: keys.length === 2 && tops[0] === tops[1],
                words: keys.map((one) => one.textContent.trim()).join(' | '),
                second: keys[1]?.getAttribute('href'),
                width: row?.getBoundingClientRect().width ?? 0,
              };
            })(),
            // Each run's name in the shown frames: from 768 px each frame's title, on a phone its step keys.
            steps: shownAll('.home-runs .home-run__step').map((title) => title.textContent.trim()),
            captions: shownAll('.home-runs [data-run-caption]').map((element) => ({
              lines: Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)),
              bottom: element.getBoundingClientRect().bottom + scrollY,
            })),
            frames: shownAll('.home-runs .home-run__frame').map((element) => element.getBoundingClientRect().width),
            playerFollowsSetup: Boolean(document.querySelector('.home-first__start').compareDocumentPosition(document.querySelector('.home-runs')) & Node.DOCUMENT_POSITION_FOLLOWING),
            key: { width: key.getBoundingClientRect().width, height: key.getBoundingClientRect().height, column: box('.home-first__start').width, colour: keyStyle.color, fill: keyStyle.backgroundColor, href: key.getAttribute('href') },
            statementSize: parseFloat(getComputedStyle(document.querySelector('.home-statement')).fontSize),
            statementInk: getComputedStyle(document.querySelector('.home-statement')).color,
            poster: image?.getAttribute('alt'),
            ratio: recording.width / recording.height,
            width: frame.width,
            height: frame.height,
            ticks: shownAll('.home-run__frame')[0].querySelectorAll('.corner-ticks i').length,
            groups: ['nav .look-switch', 'nav .site-header__menu-key', '.home-first__start a.key', '.home-run__toggle']
              .filter((selector) => box(selector)?.width > 0).length,
            screen: window.innerHeight,
          };
        });
        const at = `at ${width} px, ${look}`;
        const firstScreen = { viewportWidth: width, look, ...seen };
        firstScreenBounds.push(firstScreen);
        expect(seen.h1s === 1 && plain(seen.headline) === HEADLINE, `headline ${at}: ${seen.h1s} H1 reading "${seen.headline}"`);
        expect(plain(seen.lead) === LEAD, `lead ${at}: the lead reads "${seen.lead}"`);
        expect(seen.lockupName === 'SafeOS Guardian' && seen.lockup === (width >= 768), `headline ${at}: incorrect lockup visibility or name`);
        if (width >= 768) expect(seen.mark === 64, `headline ${at}: the shield is ${seen.mark} px wide`);
        const [least, most] = H1_LINES[width];
        expect(seen.lines >= least && seen.lines <= most, `headline ${at}: the headline has ${seen.lines} lines, not ${least === most ? most : `at most ${most}`}`);
        expect(seen.ink === INK[look], `headline ${at}: the headline is ${seen.ink}`);
        expect(/Space_Grotesk|Space Grotesk/i.test(seen.face), `headline ${at}: the headline's face is ${seen.face}`);
        expect(plain(seen.statement) === STATEMENT, `start key ${at}: the statement reads "${seen.statement}"`);
        expect(seen.statementSize >= 18 && seen.statementInk === INK[look], `start key ${at}: the statement is ${seen.statementSize} px in ${seen.statementInk}`);
        expect(seen.keys === 2 && seen.pair.one, `start key ${at}: the first screen holds ${seen.keys} keys, ${seen.pair.one ? 'on one row' : 'on two rows'}`);
        expect(seen.pair.words === 'Start setup | How it works' && seen.pair.second === '/how-it-works/',
          `start key ${at}: the key row reads ${seen.pair.words}, its second key to ${seen.pair.second}`);
        expect(/^\/setup\/?$/.test(seen.key.href || ''), `start key ${at}: the start key opens ${seen.key.href}`);
        expect(Math.abs(seen.key.height - 56) < 0.5, `start key ${at}: the start key is ${seen.key.height} px tall`);
        if (width < 768) expect(Math.abs(seen.pair.width - seen.key.column) < 0.5, `start key ${at}: the key row is ${seen.pair.width} px wide in a ${seen.key.column} px column`);
        else expect(seen.pair.width < seen.key.column - 40, `start key ${at}: the key row is as wide as its column`);
        expect(seen.caption === firstRun.description && seen.poster === RUN_ALTS[firstRun.id], firstRun.key + ' needs its caption and its poster\'s own text ' + at);
        expect(seen.steps.join(',') === homeRuns.map(({ key }) => key).join(','), 'Run order ' + at + ': ' + seen.steps);
        expect(seen.playerFollowsSetup, 'The player must follow setup in the page ' + at);
        expect(seen.ticks === 4, 'Recording corner ticks ' + at + ': ' + seen.ticks);
        expect(Math.abs(seen.ratio - 1) < 0.005, 'Recording aspect ratio ' + at + ': ' + seen.ratio);
        // Under 1280 px the words, the start key and the statement come first,
        // then the two players; from 1280 px the players stand beside the words.
        if (width < 1280) {
          for (let i = 0; i + 1 < seen.order.length; i += 1) {
            expect(seen.bottoms[i] <= seen.order[i + 1], 'First-screen blocks overlap ' + at + ' at ' + seen.bottoms[i] + ' and ' + seen.order[i + 1]);
          }
        } else {
          expect(seen.lefts.capture > seen.lefts.textRight, 'The recordings must be beside the copy ' + at);
          expect(Math.abs(seen.tops.capture - seen.tops.text) < 1, 'The recordings and lockup must start level ' + at);
        }
        // Side by side from 768 px: two frames of one width, each as wide as
        // half the players' column; on a phone one frame as wide as the column.
        const wanted = { 320: 288, 390: 358, 768: 340, 1280: 333, 1440: 365.67, 1920: 403 }[width];
        expect(width >= 768 ? seen.frames.length === 2 && Math.abs(seen.frames[0] - seen.frames[1]) < 1 : seen.frames.length === 1,
          'Recording widths ' + at + ': ' + seen.frames.join(', '));
        if (wanted) expect(Math.abs(seen.width - wanted) < 1, 'Recording width ' + at + ': ' + seen.width + ' px, expected ' + wanted);
        // A 1280 by 853 screen shows the key row without scrolling, the four jobs under it.
        if (width === 1280) expect(seen.bottoms[2] <= 853, `start key ${at}: the key row ends at ${seen.bottoms[2]} px, under a 853 px first screen`);
        if (width === 390) {
          expect(seen.groups === 4 && seen.pair.width === 358, 'First-screen controls ' + at + ': ' + seen.groups + ' groups, the key row ' + seen.pair.width + ' px');
          // The lead stands between the H1 and the key, so Lost and Found's
          // frame starts in the first screen and its title follows below it.
          expect(seen.tops.capture < seen.screen, 'First-screen bounds ' + at + ': Lost and Found\'s frame starts at ' + seen.tops.capture);
        }
        if (width >= 1280) {
          expect(seen.captions.every(({ bottom }) => bottom <= seen.screen), 'First-screen captions ' + at + ': ' + JSON.stringify(seen.captions));
        }
        expect(seen.captions.length === (width >= 768 ? 2 : 1) && seen.captions.every(({ lines }) => lines >= 1 && lines <= 3), 'Caption lines ' + at + ': ' + JSON.stringify(seen.captions));
        if (width === 320) expect((await sidewaysScroll(page)) <= 0, 'The first screen scrolls sideways ' + at);
      });
    }
  }

  await writeFile(path.join(outDir, 'home-first-bounds.json'), JSON.stringify(firstScreenBounds, null, 2));

  // ---------------------------------------------------------------------------
  // The calls beside the recorded runs
  // ---------------------------------------------------------------------------

  // Each shown frame's call at the end of its caption, under the frame's key
  // row, whole on one line: from 768 px "Watch for your lost pet" under Lost
  // and Found and "Start watching" under Watching; on a phone the call of the
  // run on screen. Each call is a 44 px target in the ink at the bold weight
  // with the look's green under it, and nothing scrolls sideways.
  for (const width of [320, 360, 390, 430, 480, 768, 1280]) {
    for (const look of LOOKS) {
      await open({ name: 'calls beside the runs', width, height: width >= 768 ? 800 : 844, look, reducedMotion: 'reduce' }, async (page) => {
        await visit(page);
        const at = `at ${width} px, ${look}`;
        const seen = await page.evaluate(readCalls);
        const shownCalls = width >= 768 ? CALLS : CALLS.slice(0, 1);
        const wanted = shownCalls.map(([words, way]) => `${words} /dashboard/?way=${way}`).join(' | ');
        const got = seen.calls.map(({ words, href }) => `${words} ${href}`).join(' | ');
        expect(got === wanted, `calls ${at}: the calls read ${got || 'nothing'}`);
        expect(seen.players.map(({ id }) => id).join(',') === (width >= 768 ? homeRuns : homeRuns.slice(0, 1)).map(({ id }) => id).join(','),
          `calls ${at}: the frames shown are ${seen.players.map(({ id }) => id).join(', ')}`);
        for (const { id, call, inCaption, row, caption, frame } of seen.players) {
          if (!call) continue;
          expect(inCaption && caption.top >= row.bottom - 0.5 && row.top >= frame.bottom - 0.5,
            `calls ${at}: ${id}'s call is not in its caption under its key row: ${JSON.stringify({ row, caption, frame })}`);
          expect(call.left >= frame.left - 0.5 && call.right <= frame.right + 0.5,
            `calls ${at}: ${id}'s call runs past its frame's edges: ${JSON.stringify({ call, frame })}`);
        }
        for (const call of seen.calls) {
          expect(call.targets.length >= 1 && call.targets.every((height) => height >= 43.5),
            `calls ${at}: "${call.words}" is ${call.targets.join(', ')} px tall, expected 44 px`);
          expect(call.size >= 16 && call.weight === '700' && call.ink === INK[look],
            `calls ${at}: "${call.words}" is ${call.size} px at weight ${call.weight} in ${call.ink}`);
          expect(call.underline === 'underline' && call.underlineColour === SOLID_KEY[look].fill && call.underlineThickness === '2px',
            `calls ${at}: "${call.words}" has ${call.underline} ${call.underlineThickness} in ${call.underlineColour} under it`);
          expect(call.lines === 1 && call.left >= 0 && call.right <= width, `calls ${at}: "${call.words}" breaks over ${call.lines} lines or runs off the screen`);
        }
        // The line on People and Wildlife under the runs is gone: the four jobs under the lead say it.
        expect(!seen.line, `People line ${at}: still shows "${seen.line?.words}"`);
        const jobs = await page.evaluate(() => [...document.querySelectorAll('.home-first .home-jobs a')].map((link) => {
          const rect = link.getBoundingClientRect();
          const style = getComputedStyle(link);
          return {
            words: link.textContent.replace(/\s+/g, ' ').trim(), href: link.getAttribute('href'), top: rect.top,
            left: rect.left, right: rect.right, height: rect.height, size: parseFloat(style.fontSize), weight: style.fontWeight, ink: style.color,
            underline: style.textDecorationLine, underlineColour: style.textDecorationColor, underlineThickness: style.textDecorationThickness,
          };
        }));
        expect(jobs.map(({ words, href }) => `${words} ${href}`).join(' | ') === JOBS.map(([words, href]) => `${words} ${href}`).join(' | '),
          `jobs ${at}: the jobs read ${jobs.map(({ words, href }) => `"${words}" to ${href}`).join(', ')}`);
        // The screen draws the key row, then the safety line, then the four jobs, the page's own
        // order, so reading and Tab follow what the screen shows.
        const above = await page.evaluate(() => ({
          keys: document.querySelector('.home-first__start .key-pair')?.getBoundingClientRect().bottom ?? null,
          statement: document.querySelector('.home-first .home-statement')?.getBoundingClientRect().bottom ?? null,
        }));
        expect(above.keys !== null && above.statement !== null && above.statement >= above.keys - 0.5
          && jobs.every(({ top }) => top >= above.statement - 0.5),
          `jobs ${at}: the key row ends at ${above.keys} px and the safety line at ${above.statement} px, the jobs start at ${jobs.map(({ top }) => top).join(', ')} px`);
        for (const job of jobs) {
          // A 44 px row for a finger under 1280 px, a 32 px row for a pointer from it.
          expect(job.height >= (width >= 1280 ? 31.5 : 43.5) && job.left >= 0 && job.right <= width, `jobs ${at}: "${job.words}" is ${job.height} px tall or runs off the screen`);
          expect(job.size >= 18 && job.weight === '700' && job.ink === INK[look], `jobs ${at}: "${job.words}" is ${job.size} px at weight ${job.weight} in ${job.ink}`);
          expect(job.underline === 'underline' && job.underlineColour === SOLID_KEY[look].fill && job.underlineThickness === '2px',
            `jobs ${at}: "${job.words}" has ${job.underline} ${job.underlineThickness} in ${job.underlineColour} under it`);
        }
        expect(seen.steps === 0, `players ${at}: ${seen.steps} step keys show`);
        expect(seen.sideways <= 0, `calls ${at}: the page scrolls sideways`);
        if (width === 390 || width === 1280) {
          await page.locator('.home-runs').screenshot({ path: path.join(outDir, `home-calls-${width}-${look}.png`) });
        }
      });
    }
  }

  // Each call opens the dashboard with its way named, on a new device and on
  // a device whose setup is done. The dashboard takes the query out of the
  // address, its line names the way and its key reads Start watching, on a
  // new device too.
  const dashboardLine = async (page) => {
    const line = page.locator('#dash-line');
    await line.filter({ hasText: /Start watching uses/ }).waitFor({ timeout: 10_000 }).catch(() => {});
    return plain(await line.innerText({ timeout: 2_000 }).catch(() => ''));
  };
  for (const [words, way, startLine] of CALLS) {
    for (const setupDone of [false, true]) {
      const state = setupDone ? 'setup done' : 'first visit';
      await open({ name: `calls, ${state}, "${words}"`, width: 390 }, async (page) => {
        await visit(page);
        if (setupDone) await page.getByText('Setup is done on this device.', { exact: true }).waitFor({ timeout: 10_000 });
        // On a phone the one frame shows Watching's call at Watching's step key.
        if (way === 'monitor') await page.locator('.home-run[data-place="phone"] [data-step="watching"]').click();
        const call = page.locator('.home-runs').getByRole('link', { name: words, exact: true });
        const href = await call.getAttribute('href');
        expect(href === `/dashboard/?way=${way}`, `calls, ${state}: "${words}" opens ${href}`);
        await Promise.all([
          page.waitForURL((url) => url.pathname.replace(/\/$/, '') === '/dashboard', { timeout: 15_000 }),
          call.click(),
        ]);
        const said = await dashboardLine(page);
        const wanted = startLine;
        expect(said === wanted, `calls, ${state}: after "${words}" the dashboard says "${said}", not "${wanted}"`);
        const search = await page.waitForFunction(() => window.location.search === '', null, { timeout: 5_000 })
          .then(() => '', () => new URL(page.url()).search);
        expect(search === '', `calls, ${state}: after "${words}" the address keeps ${search}`);
        const key = page.locator('main.dash .dash-key-place').getByRole('button', { name: 'Start watching', exact: true });
        expect((await key.count()) === 1, `calls, ${state}: after "${words}" the dashboard's key is not Start watching`);
        expect((await page.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).count()) === 0,
          `calls, ${state}: "${words}" shows setup`);
      }, { setupDone });
    }
  }

  // The start key opens setup; the words that left the page are gone.
  await open({ name: 'words', width: 1280, height: 800 }, async (page) => {
    await visit(page);
    const [words, ...names] = (await page.locator('.visitor-shell').evaluate(homeWordingInputs)).map(plain);
    const count = (needle) => words.split(needle).length - 1;
    expect(count('It does not replace a person nearby.') === 1, `start key: "It does not replace a person nearby." appears ${count('It does not replace a person nearby.')} times`);
    expect(count('SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS.') === 1, 'uses: the not-a-medical-device sentence does not appear exactly once');
    for (const gone of ['Experimental Supplemental Monitoring Tool', 'tech-savvy', 'supplementary', 'NOT a replacement', 'babysitter', 'carer',
      'security system', 'Takes less than 2 minutes', 'cosine', 'Sobel', 'Blurred', 'always be free', 'never charge', 'Future optional service',
      'nonprofit', 'charity', 'tax-exempt', 'tax-deductible', 'FREE', 'Quick Start', 'All systems operational', 'All rights reserved',
      'Your camera\'s pictures stay in your browser', 'never leaves', '100% local', 'No telemetry', 'Who can see my camera?', 'What does it cost?', 'vital', 'falls']) {
      expect(!words.toLowerCase().includes(gone.toLowerCase()) || (gone === 'FREE' && !words.includes('FREE')), `the page says "${gone}"`);
    }
    expect(!/\bAI\b/.test(words), 'alerts: the page says "AI"');
    for (const health of ['medical', 'breathing', 'SIDS']) expect(count(health) === 1, `uses: "${health}" appears ${count(health)} times`);
    expect(count('No account') === 1, 'free: expected one no-account line');
    for (const text of [words, ...names]) {
      const barred = text.match(barredWording)?.[0];
      expect(!barred, `home wording: barred word "${barred}"`);
    }
    await Promise.all([
      page.waitForURL((url) => /^\/setup\/?$/.test(url.pathname), { timeout: 15_000 }),
      page.locator('.home-first a.key--start').click(),
    ]);
    await page.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).waitFor({ timeout: 15_000 });
  });

  // ---------------------------------------------------------------------------
  // The parts of the page and the closing block
  // ---------------------------------------------------------------------------

  const columnsOf = (page, selector) => page.evaluate((query) => {
    const rows = new Map();
    for (const item of document.querySelectorAll(query)) {
      const top = Math.round(item.getBoundingClientRect().top);
      rows.set(top, (rows.get(top) || 0) + 1);
    }
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map((row) => row[1]).join(',');
  }, selector);

  const layouts = {
    390: { uses: '1,1,1,1,1,1', cards: '1,1,1,1,1,1', footer: '2,2,2' },
    820: { uses: '2,2,2', cards: '2,2,2', footer: '3,3' },
    1280: { uses: '3,3', cards: '2,2,2', footer: '6' },
    1440: { uses: '3,3', cards: '3,3', footer: '6' },
  };
  for (const width of [390, 820, 1280, 1440]) {
    for (const look of LOOKS) {
      await open({ name: 'parts, layout', width, height: 900, look }, async (page) => {
        await visit(page);
        const at = `at ${width} px, ${look}`;
        for (const [selector, layout] of [
          ['.home-use', layouts[width].uses],
          ['.home-detection__card', layouts[width].cards],
          ['.site-footer__groups > div', layouts[width].footer],
        ]) {
          const rows = await columnsOf(page, selector);
          expect(rows === layout, `${selector} ${at}: rows of ${rows}, expected ${layout}`);
        }
        const seen = await page.evaluate(() => {
          const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
          const fill = (selector) => getComputedStyle(document.querySelector(selector)).backgroundColor;
          return {
            qr: rect('#start .home-qr img'),
            qrBox: rect('#start .home-qr'),
            words: rect('#start .home-closing__words'),
            price: rect('#start .home-closing__price'),
            side: rect('#start .home-closing__side'),
            keys: [...document.querySelectorAll('#start .home-closing__side .key-pair > a')].map((key) => key.getBoundingClientRect().top),
            centeredCode: (() => {
              const range = document.createRange();
              range.selectNodeContents(document.querySelector('.home-detection__code a'));
              const text = range.getBoundingClientRect();
              const cards = rect('.home-detection__cards');
              return Math.abs(text.left + text.width / 2 - cards.left - cards.width / 2) < 1;
            })(),
            panelFills: ['#start', 'footer'].map(fill),
            benefits: [...document.querySelectorAll('.home-benefit')].map((item) => {
              const style = getComputedStyle(item);
              return { fill: style.backgroundColor, edge: style.borderTopWidth };
            }),
            controls: [...document.querySelectorAll('.home-use__key, .home-detection summary, .home-first .key--start, .home-closing .key--start')].map((key) => ({
              name: key.textContent.trim().slice(0, 45),
              minimum: key.matches('summary') ? 64 : key.matches('.key--start') ? 56 : 48,
              height: key.getBoundingClientRect().height,
            })),
          };
        });
        // The closing block: on a phone one column, the QR code centred under the words; from 768 px
        // the words on the left and the QR code and the keys on the right. The two keys stand on one row.
        expect(Math.abs(seen.qr.width - 200) < 0.5, `closing ${at}: the QR code is ${seen.qr.width} px wide`);
        expect(width < 768 ? seen.qrBox.top >= seen.words.bottom - 0.5 : seen.side.left >= seen.words.right - 0.5 && seen.qrBox.top < seen.words.bottom,
          `closing ${at}: the QR code is not ${width < 768 ? 'under' : 'beside'} the words: ${JSON.stringify({ qr: seen.qrBox, words: seen.words })}`);
        expect(Math.abs(seen.qr.left + seen.qr.width / 2 - (seen.side.left + seen.side.width / 2)) < 1, `closing ${at}: the QR code is off-centre in its column`);
        if (width === 390) {
          expect(Math.abs(seen.qr.left + seen.qr.width / 2 - width / 2) < 1, `closing ${at}: the QR is off-centre`);
        }
        expect(seen.keys.length === 2 && Math.abs(seen.keys[0] - seen.keys[1]) < 1, `closing ${at}: the two keys do not stand on one row: ${seen.keys.join(', ')}`);
        expect(seen.centeredCode, `detection code ${at}: the link is not centred under the cards`);
        expect(seen.panelFills.every((fill) => fill === PANEL_COLOURS[look]), `bands ${at}: wrong surface colours`);
        expect(seen.benefits.length === 0, `benefits ${at}: ${seen.benefits.length} benefit panels show, expected none`);
        for (const key of seen.controls) expect(key.height >= key.minimum - 0.5, `${at}: "${key.name}" is ${key.height} px tall, expected ${key.minimum}`);
        for (const selector of ['.home-use:has(#lost-pet) p', '.home-closing__words p:nth-of-type(3)']) {
          const lines = await page.evaluate(readLines, selector);
          const leading = await page.locator(selector).evaluate((p) => parseFloat(getComputedStyle(p).fontSize) * 1.55);
          const gaps = lines.slice(1).map(({ top }, index) => top - lines[index].top);
          expect(gaps.length > 0 && gaps.every((gap) => Math.abs(gap - leading) <= 1),
            `paragraph leading ${at}, ${selector}: ${gaps.join(', ')} px, expected ${leading.toFixed(1)} px`);
        }
        if (width >= 1280) {
          const lines = await page.evaluate(readLines, '.home-detection__lead');
          expect(lines.length > 0 && lines.every(({ text }) => text.length <= 64),
            `detection lead ${at}: line lengths ${lines.map(({ text }) => text.length).join(', ')} exceed 64 characters`);
        }
        if (width === 390) {
          const checkLinks = async () => {
            const links = await page.locator('.visitor-shell a[href]:visible').evaluateAll((anchors) => anchors.map((anchor) => ({
              name: anchor.getAttribute('aria-label') || anchor.textContent.trim(),
              fragments: [...anchor.getClientRects()].map((rect) => rect.height),
            })));
            for (const { name, fragments } of links) {
              expect(fragments.length > 0 && fragments.every((height) => height >= 43.5),
                `phone link ${at}: "${name}" has targets of ${fragments.join(', ')} px, expected 44 px`);
            }
          };
          await page.locator('[data-card="storage"] > summary').press('Space');
          await checkLinks();
          await page.locator('.site-header__menu-key').click();
          await checkLinks();
        }
      });
    }
  }

  await open({ name: 'parts and links', width: 1280, height: 800 }, async (page) => {
    await visit(page);
    const seen = await page.evaluate(() => {
      const text = (element) => (element?.textContent || '').replace(/’/g, "'").replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
      return {
        h2s: [...document.querySelectorAll('main h2')].map(text),
        benefits: [...document.querySelectorAll('.home-benefit h3')].map(text),
        model: text(document.querySelector('[data-card="people"] .home-detection__tags')),
        wildlifeModel: text(document.querySelector('[data-card="wildlife"] .home-detection__tags')),
        useLinks: [...document.querySelectorAll('#uses .home-use__key')].map((link) => link.getAttribute('href')),
        codeLink: document.querySelector('.home-detection__code a').href,
        qr: document.querySelector('#start .home-qr img').alt,
        qrLine: text(document.querySelector('#start .home-qr figcaption')),
        closing: {
          heading: text(document.querySelector('#start h2')),
          price: text(document.querySelector('#start .home-closing__price')),
          lines: [...document.querySelectorAll('#start .home-closing__words > p')].slice(0, 2).map(text),
          links: [...document.querySelectorAll('#start .home-closing__links a')].map(text),
          keys: [...document.querySelectorAll('#start .home-closing__side .key-pair > a')].map((key) => `${text(key)} ${key.getAttribute('href')}`),
        },
        footer: [...document.querySelectorAll('.site-footer__groups > div')].map((group) => `${text(group.querySelector('h2'))}: ${[...group.querySelectorAll('a')].map((a) => `${text(a)} ${a.getAttribute('href')}${a.target ? ` ${a.target}` : ''}`).join(' | ')}`),
        brand: [...document.querySelectorAll('.site-footer__brand p')].map(text),
        last: text(document.querySelector('.site-footer__last')),
        structured: [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => JSON.parse(script.textContent)),
      };
    });
    const same = (got, want, what) => expect(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}`);
    same(seen.h2s, [WAYS_HEADING, 'What people set it up for', 'Start with the device you have'], 'home section order');
    same(seen.benefits, [], 'benefit headings');
    expect(/^COCO-SSD on TensorFlow\.js · \d+\.\d+ MB, after you agree$/.test(seen.model) && seen.wildlifeModel === seen.model, `model card tags: ${seen.model}, ${seen.wildlifeModel}`);
    same(seen.useLinks, ['monitor&use=baby', 'monitor&use=pet', 'monitor&use=elderly', 'lost-found', 'wildlife', 'wildlife'].map((way) => `/dashboard/?way=${way}`), 'home use card destinations');
    expect(seen.codeLink === 'https://github.com/framerslab/safeos/tree/master/apps/guardian-ui/src/lib', `detection code: ${seen.codeLink}`);
    // The QR code is named by the address it opens, which its line repeats in words.
    expect(seen.qr === 'QR code for safeos.sh', `closing: QR alternative text is "${seen.qr}"`);
    expect(seen.qrLine === 'Open safeos.sh on the device that will watch. safeos.sh', `closing: the QR code's line reads "${seen.qrLine}"`);
    same(seen.closing, {
      heading: 'Start with the device you have',
      price: 'Free on safeos.sh, with the code in the open',
      lines: ['No account and no paid plan.', 'Setup has 2 short steps and asks for the camera at step 1.'],
      links: ['The MIT License', 'How to run your own copy', 'The offline check that runs before each deploy', 'How SafeOS works, in detail', 'All questions and answers'],
      keys: ['Start setup /setup/', 'View on GitHub https://github.com/framerslab/safeos'],
    }, 'closing block');
    const slashless = (line) => line.replace(/(\/[a-z-]+)\/(?= |$)/g, '$1');
    same(seen.footer.map(slashless), [
      'Use it: Start setup /setup',
      'Uses: A baby\'s nap /uses/baby-nap | A pet while you are out /uses/pet-out | An elderly parent /uses/elderly-parent | A lost pet near home /uses/lost-pet | Strays at a food bowl /uses/feeding-station | Backyard wildlife /uses/wildlife',
      'Learn: How it works /how-it-works | Guides /guides | FAQ /faq | Help /help | Blog /blog',
      `About: About SafeOS /about | Contact /contact | ${GITHUB_NAME} https://github.com/framerslab/safeos | Discord https://wilds.ai/discord | team@frame.dev mailto:team@frame.dev`,
      'Legal: Privacy /privacy | Terms /terms | MIT License https://github.com/framerslab/safeos/blob/master/LICENSE | Security policy https://github.com/framerslab/safeos/blob/master/SECURITY.md',
      'From Frame: Frame https://frame.dev | AgentOS https://agentos.sh | Paracosm https://paracosm.agentos.sh',
    ], 'footer: the groups are');
    same(seen.brand, ['SafeOS Guardian', 'Motion, sound, people, animal and lost-pet alerts that run in your browser.'], 'footer: the brand block reads');
    expect(seen.last === `© ${new Date().getFullYear()} Frame. SafeOS code is MIT-licensed.${STARS ? ` ${STARS.sentence}` : ''}`, `footer: the last line reads "${seen.last}"`);
    // The structured data.
    const kinds = seen.structured.map((block) => block['@type']).sort().join(', ');
    expect(kinds === 'Organization, SoftwareSourceCode, WebApplication, WebSite', `search and card: the structured data blocks are ${kinds}`);
    const frame = 'https://frame.dev/#organization';
    const site = seen.structured.find((block) => block['@type'] === 'WebSite') || {};
    expect(site.name === 'SafeOS Guardian' && site.alternateName === 'SafeOS' && site.url === 'https://safeos.sh/' && site.publisher?.['@id'] === frame,
      `search and card: the WebSite block is ${JSON.stringify(site)}`);
    const code = seen.structured.find((block) => block['@type'] === 'SoftwareSourceCode') || {};
    expect(code.codeRepository === 'https://github.com/framerslab/safeos' && code.author?.['@id'] === frame,
      `search and card: the SoftwareSourceCode block is ${JSON.stringify(code)}`);
    const application = seen.structured.find((block) => block['@type'] === 'WebApplication') || {};
    expect(application.author?.['@id'] === frame && application.publisher?.['@id'] === frame && application.isBasedOn?.['@id'] === code['@id'],
      `search and card: the WebApplication's author, publisher and source are ${JSON.stringify([application.author, application.publisher, application.isBasedOn])}`);
    expect(application.description === DESCRIPTION && application.applicationCategory === 'UtilitiesApplication' && application.offers?.price === '0'
      && /^\d+\.\d+\.\d+/.test(application.softwareVersion || '') && !application.aggregateRating && !application.review,
    `search and card: the WebApplication block is ${JSON.stringify(application).slice(0, 300)}`);

    // Each card is found by its name, so the check follows the cards' order.
    await page.locator('[data-card="motion"] > summary').press('Space');
    expect(await page.locator('[data-card="motion"]').evaluate((details) => details.open), 'disclosures: Space did not open Motion and sound');
    await page.locator('[data-card="lost-found"] > summary').press('Enter');
    expect(await page.locator('[data-card="lost-found"]').evaluate((details) => details.open), 'disclosures: Enter did not open Lost and Found');
    expect(await page.locator('#how-it-works details[open]').count() === 1, 'disclosures: only one should stay open');
  });

  await open({ name: 'returning use links', width: 390 }, async (page) => {
    await visit(page);
    // Script has read the device's setup record once the page is idle; the
    // keys keep their words and the dashboard with their way.
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    const keys = await page.locator('#uses .home-use__key').evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.getAttribute('href')]));
    const want = [
      ['Set it up for a nap', '/dashboard/?way=monitor&use=baby'],
      ['Set it up for your pet', '/dashboard/?way=monitor&use=pet'],
      ['Set it up together', '/dashboard/?way=monitor&use=elderly'],
      ['Set it up for a lost pet', '/dashboard/?way=lost-found'],
      ['Set it up for a feeding station', '/dashboard/?way=wildlife'],
      ['Set it up for wildlife', '/dashboard/?way=wildlife'],
    ];
    expect(JSON.stringify(keys) === JSON.stringify(want), `returning use destinations: ${JSON.stringify(keys)}`);
  }, { setupDone: true });

  // The header's Uses opens /uses/, and each footer Uses link its use's page,
  // with the page's h1 below the bar, not under it.
  for (const [from, link, address] of [
    ['/', 'Uses', '/uses/'],
    ...[
      ['A baby’s nap', 'baby-nap'],
      ['A pet while you are out', 'pet-out'],
      ['An elderly parent', 'elderly-parent'],
      ['A lost pet near home', 'lost-pet'],
      ['Backyard wildlife', 'wildlife'],
    ].map(([name, slug]) => ['/faq/', name, `/uses/${slug}/`]),
  ]) {
    await open({ name: 'use pages', width: 1280, height: 800, look: 'dark', reducedMotion: 'reduce' }, async (page) => {
      await visit(page, new URL(from, baseUrl).toString());
      const scope = from === '/' ? page.locator('nav[aria-label="Site"] .site-header__links') : page.locator('footer');
      await scope.getByRole('link', { name: link, exact: true }).click();
      await page.waitForURL((url) => url.pathname === address && url.hash === '', { timeout: 15_000 });
      await page.locator('main h1').waitFor({ timeout: 15_000 });
      await page.waitForTimeout(800);
      const seen = await page.evaluate(() => ({
        top: document.querySelector('main h1').getBoundingClientRect().top,
        bar: document.querySelector('nav[aria-label="Site"]').getBoundingClientRect().bottom,
        screen: window.innerHeight,
        current: document.querySelector('nav[aria-label="Site"] .site-header__links [aria-current="page"]')?.textContent.trim() ?? null,
      }));
      expect(seen.top >= seen.bar && seen.top < seen.screen, `the "${link}" link from ${from}: the h1 of ${address} sits at ${Math.round(seen.top)} px with the bar ending at ${Math.round(seen.bar)}`);
      expect(seen.current === 'Uses', `the "${link}" link from ${from}: the header marks ${seen.current} as the page being read on ${address}, expected Uses`);
    });
  }

  // ---------------------------------------------------------------------------
  // Search result and shared link
  // ---------------------------------------------------------------------------

  await open({ name: 'search and card', width: 1280, height: 800 }, async (page) => {
    await visit(page);
    const tags = await page.evaluate(() => {
      const meta = (selector) => document.querySelector(selector)?.getAttribute('content') ?? null;
      return {
        title: document.title,
        description: meta('meta[name="description"]'),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        keywords: meta('meta[name="keywords"]'),
        ogImage: meta('meta[property="og:image"]'),
        ogAlt: meta('meta[property="og:image:alt"]'),
        ogType: meta('meta[property="og:image:type"]'),
        xImage: meta('meta[name="twitter:image"]'),
        ogTitle: meta('meta[property="og:title"]'),
        lang: document.documentElement.lang,
      };
    });
    // The title leads with what people type and gives the site's name last, after a pipe.
    expect(tags.title === TITLE, `search and card: the title is "${tags.title}"`);
    expect(tags.description === DESCRIPTION && tags.description.length === 283, `search and card: the description is "${tags.description}"`);
    expect(/^https?:\/\/[^/]+\/$/.test(tags.canonical || ''), `search and card: the canonical address is ${tags.canonical}`);
    expect(tags.keywords === null, 'search and card: a keywords tag is present');
    expect(tags.lang === 'en', `search and card: the page's language is ${tags.lang}`);
    expect(!!tags.ogImage && new URL(tags.ogImage).pathname === '/home/card.jpg' && tags.xImage === tags.ogImage && tags.ogType === 'image/jpeg',
      `search and card: the card pictures are ${tags.ogImage} (${tags.ogType}) and ${tags.xImage}`);
    expect(tags.ogAlt === `SafeOS Guardian watching a recorded clip of a kitten, beside the words ${HEADLINE}.`, `search and card: the card's text equivalent is "${tags.ogAlt}"`);
    for (const file of ['/home/card.jpg', '/screenshots/dashboard.png', '/screenshots/monitoring.png']) {
      const response = await page.request.get(new URL(file, baseUrl).toString());
      expect(response.ok(), `${file.includes('card') ? 'card' : 'install screenshot'}: ${file} answers ${response.status()}`);
      if (file.includes('card') && response.ok()) expect((await response.body()).length < 300_000, 'search and card: the card is not under 300 KB');
    }
    for (const other of ['/about/', '/faq/']) {
      await visit(page, new URL(other, baseUrl).toString());
      const card = await page.evaluate(() => document.querySelector('meta[property="og:image"]')?.getAttribute('content'));
      expect(!!card && new URL(card).pathname === '/home/card.jpg', `search and card: ${other} shows the card ${card}`);
    }
    const manifest = await (await page.request.get(new URL('/manifest.json', baseUrl).toString())).json();
    expect(manifest.description === 'Motion, sound, people, animal and lost-pet alerts that run in your browser. By Frame.' && manifest.background_color === '#0b131b' && manifest.theme_color === '#0b131b'
      && manifest.categories.join(',') === 'utilities,lifestyle', `search and card: the manifest reads ${JSON.stringify({ d: manifest.description, b: manifest.background_color, t: manifest.theme_color, c: manifest.categories })}`);
    const sitemap = await (await page.request.get(new URL('/sitemap.xml', baseUrl).toString())).text();
    const entry = sitemap.match(/<url>\s*<loc>[^<]*\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/);
    expect(!!entry && /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(entry[1]), `search and card: the sitemap gives the home page ${entry ? entry[1] : 'no day'}`);
    expect(!/\/donate\b/.test(sitemap), 'search and card: the sitemap lists the forwarding page');
  });

  // The page after one visit online, with the connection gone.
  await open({ name: 'offline', width: 390, look: 'dark' }, async (page, context) => {
    await visit(page);
    await page.evaluate(() => Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('the installed copy was not ready within 60 seconds')), 60_000)),
    ]));
    // waitForFunction tests the returned value at once, and a promise is always
    // truthy, so poll the cache in the page until the poster is there.
    await page.evaluate((url) => new Promise((resolve, reject) => {
      const until = Date.now() + 30_000;
      const look = () => caches.match(url).then((saved) => {
        if (saved) resolve();
        else if (Date.now() > until) reject(new Error('the first poster was not saved within 30 seconds'));
        else setTimeout(look, 100);
      }, reject);
      look();
    }), '/' + firstRun.variants.square.dark.poster.webp.path);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('.home-run__poster img')?.naturalWidth > 0);
    const seen = await page.evaluate(() => {
      const image = document.querySelector('.home-run__poster img');
      return { h1: document.querySelector('h1')?.textContent.trim(), capture: !!image && image.complete && image.naturalWidth > 0, closing: document.querySelector('#start .home-closing__price')?.textContent.trim() };
    });
    expect(plain(seen.h1) === HEADLINE && seen.closing === 'Free on safeos.sh, with the code in the open', 'offline: the page does not show from the installed copy');
    expect(seen.capture, 'Offline: the first poster does not show from the installed copy');
    await page.locator('.home-detection__card > summary').nth(3).click();
    expect(await page.locator('.home-detection__card').nth(3).evaluate((details) => details.open), 'disclosures, offline: a card does not open');
    await page.getByRole('button', { name: /^Switch to the/ }).click();
    expect((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === PAGE_COLOURS.light, 'look switch, offline: the look does not change');
    await Promise.all([
      page.waitForURL((url) => /^\/setup\/?$/.test(url.pathname), { timeout: 15_000 }),
      page.locator('.home-first a.key--start').click(),
    ]);
    await page.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).waitFor({ timeout: 15_000 });
  });

  // The row's links, GitHub with its count, the keys and the makers' marks.
  for (const p of await checkPublicChrome(browser, baseUrl, outDir)) fail(p);

  for (const p of problems) console.error(`failed home page check: ${p}`);
  console.log(`checked the home page: ${problems.length} findings`);
  return problems.length;
}
