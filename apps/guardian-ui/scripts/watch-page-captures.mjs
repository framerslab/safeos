// Take the same inputs through the base and the head builds. The fixture graph
// supplies boxes and scores. The watch still handles motion, sightings and
// notifications itself.
import path from 'node:path';

const modelDirectory = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/';
const enlargedText = 'html { font-size: 200% !important; } * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';

/**
 * @param {import('playwright').BrowserContext} context
 * @param {number[]} classes
 */
export async function supplyModel(context, classes) {
  const scores = classes.flatMap((id) => Array.from({ length: 90 }, (_, i) => i + 1 === id ? 0.82 : 0));
  const boxes = classes.flatMap((_, i) => [0.2, 0.15 + i * 0.45, 0.8, 0.35 + i * 0.45]);
  const weights = [
    { name: 'fixture_scores', shape: [1, classes.length, 90], dtype: 'float32' },
    { name: 'fixture_boxes', shape: [1, classes.length, 1, 4], dtype: 'float32' },
  ];
  const manifest = {
    format: 'graph-model',
    modelTopology: {
      versions: { producer: 1, minConsumer: 0 },
      node: [
        { name: 'image_tensor', op: 'Placeholder', attr: { dtype: { type: 'DT_INT32' } } },
        ...weights.map(({ name }) => ({ name, op: 'Const', attr: { dtype: { type: 'DT_FLOAT' } } })),
        ...weights.map(({ name }, i) => ({
          name: i === 0 ? 'scores' : 'boxes', op: 'Identity',
          input: [name, '^image_tensor'], attr: { T: { type: 'DT_FLOAT' } },
        })),
      ],
    },
    weightsManifest: [{ paths: ['watch-fixture.bin'], weights }],
  };
  const bytes = Buffer.alloc((scores.length + boxes.length) * 4);
  [...scores, ...boxes].forEach((value, i) => bytes.writeFloatLE(value, i * 4));
  const headers = { 'access-control-allow-origin': '*' };
  await context.route(modelDirectory + 'model.json', (route) => route.fulfill({ json: manifest, headers }));
  await context.route(modelDirectory + 'watch-fixture.bin', (route) => route.fulfill({ body: bytes, headers }));
}

function standInCamera(way) {
  localStorage.setItem('safeos-detection-model-consent', '1');
  if (way === 'security') {
    localStorage.setItem('safeos-security', JSON.stringify({ version: 0, state: { settings: {
      allowedPersons: 1, armingCountdown: 1, alertMode: 'extreme', detectionInterval: 500,
      confidenceThreshold: 0.5, motionThreshold: 0, triggerCooldown: 5000, maxStoredFrames: 100,
      alerts: { flashEnabled: false, sirenEnabled: false, notificationEnabled: true, tts: { enabled: false } },
      customMessages: [],
    } } }));
  } else {
    // The watch's Animals check alerts only for the kinds chosen to sound;
    // the zebra is chosen, so its visit hands the browser a notification.
    // The base build's Wildlife page reads no such list and notifies anyway.
    localStorage.setItem('safeos-animal-alerts', JSON.stringify({ version: 0, state: { settings: {
      alertMode: 'silent', flashScreen: false, browserNotifications: true, confidenceThreshold: 0.5,
      largeAnimalAlertEnabled: true, cautionAlertEnabled: true, motionThreshold: 0.01,
      captureFrames: false, maxStoredFrames: 100, soundingKinds: ['zebra'],
    } } }));
  }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const draw = canvas.getContext('2d');
    let next = false;
    const frame = () => {
      next = !next;
      draw.fillStyle = next ? '#142431' : '#526578';
      draw.fillRect(0, 0, 320, 240);
    };
    frame();
    setInterval(frame, 170);
    return canvas.captureStream(12);
  } });
  window.watchNotice = null;
  window.Notification = class {
    static permission = 'granted';
    constructor(title, { body, tag }) {
      if (tag === 'intrusion-alert' || tag === 'wildlife-alert') window.watchNotice ??= { title, body };
    }
  };
}

// People's live picture: a device set up for People with its model agreed,
// five people allowed (so no alert sounds while it is captured) and a canvas
// camera that draws two figures where the fixture model's two boxes fall.
function standInPeopleLive() {
  localStorage.setItem('safeos-detection-model-consent', '1');
  localStorage.setItem('safeos-security', JSON.stringify({ version: 0, state: { settings: { allowedPersons: 5 } } }));
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const draw = canvas.getContext('2d');
    let tick = 0;
    const figure = (cx, sway) => {
      draw.fillStyle = '#c9b8a6';
      draw.beginPath();
      draw.arc(cx + sway, 150, 34, 0, Math.PI * 2);
      draw.fill();
      draw.fillStyle = '#3b5b7a';
      draw.beginPath();
      draw.roundRect(cx - 52 + sway, 192, 104, 190, 36);
      draw.fill();
    };
    const frame = () => {
      tick += 1;
      const wall = draw.createLinearGradient(0, 0, 0, 480);
      wall.addColorStop(0, '#5d6b73');
      wall.addColorStop(0.72, '#46525a');
      wall.addColorStop(0.72, '#2f3438');
      wall.addColorStop(1, '#25292c');
      draw.fillStyle = wall;
      draw.fillRect(0, 0, 640, 480);
      const sway = Math.sin(tick / 6) * 3;
      figure(160, sway);
      figure(448, -sway);
    };
    frame();
    setInterval(frame, 120);
    return canvas.captureStream(12);
  } });
}

// The contrast of each element's words against the grounds behind them, the
// translucent ones laid over one another down to the page's.
function readContrast(elements) {
  const parse = (value) => {
    const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number);
    return { rgb: [r, g, b], a };
  };
  const over = (top, under) => top.rgb.map((channel, i) => channel * top.a + under[i] * (1 - top.a));
  const luminance = (rgb) => rgb
    .map((value) => value / 255)
    .map((s, i) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i])
    .reduce((a, b) => a + b, 0);
  return elements.map((element) => {
    const grounds = [];
    for (let node = element; node; node = node.parentElement) {
      const ground = parse(getComputedStyle(node).backgroundColor);
      grounds.unshift(ground);
      if (ground.a === 1) break;
    }
    const page = document.documentElement.classList.contains('light') ? [255, 255, 255] : [15, 23, 42];
    const ground = grounds.reduce((under, top) => over(top, under), page);
    const [a, b] = [over(parse(getComputedStyle(element).color), ground), ground].map(luminance);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

async function captureNotice(page, notice, file) {
  await page.evaluate(({ title, body }) => {
    const card = document.createElement('section');
    card.setAttribute('data-captured-notification', '');
    card.style.cssText = 'position:fixed;z-index:1000;inset:24px 24px auto auto;box-sizing:border-box;width:min(360px, calc(100vw - 48px));padding:20px;border:1px solid var(--color-steel-300);border-radius:12px;background:var(--color-steel-950);color:var(--color-steel-50);font:16px/1.5 system-ui;box-shadow:0 4px 16px #0004';
    const heading = document.createElement('strong');
    heading.textContent = title;
    const line = document.createElement('p');
    line.textContent = body;
    card.append(heading, line);
    document.body.append(card);
  }, notice);
  await page.locator('[data-captured-notification]').screenshot({ path: file });
}

// The People count's words, as the page shows them: the base commit of a pull
// request made before the plain words shows the old ones, and one made after
// shows the new ones, so the capture reads either in both runs.
export const peopleCountText = {
  heading: /^(people in view|Persons Detected)$/,
  over: /^(More than this watch allows\.|\+1 INTRUDER)$/,
};

export async function captureWatchPages(browser, baseUrl, outDir, routes, openContext) {
  const after = process.env.PICTURE_VERSION === 'after';
  let failures = 0;
  const capture = async (route, look, width, run) => {
    if (!routes.includes(route)) return;
    const phone = width < 768;
    const context = await openContext(browser, {
      viewport: { width, height: phone ? 844 : 900 }, colorScheme: look,
      isMobile: phone, hasTouch: phone, serviceWorkers: 'block', reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      await run(context, page, new URL(route, baseUrl).href);
    } catch (error) {
      failures++;
      console.error(`failed watch capture for ${route}, ${width} px, ${look}: ${error.message}`);
    } finally {
      await context.close();
    }
  };

  for (const look of ['light', 'dark']) {
    for (const [route, name, classes, start, widths] of [
      // People's start key read ARM SYSTEM before it read Start watching; the base build of a
      // pull request made before the change shows the old words, so the capture reads either.
      ['/security/', 'people', [1, 1], /^(ARM SYSTEM|Start watching)$/, [390, 1280, 1440]],
      ['/wildlife/', 'wildlife', [24], /^Start (Monitoring|watching)$/, [390, 1280]],
    ]) {
      for (const width of widths) {
        await capture(route, look, width, async (context, page, address) => {
          await supplyModel(context, classes);
          await context.addInitScript(standInCamera, route.split('/')[1]);
          await page.goto(address);
          await page.getByRole('button', typeof start === 'string' ? { name: start, exact: true } : { name: start }).first().click({ timeout: 30_000 });
          const unified = name === 'wildlife' && (await page.locator('main.watch-grid').count()) > 0;
          const notice = await page.waitForFunction(() => window.watchNotice, null, { timeout: 20_000 });
          const suffix = `${width}-${look}.png`;
          const sighting = name === 'people'
            ? page.getByRole('button', { name: /^(DISARM|Stop alert)$/ }).first().locator('xpath=../..')
            // The sighting's name and time: the Animals page rates no animal's danger, so its entry
            // is found by the kind's name, which the base build before the change shows too.
            : page.getByText('Zebra', { exact: true }).first().locator('xpath=..');
          await sighting.screenshot({ path: path.join(outDir, `${name}-sighting-${suffix}`) });
          if (name === 'people' && width !== 1280) {
            const count = page.getByText(peopleCountText.heading).locator('xpath=../..');
            await count.getByText('2', { exact: true }).waitFor();
            await count.getByText(peopleCountText.over).waitFor();
            await count.screenshot({ path: path.join(outDir, `people-count-${suffix}`) });
          }
          if (after && name === 'people') {
            const ratios = await page.getByText('More than this watch allows.', { exact: true }).evaluateAll(readContrast);
            if (ratios.length !== 2 || ratios.some((ratio) => ratio < 4.5)) {
              throw new Error(`the words of the People alert stand at ${ratios.map((ratio) => ratio.toFixed(2)).join(' and ')}:1 in the ${look} look`);
            }
          }
          if (unified) {
            await page.getByRole('article', { name: /^Zebra,/ }).waitFor();
            await page.screenshot({ path: path.join(outDir, `watch-animals-visit-${suffix}`), fullPage: true });
          } else if (name === 'wildlife') {
            // The sightings kept until Clear All, with their heading.
            await page.getByRole('button', { name: 'Clear All', exact: true }).locator('xpath=..')
              .screenshot({ path: path.join(outDir, `wildlife-kept-${suffix}`) });
            const name = page.getByText('Zebra', { exact: true }).first();
            const size = await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
            if (after && size < 16) throw new Error(`the visit's name is ${size} px`);
            if (after && (await page.getByText(/danger|caution|high risk/i).count()) > 0) throw new Error('the Animals page rates a danger');
            await name.locator('xpath=../../..').screenshot({ path: path.join(outDir, `wildlife-visit-${suffix}`) });
          }
          // System notifications sit outside the page in Chromium. Capture the
          // exact title and body the watch handed the browser in a small preview.
          await captureNotice(page, await notice.jsonValue(), path.join(outDir, `${name}-notification-${suffix}`));
        });
      }
    }
  }

  // People's page after setup, before the watch starts: the base build shows
  // no camera there; the head shows the live picture with a box on each
  // person. The head is then captured during the wait and while watching.
  for (const look of ['light', 'dark']) {
    for (const width of [390, 1280]) {
      await capture('/security/', look, width, async (context, page, address) => {
        await supplyModel(context, [1, 1]);
        // The camera allowed, as after a setup that turned it on.
        await context.grantPermissions(['camera'], { origin: new URL(baseUrl).origin });
        await context.addInitScript(standInPeopleLive);
        await page.goto(address);
        const suffix = `${width}-${look}.png`;
        const start = page.getByRole('button', { name: /^(ARM SYSTEM|Start watching)$/ }).first();
        await start.waitFor({ timeout: 30_000 });
        // The model is ready once the start key takes a press.
        await page.waitForFunction(() => {
          const keys = [...document.querySelectorAll('main button')].filter((key) => /ARM SYSTEM|Start watching/.test(key.textContent || ''));
          return keys.length > 0 && keys.every((key) => !key.disabled);
        }, null, { timeout: 30_000 });
        if (after) {
          await page.waitForFunction(() => {
            const video = document.querySelector('main video');
            return video && video.srcObject && !video.paused && video.readyState >= 2;
          }, null, { timeout: 20_000 });
          await page.locator('[data-people-box]').nth(1).waitFor({ timeout: 30_000 });
        } else {
          await page.waitForTimeout(3_000);
        }
        await page.screenshot({ path: path.join(outDir, `people-live-open-${suffix}`), fullPage: true });
        if (!after) return;
        await start.click();
        await page.getByRole('button', { name: 'Start now', exact: true }).first().waitFor();
        await page.screenshot({ path: path.join(outDir, `people-live-wait-${suffix}`), fullPage: true });
        await page.getByRole('button', { name: 'Start now', exact: true }).first().click();
        await page.getByRole('button', { name: 'Stop', exact: true }).first().waitFor();
        await page.screenshot({ path: path.join(outDir, `people-live-watching-${suffix}`), fullPage: true });
      });
    }
  }

  for (const [route, name, selector] of [
    ['/wildlife/', 'wildlife-keys', '.way-head__keys'],
    ['/dashboard/', 'phone-keys', 'nav.phone-bar'],
    ['/404.html', 'not-found-keys', 'main .key-row'],
  ]) {
    await capture(route, 'light', 320, async (_context, page, address) => {
      await page.goto(address, { waitUntil: 'networkidle' });
      await page.addStyleTag({ content: enlargedText });
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.dispatchEvent(new Event('resize'));
      });
      if (route === '/wildlife/' && await page.locator('main.watch-grid').count()) {
        await page.locator('.watch-bar').screenshot({ path: path.join(outDir, 'wildlife-keys-320-light.png') });
        return;
      }
      const row = page.locator(selector);
      if (after) await row.getByRole('button', { name: 'Scroll right', exact: true }).waitFor({ timeout: 5_000 });
      await row.screenshot({ path: path.join(outDir, `${name}-320-light.png`) });
    });
  }
  return failures;
}
