/** @jest-environment node */
/**
 * The home page as it is served
 *
 * Renders the home page to the HTML a browser gets before any script runs
 * and reads it part by part: what the page says before script, the headline
 * and the lead, the start key, the statement and the closing block, the
 * capture, the five uses, how it works, what sets off an alert, free and open
 * source and the questions. Counts and sizes on the page are held to the code
 * they describe.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HomePage from '@/app/page';
import { SiteShell } from '@/components/layout/SiteShell';
import recording from '../public/home/runs/runs.json';
import { SETUP_CAMERA_STEP, SETUP_STEPS, SETUP_STEP_COUNT } from '@/lib/setup-steps';
import { MAX_PET_PHOTOS, MIN_PET_PHOTOS } from '@/lib/pet-photo-limits';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import * as detector from '@/lib/animal-detection';
import { MODEL_BYTES, MODEL_MANIFEST_BYTES, MODEL_SIZE_MB, MODEL_URL, MODEL_WEIGHTS_BYTES } from '@/lib/detection-model-facts';
import { STILLNESS_ALERT_MAX_MINUTES, STILLNESS_ALERT_MIN_MINUTES } from '@/lib/stillness-bounds';
import { mediaPath, type HomeRunManifest } from '@/lib/home-runs';
import { WAYS } from '@/lib/app-routes';
import { HOME_LAST_CHANGED } from '@/lib/page-last-changed';
import { homeRunPreloadScript, homeRunPreloads } from '@/lib/capture-preload';
import { barredWording, homeWordingInputs } from '../scripts/home-wording.cjs';
import { bare, served, words } from './helpers/served-html';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({
    status: { api: 'disconnected', ollama: 'disconnected' },
    isLocalOnly: true,
    retry: jest.fn(),
    config: { apiUrl: '', wsUrl: '' },
  }),
}));

const APP_ROOT = path.resolve(__dirname, '..');
const source = (...parts: string[]) => fs.readFileSync(path.join(APP_ROOT, ...parts), 'utf8');

const recorded = recording as unknown as HomeRunManifest;
const html = renderToStaticMarkup(<HomePage />);
const page = served(html);
const all = (selector: string) => Array.from(page.querySelectorAll(selector));
const one = (selector: string) => page.querySelector(selector);
const pageWords = words(page.body);
const count = (needle: string) => pageWords.split(needle).length - 1;

const HEADLINE = 'Open a web page on an old phone and it watches for your lost pet';
const LEAD = 'The phone becomes a free camera in your browser. It sounds its alert on a possible sighting of your pet, and names cats, dogs, birds and seven other kinds of animal as they come into view.';
const WAYS_HEADING = 'Computer vision in your browser for motion, people and animal detection';
const animalList = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(COCO_ANIMAL_CLASSES);
// What each run's poster shows. The caption under the player says what the run does.
const ALTS: Record<string, string> = {
  'lost-found': 'A possible sighting in SafeOS Lost and Found: a close-up from the camera beside Toffee’s saved photo of a kitten, over the words Could this be Toffee?',
  watching: 'SafeOS watching a kitten that sits on a grey carpet and faces the camera, with the Motion and Sound meters under the picture both reading Quiet.',
};

describe('the page reads before any script runs and asks for nothing', () => {
  it('has one main landmark and one H1, with every part\'s heading in the served HTML', () => {
    expect(all('main')).toHaveLength(1);
    expect(all('h1')).toHaveLength(1);
    expect(all('main h1, main h2').map(words)).toEqual([
      HEADLINE,
      WAYS_HEADING,
      'One device does the watching and the alerting',
      'What people set it up for',
      'Free on safeos.sh, with the code in the open',
    ]);
    for (const id of ['home-headline', 'how-it-works', 'uses', 'baby-nap', 'pet-out', 'elderly-parent', 'lost-pet', 'feeding-station', 'wildlife']) {
      expect(all(`[id="${id}"]`)).toHaveLength(1);
    }
  });

  it('serves the Guardian lockup and the detection explanation on home', () => {
    expect(one('.home-first [role="img"][aria-label="SafeOS Guardian"]')).not.toBeNull();
    expect(words(one('#how-it-works h2'))).toBe(WAYS_HEADING);
    expect(all('#how-it-works details')).toHaveLength(6);
  });

  it('shows Lost and Found and Watching at once, each its own player with its title and Play example key, and no step keys', () => {
    const region = one('section[aria-label="Recorded runs of SafeOS Guardian"]');
    expect(region).not.toBeNull();
    const players = Array.from(region!.querySelectorAll('[role="group"][data-player]'));
    expect(players.map((player) => player.getAttribute('data-player'))).toEqual(['lost-found', 'watching']);
    expect(players.map((player) => words(page.getElementById(player.getAttribute('aria-labelledby') ?? ''))))
      .toEqual(['Lost and Found', 'Watching']);
    for (const player of players) {
      const title = words(page.getElementById(player.getAttribute('aria-labelledby') ?? ''));
      expect(player.querySelectorAll('.home-run__frame video')).toHaveLength(1);
      const keys = Array.from(player.querySelectorAll('.home-run__frame button'));
      expect(keys.map((key) => [words(key), key.getAttribute('aria-label')])).toEqual([['Play example', 'Play example: ' + title]]);
    }
    expect(region!.querySelectorAll('[data-run]')).toHaveLength(0);
    expect(region!.querySelector('[aria-current]')).toBeNull();
    for (const name of ['Previous run', 'Next run', 'Play the recordings']) {
      expect(region!.querySelector('[aria-label="' + name + '"]')).toBeNull();
    }
  });

  // Every corner of both recordings holds words in some frame: Lost and
  // Found's "Watch for" and "Mute alerts" in its first two seconds, Watching's
  // "Alerts" from its alert on, and words at both feet. So the key stands in
  // its frame above the recording, and the recording's own box holds no key.
  it('stands each player\'s Play key in its frame above the recording, never over it', () => {
    const players = all('[role="group"][data-player]');
    expect(players).toHaveLength(2);
    for (const player of players) {
      const frame = player.querySelector('.home-run__frame');
      const screen = frame?.querySelector(':scope > .home-run__screen');
      expect(screen).not.toBeNull();
      expect(screen?.querySelectorAll('video')).toHaveLength(1);
      expect(screen?.querySelectorAll('button, a')).toHaveLength(0);
      const key = frame?.querySelector(':scope > button.home-run__toggle');
      expect(key).not.toBeNull();
      // The key comes first in the frame, so it reads and lays out before the recording.
      expect(Number(key?.compareDocumentPosition(screen!)) & 4).toBe(4);
    }
    // The stylesheet takes the key out of the picture: it is in the frame's
    // flow, not laid over it, and the recording keeps its square.
    const css = source('src', 'styles', 'visitor.css');
    const rule = (selector: string) => css.match(new RegExp('\\n' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? '';
    expect(rule('.home-run__toggle')).toMatch(/min-height:\s*44px/);
    expect(rule('.home-run__toggle')).not.toMatch(/position:\s*absolute/);
    expect(rule('.home-run__screen')).toMatch(/aspect-ratio:\s*1/);
    expect(rule('.home-run__frame')).not.toMatch(/aspect-ratio/);
  });

  it('serves the recorded manifest’s titles and square poster sizes on home', () => {
    const region = one('section[aria-label="Recorded runs of SafeOS Guardian"]');
    expect(region).not.toBeNull();
    expect(Array.from(region!.querySelectorAll('.home-run__title')).map(words))
      .toEqual(recorded.runs.map(({ key }) => key));
    const templates = Array.from(region!.querySelectorAll<HTMLTemplateElement>('template[data-run-poster]'));
    expect(templates.map((template) => template.dataset.runPoster)).toEqual(recorded.runs.map(({ id }) => id));
    for (const run of recorded.runs) {
      const template = templates.find((candidate) => candidate.dataset.runPoster === run.id);
      for (const variant of Object.values(run.variants.square)) {
        const file = variant.poster.webp;
        const image = template?.content.querySelector('source[srcset="/' + file.path + '"]');
        expect([Number(image?.getAttribute('width')), Number(image?.getAttribute('height'))]).toEqual([file.width, file.height]);
      }
    }
  });

  it('shows the line for a page whose script did not start, under the statement, until the app marks itself started', () => {
    const line = one('#home-needs-script');
    expect(words(line)).toBe('Setup needs JavaScript. The rest of this page reads without it.');
    expect(line?.hasAttribute('hidden')).toBe(false);
    expect(line?.previousElementSibling).toBe(one('.home-statement'));
    // One mechanism hides it: an inline script that waits for the app's own mark.
    const script = line?.nextElementSibling;
    expect(script?.tagName).toBe('SCRIPT');
    expect(script?.textContent).toContain("getAttribute('data-app-started')==='true'");
    expect(script?.textContent).toContain('line.hidden=true');
    // The shell sets that mark once its script has started.
    expect(source('src', 'components', 'layout', 'SiteShell.tsx')).toContain("setAttribute('data-app-started', 'true')");
  });

  describe('the line\'s own script, run in a page', () => {
    // Runs the script served beside the line in a page of its own. The page's
    // timers are held so a test can say when the wait for the app has ended.
    function runLineScript() {
      const script = one('#home-needs-script')?.nextElementSibling?.textContent || '';
      const timers: (() => void)[] = [];
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { JSDOM } = require('jsdom') as {
        JSDOM: new (html: string, options: { runScripts: string; beforeParse: (window: { setTimeout: unknown }) => void }) => { window: { document: Document } };
      };
      const dom = new JSDOM(
        `<!doctype html><html><body><p id="home-needs-script">Setup needs JavaScript.</p><script>${script}</script></body></html>`,
        {
          runScripts: 'dangerously',
          beforeParse(window) {
            window.setTimeout = (callback: () => void) => {
              timers.push(callback);
              return timers.length;
            };
          },
        }
      );
      const document = dom.window.document;
      return { document, line: document.getElementById('home-needs-script') as HTMLElement, endWait: () => timers.splice(0).forEach((callback) => callback()) };
    }

    it('hides the line at once, since a script that runs proves scripts are on', () => {
      const { line } = runLineScript();
      expect(line.hidden).toBe(true);
    });

    it('shows it again when the app has not marked itself started by the end of the wait', () => {
      const { line, endWait } = runLineScript();
      endWait();
      expect(line.hidden).toBe(false);
    });

    it('keeps it hidden once the app has marked itself started', async () => {
      const { document, line, endWait } = runLineScript();
      document.documentElement.setAttribute('data-app-started', 'true');
      await new Promise((resolve) => setImmediate(resolve));
      endWait();
      expect(line.hidden).toBe(true);
    });
  });

  it('holds no wrapper that waits for script before the page is shown', () => {
    expect(source('src', 'components', 'ThemeProvider.tsx')).not.toMatch(/opacity-0/);
    expect(html).not.toMatch(/opacity-0/);
  });

  it('asks nothing of another company: every picture, script and preload is the site\'s own', () => {
    const templates = all('template[data-run-poster]') as HTMLTemplateElement[];
    const posterAddresses = templates.flatMap(({ content }) => [
      ...Array.from(content.querySelectorAll('img'), (image) => image.getAttribute('src')),
      ...Array.from(content.querySelectorAll('source'), (source) => source.getAttribute('srcset')),
    ]);
    const addresses = [
      ...posterAddresses,
      ...all('img').map((image) => image.getAttribute('src')),
      ...all('source').map((item) => item.getAttribute('srcset')),
      ...all('link').map((link) => link.getAttribute('href')),
      ...all('script[src]').map((script) => script.getAttribute('src')),
    ];
    // Each player's square posters in both looks (WebP and AVIF), their fallback and the QR code at least.
    expect(addresses.length).toBeGreaterThan(10);
    for (const address of addresses) expect(address).toMatch(/^\/(?!\/)/);
  });

  it('gives every picture its width and height, so nothing moves when it loads', () => {
    for (const image of all('img')) {
      expect(Number(image.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(image.getAttribute('height'))).toBeGreaterThan(0);
    }
  });
});

describe('how camera frames, sound and photos reach the alert', () => {
  it('serves the diagram as stages with only the connections each check uses', () => {
    const figure = one('#how-it-works figure.home-diagram');
    expect(figure).not.toBeNull();
    expect(words(figure?.querySelector('figcaption'))).toBe(
      'How SafeOS reads the camera and microphone, what it keeps and what a server adds'
    );
    const stages = Array.from(figure?.querySelectorAll('ol > li') ?? []);
    expect(stages.map((stage) => Array.from(stage.querySelectorAll('[data-node]'), (node) => node.getAttribute('data-node')))).toEqual([
      ['camera', 'microphone', 'pet-photos'],
      ['motion', 'picture-change', 'sound', 'lost-found', 'people-wildlife'],
      ['alert', 'storage'],
      ['server-frames', 'server-alerts', 'server-model'],
    ]);
    expect(words(figure?.querySelector('[data-band="browser"]'))).toBe('In your browser, on the device that watches');
    expect(words(figure?.querySelector('[data-band="server"]'))).toBe('Only with a server you run');

    const connections: Record<string, string[]> = {
      motion: ['camera'],
      'picture-change': ['camera'],
      sound: ['microphone'],
      'lost-found': ['camera', 'pet-photos'],
      'people-wildlife': ['camera'],
      alert: ['motion', 'picture-change', 'sound', 'lost-found', 'people-wildlife'],
    };
    const edges = Array.from(figure?.querySelectorAll('[data-from], [data-to]') ?? [], (edge) => {
      expect(edge.getAttribute('aria-hidden')).toBe('true');
      return `${edge.getAttribute('data-from')}:${edge.getAttribute('data-to')}`;
    });
    expect(edges.sort()).toEqual(Object.entries(connections).flatMap(([to, from]) => from.map((source) => `${source}:${to}`)).sort());
  });

  it('names the inputs of each check and the alert in reading order', () => {
    const sources: Record<string, string> = {
      motion: 'From Camera',
      'picture-change': 'From Camera',
      sound: 'From Microphone',
      'lost-found': "From Camera · Your pet's photos",
      'people-wildlife': 'From Camera',
      alert: 'From Motion · Picture change · Sound level · Lost and Found · People and Animals',
    };
    for (const [id, label] of Object.entries(sources)) {
      const node = one(`[data-node="${id}"]`);
      const text = node?.querySelector('.home-diagram__inputs');
      expect(text?.closest('[aria-hidden="true"], [hidden]')).toBeNull();
      expect(words(text)).toBe(label);
      expect(node?.hasAttribute('aria-describedby')).toBe(false);
    }
  });

  it('says that the browser must allow the alert notification', () => {
    expect(words(one('[data-node="alert"]'))).toContain(
      'a sound, a notification if the browser allows it, and a line in History'
    );
  });

  it('uses the same bird glyph in the diagram, the model card and the wildlife use', () => {
    const bird = one('[data-card="wildlife"] summary svg');
    expect(bird).not.toBeNull();
    expect(one('[data-node="people-wildlife"] svg')?.outerHTML).toBe(bird?.outerHTML);
    expect(one('#wildlife svg')?.outerHTML).toBe(bird?.outerHTML);
  });
});

it('keeps home components independent of the dashboard', () => {
  const directory = path.join('src', 'components', 'home');
  for (const file of fs.readdirSync(path.join(APP_ROOT, directory)).filter((name) => /\.tsx?$/.test(name))) {
    expect(source(directory, file)).not.toMatch(/from\s+['"](?:@\/components\/|(?:\.\.\/)+)dashboard(?:['"/])/);
  }
});

it.each(['.home-server__list'])('preserves list semantics for %s', (selector) => {
  expect(one(selector)?.getAttribute('role')).toBe('list');
});

it('publishes the People and Animals lines in the home structured data', () => {
  const data = one('script[type="application/ld+json"]')?.textContent ?? '';
  expect(data).toContain('People: an alert when someone comes into view, from an object-detection model that runs in the browser');
  expect(data).toContain(`Animals: names ${COCO_ANIMAL_CLASSES.length} kinds of animal (${animalList}) and keeps one entry a visit`);
  expect(data).not.toContain('Wildlife:');
});

it('publishes the day the home page last changed', () => {
  expect(HOME_LAST_CHANGED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(one('script[type="application/ld+json"]')?.textContent).toContain('"dateModified":"' + HOME_LAST_CHANGED + '"');
});

describe('headline and lead', () => {
  it('says where to open it and what the old phone does in the H1, then the camera, the alert and the other jobs in the lead', () => {
    expect(words(one('h1'))).toBe(HEADLINE);
    expect(one('main h1, main h2, main h3')).toBe(one('h1'));
    // "pet" never stands on a line of its own.
    expect(one('h1')?.textContent).toMatch(/lost\u00a0pet$/);
    const lead = one('.home-lead');
    expect(words(lead)).toBe(LEAD);
    expect(lead?.tagName).toBe('P');
    // The lead is the first paragraph after the H1, above the key.
    expect(lead?.previousElementSibling).toBe(one('h1'));
    expect(Number(lead?.compareDocumentPosition(one('.home-first a.key')!)) & 4).toBe(4);
    // The limit stands beside the claim: a possible sighting, never a find.
    expect(words(lead)).toContain('a possible sighting');
    // The benefits block is gone; its facts stand in the lead, step 1, the one-device block and the storage card.
    expect(one('.home-benefits')).toBeNull();
    expect(pageWords).not.toContain('What SafeOS is');
  });

  it('leads with the offer and keeps the old promotional wording off the page', () => {
    expect(words(one('h1'))).not.toMatch(/no account|nothing|never|private|stays/i);
    for (const gone of ['Experimental Supplemental Monitoring Tool', 'tech-savvy']) expect(pageWords).not.toContain(gone);
  });
});

describe('start action and the limit statement', () => {
  it('serves the start key, a plain link to setup that reads "Start setup", with How it works beside it', () => {
    const keys = all('.home-first__start a, .home-first__start button');
    expect(keys.map(words)).toEqual(['Start setup', 'How it works']);
    expect(bare(keys[0].getAttribute('href'))).toBe('/setup');
    expect(bare(keys[1].getAttribute('href'))).toBe('/how-it-works');
    // Both stand in one row, the start key first.
    expect(keys[0].parentElement).toBe(keys[1].parentElement);
    expect(keys[0].parentElement?.classList.contains('key-pair')).toBe(true);
    // The arrow is decoration.
    expect(keys[0].querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('says once, directly under the key, that SafeOS adds an alert and does not replace a person nearby', () => {
    expect(words(one('.home-statement'))).toBe(
      'SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the camera, so stay within reach.'
    );
    expect(one('.home-statement')?.parentElement).toBe(one('.home-first a.key')?.closest('.home-first__start'));
    expect(count('It does not replace a person nearby.')).toBe(1);
    for (const gone of ['supplementary', 'NOT a replacement', 'babysitter', 'carer', 'security system', 'Takes less than 2 minutes']) {
      expect(pageWords.toLowerCase()).not.toContain(gone.toLowerCase());
    }
  });

  it('closes with the one absence line, the step count and the camera step read from setup\'s own list, and the start key again', () => {
    expect(SETUP_STEPS).toEqual(['camera', 'use']);
    expect(SETUP_STEP_COUNT).toBe(2);
    expect(SETUP_CAMERA_STEP).toBe(1);
    expect(all('.home-closing h2, .home-closing p, .home-closing a').map(words)).toEqual([
      'No account and no paid plan.',
      `Setup has ${SETUP_STEP_COUNT} short steps and asks for the camera at step ${SETUP_CAMERA_STEP}.`,
      'Start setup',
      'How it works',
    ]);
    expect(bare(one('.home-closing a')?.getAttribute('href'))).toBe('/setup');
    // The closing key never stands alone on its row: How it works stands beside it.
    expect(one('.home-closing .key-pair')?.children).toHaveLength(2);
    // Setup draws its steps from the same list.
    expect(source('src', 'components', 'setup', 'SetupFlow.tsx')).toMatch(/SETUP_STEPS\[step - 1\]/);
  });
});

describe('recorded app runs', () => {
  const first = recorded.runs[0];
  const region = one('section[aria-label="Recorded runs of SafeOS Guardian"]');

  it('serves the setup key and statement before the recording', () => {
    const order = one('.home-first__start')?.compareDocumentPosition(region!);
    expect(Number(order) & 4).toBe(4);
  });

  it('serves each run’s player in the manifest’s order, with its title, caption, frame and described video', () => {
    const players = Array.from(region!.querySelectorAll('[data-player]'));
    expect(players.map((player) => player.getAttribute('data-player'))).toEqual(recorded.runs.map(({ id }) => id));
    for (const [index, player] of players.entries()) {
      const run = recorded.runs[index];
      expect(words(player.querySelector('.home-run__title'))).toBe(run.key);
      expect(words(player.querySelector('[data-run-caption]'))).toBe(run.description);
      expect(player.querySelectorAll('.home-run__frame .corner-ticks i')).toHaveLength(4);
      expect(player.querySelector('video')?.getAttribute('aria-describedby')).toBe('home-run-description-' + run.id);
      expect(player.querySelector('video')?.getAttribute('aria-label')).toBe(ALTS[run.id]);
    }
  });

  it('names each poster by what it shows, apart from the caption, so a screen reader does not hear the caption twice', () => {
    for (const run of recorded.runs) {
      const player = one(`[data-player="${run.id}"]`);
      const alt = ALTS[run.id];
      expect(alt).toBeDefined();
      expect(alt).not.toBe(run.description);
      expect(player?.querySelector('[role="img"].home-run__first-poster')?.getAttribute('aria-label')).toBe(alt);
      const template = player?.querySelector<HTMLTemplateElement>('template[data-run-poster]');
      expect(template?.content.querySelector('img')?.getAttribute('alt')).toBe(alt);
      expect(words(player?.querySelector('[data-run-caption]'))).toBe(run.description);
    }
  });

  it('serves both captions in the page, so a page with scripts off needs no list of the runs', () => {
    expect(all('[data-run-caption]').map(words)).toEqual([
      'The kitten clip compared with a photo from another day, and a possible sighting.',
      'On a kitten clip, the kitten walks past, Motion crosses its line and the alert arrives.',
    ]);
    expect(all('noscript li')).toHaveLength(0);
  });

  it('puts the light it needs beside Lost and Found\'s claim, in its caption\'s line', () => {
    const caption = one('[data-player="lost-found"] .home-run__caption');
    expect(words(caption)).toBe('The kitten clip compared with a photo from another day, and a possible sighting. It works best in daylight.');
    expect(words(caption?.querySelector('[data-run-note]') ?? null)).toBe('It works best in daylight.');
    expect(one('[data-player="watching"] [data-run-note]')).toBeNull();
  });

  it('describes Lost and Found holding its possible sighting to check by eye', () => {
    const video = region?.querySelector('[data-player="lost-found"] video');
    const description = page.getElementById(video?.getAttribute('aria-describedby') ?? '');
    expect(Array.from(description?.querySelectorAll('li') ?? [], words).at(-1)).toBe(
      '5–9 seconds. A possible sighting asks "Could this be Toffee?" with the camera\'s picture beside the saved photo, to check by eye.'
    );
  });

  it('holds no Dashboard or Settings run', () => {
    for (const id of ['dashboard', 'settings']) {
      expect(region?.querySelector('[data-player="' + id + '"]')).toBeNull();
      expect(page.getElementById('home-run-description-' + id)).toBeNull();
      expect(one('template[data-run-poster="' + id + '"]')).toBeNull();
    }
  });

  it('frames the wide Watching run without app chrome', () => {
    const run = recorded.runs.find((entry) => entry.id === 'watching')!;
    for (const { crop, words: posterWords } of Object.values(run.variants.wide)) {
      expect(crop.y).toBeGreaterThan(0);
      const text = posterWords.map(({ word }) => word).join(' ');
      expect(text).not.toMatch(/SafeOS|Guardian|Settings Help|Motion and sound alerts that run in your browser/);
      expect(text).toMatch(/Motion .*Sound /);
    }
  });

  it('plays Lost and Found first of two, enrolled from photo 1 alone, and holds its possible sighting at the end', () => {
    const run = recorded.runs.find(({ id }) => id === 'lost-found');
    expect(recorded.runs.map(({ id }) => id)).toEqual(['lost-found', 'watching']);
    expect(recorded.omitted.map(({ id }) => id)).toEqual(['alert']);
    // Photos 2 and 3 are stills from the recording the clip comes from.
    expect(run?.photos).toEqual(['home/lost-found/photo-1.jpg']);
    expect(run?.clip).toBe('home/sample-clip.mp4');
    for (const size of ['square', 'wide'] as const) {
      for (const variant of Object.values(run!.variants[size])) {
        const text = variant.words.map(({ word }) => word).join(' ');
        expect(text).toMatch(/Could this be Toffee\?/);
        expect(text).toMatch(/Toffee’s saved photo/);
        expect(variant.watchEvents?.map(({ kind }) => kind)).toEqual(['sighting']);
        expect(run!.seconds - variant.pictureAt!).toBeGreaterThanOrEqual(2.5);
      }
    }
  });

  it('starts the Watching crops below the sticky header divider', () => {
    const watching = recorded.runs.find(({ id }) => id === 'watching')!;
    // The square and wide headers are 56px and 64px tall, with a 1px shadow below.
    for (const [size, dividerBottom] of [['square', 57], ['wide', 65]] as const) {
      for (const { crop } of Object.values(watching.variants[size])) {
        expect(crop.y).toBeGreaterThan(dividerBottom);
      }
    }
  });

  // Side by side a player is at most about 470 px wide, under the 560 and 672 px
  // the wide recordings need for their smallest words to show at 14 px, so
  // both players play the square recordings at every width.
  it('keeps a dimensioned square poster for every look in an inert template, and no wide one', () => {
    const templates = all('template[data-run-poster]') as HTMLTemplateElement[];
    expect(templates.map((template) => template.dataset.runPoster)).toEqual(recorded.runs.map(({ id }) => id));
    for (const [index, template] of templates.entries()) {
      const run = recorded.runs[index];
      expect(template.content.querySelector('img')?.getAttribute('alt')).toBe(ALTS[run.id]);
      for (const look of ['dark', 'light'] as const) {
        for (const file of Object.values(run.variants.square[look].poster)) {
          const source = template.content.querySelector('source[srcset="' + mediaPath(file) + '"]');
          expect([Number(source?.getAttribute('width')), Number(source?.getAttribute('height'))])
            .toEqual([file.width, file.height]);
        }
        for (const file of Object.values(run.variants.wide[look].poster)) {
          expect(template.content.querySelector('source[srcset="' + mediaPath(file) + '"]')).toBeNull();
        }
      }
    }
    expect(all('img').map((element) => element.getAttribute('src'))).toEqual(['/home/site-qr.svg']);
  });

  it('preloads the first picture using the same URLs as first paint, and gives each frame its own poster', () => {
    expect(html).toContain(homeRunPreloadScript(first));
    const frames = Array.from(region?.querySelectorAll('.home-run__frame') ?? []);
    expect(frames).toHaveLength(recorded.runs.length);
    expect(all('link[rel="preload"][as="image"]')).toHaveLength(0);
    expect(homeRunPreloads(first).map(({ look }) => look)).toEqual(['dark', 'light']);
    for (const { href } of homeRunPreloads(first)) expect(frames[0].getAttribute('style')).toContain(href);
    for (const [index, frame] of frames.entries()) {
      for (const look of ['dark', 'light'] as const) {
        expect(frame.getAttribute('style')).toContain(mediaPath(recorded.runs[index].variants.square[look].poster.webp));
      }
    }
    expect(one('noscript style')?.textContent).toContain('var(--run-poster)');
  });
});

describe('the calls beside the recorded runs', () => {
  const region = one('section[aria-label="Recorded runs of SafeOS Guardian"]');
  const calls = Array.from(region?.querySelectorAll('.home-run__call') ?? []);

  it('serves each call directly under its own player, on the row of that player’s title', () => {
    const players = Array.from(region?.querySelectorAll('[data-player]') ?? []);
    expect(players.map((player) => {
      const call = player.querySelector('.home-run__call');
      return `${player.getAttribute('data-player')}: ${words(call)} ${bare(call?.getAttribute('href') ?? null)}`;
    })).toEqual([
      'lost-found: Watch for your lost pet /dashboard?way=lost-found',
      'watching: Start watching /dashboard?way=monitor',
    ]);
    for (const player of players) {
      const frame = player.querySelector('.home-run__frame');
      const row = frame?.nextElementSibling;
      expect(row?.classList.contains('home-run__head')).toBe(true);
      expect(Array.from(row?.children ?? [], (child) => child.className)).toEqual(['home-run__title', 'home-run__call']);
      expect(player.querySelectorAll('.home-run__call')).toHaveLength(1);
    }
    for (const link of calls) expect(link.querySelector('img, svg')).toBeNull();
  });

  it('opens the dashboard with a way it knows from every call, never setup', () => {
    const links = Array.from(region?.querySelectorAll('.home-run__call') ?? []);
    for (const link of links) expect(bare(link.getAttribute('href')).split('?')[0]).toBe('/dashboard');
    const named = links.map((link) => new URL(link.getAttribute('href') ?? '', 'https://safeos.sh').searchParams.get('way'));
    expect(named).toEqual(['lost-found', 'monitor']);
    for (const id of named) expect(WAYS.map((way) => String(way.id))).toContain(id);
  });

  it('drops the line on People and Wildlife under the runs: the four jobs under the lead say what it watches for', () => {
    expect(region?.querySelector('.home-run__people')).toBeNull();
    expect(words(one('.home-first'))).not.toContain('To get an alert when a person or one of');
  });

  it('keeps the calls as links, with Start setup and How it works the two keys of the first screen', () => {
    expect(calls).toHaveLength(2);
    expect(calls.every((link) => link.tagName === 'A')).toBe(true);
    expect(region?.querySelectorAll('.home-run__head button')).toHaveLength(0);
    expect(all('.home-first a.key').map((key) => `${words(key)} ${bare(key.getAttribute('href'))}`)).toEqual([
      'Start setup /setup',
      'How it works /how-it-works',
    ]);
  });

  it('says nothing of a search for a person', () => {
    const hero = [one('.home-first h1'), one('.home-lead'), one('.home-jobs'), one('.home-statement'), region].map(words).join(' ');
    expect(hero).toContain('People, motion and sound in a room');
    expect(hero).not.toMatch(/missing|lost person|find (?:a|your|the) (?:person|people)|track|identif|recogni/i);
    expect(hero).not.toMatch(barredWording);
  });
});

describe('the first screen\'s claim: the lead and the four jobs', () => {
  it('names a possible sighting and the kinds of animal in the lead, with the detector\'s count', () => {
    expect(words(one('.home-lead'))).toBe(
      'The phone becomes a free camera in your browser. It sounds its alert on a possible sighting of your pet, and names cats, dogs, birds and seven other kinds of animal as they come into view.'
    );
    expect(COCO_ANIMAL_CLASSES).toHaveLength(10);
  });

  it('lists four jobs as links to their use pages, in the served HTML, after the lead', () => {
    const jobs = one('ul.home-jobs');
    expect(jobs).not.toBeNull();
    expect(Array.from(jobs?.querySelectorAll('li > a') ?? [], (link) => `${words(link)} ${bare(link.getAttribute('href'))}`)).toEqual([
      'A lost cat or dog coming back to the door /uses/lost-pet',
      'Strays at the food bowl /uses/feeding-station',
      'Birds at a feeder or in the yard /uses/wildlife',
      'People, motion and sound in a room /uses',
    ]);
    expect(Number(one('.home-lead')?.compareDocumentPosition(jobs!)) & 4).toBe(4);
    expect(jobs?.querySelectorAll('button, img')).toHaveLength(0);
  });

  it('puts the key row and the safety line before the four jobs, so reading and Tab follow the order the screen shows at every width', () => {
    const jobs = one('ul.home-jobs');
    // Start setup, How it works and the safety line come first in the page's order ...
    expect(Number(one('.home-first__start')?.compareDocumentPosition(jobs!)) & 4).toBe(4);
    expect(Number(one('.home-statement')?.compareDocumentPosition(jobs!)) & 4).toBe(4);
    // ... and in the drawn order: no width moves the jobs above the key row.
    const css = source('src', 'styles', 'visitor.css');
    expect(css).toMatch(/\.home-first__start \{ grid-row: 2; \}/);
    expect(css).toMatch(/\.home-jobs \{ grid-row: 3; \}/);
    expect(css).not.toMatch(/\.home-jobs \{ grid-row: 2; \}/);
  });

  it('puts How it works beside Start setup on one row, never Start setup alone', () => {
    const row = one('.home-first__start .key-pair');
    expect(Array.from(row?.children ?? [], (child) => words(child))).toEqual(['Start setup', 'How it works']);
    expect(bare(row?.querySelector('a.key--outline')?.getAttribute('href') ?? null)).toBe('/how-it-works');
  });
});

describe('what people set it up for', () => {
  const entries = all('#uses ul.home-uses > li');

  it('names six situations in order, each with its anchor on its H3 and its name linking its own page', () => {
    expect(words(one('#uses h2'))).toBe('What people set it up for');
    expect(entries.map((entry) => `${entry.querySelector('h3')?.id}: ${words(entry.querySelector('h3'))} ${bare(entry.querySelector('h3 a')?.getAttribute('href'))}`)).toEqual([
      "baby-nap: A baby's nap /uses/baby-nap",
      'pet-out: A pet while you are out /uses/pet-out',
      'elderly-parent: An elderly parent /uses/elderly-parent',
      'lost-pet: A lost pet near home /uses/lost-pet',
      'feeding-station: Strays at a food bowl /uses/feeding-station',
      'wildlife: Backyard wildlife /uses/wildlife',
    ]);
  });

  it('says what SafeOS does in each situation and where it stops', () => {
    const body = (index: number) => Array.from(entries[index].querySelectorAll('p')).map(words);
    expect(body(0)).toEqual([
      'Motion and loud-sound alerts for a short nap while you are close by. It reacts to movement and noise in the room.',
      'SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS. Safe-sleep guidance (NIH)',
    ]);
    expect(body(1)).toEqual([
      'Leave an old phone watching for a short while. It can play a sound you recorded when it sees motion, and History lists each alert for when you are back.',
    ]);
    expect(body(2)).toEqual([
      'Set the device up together, with their agreement. It alerts in the room on motion, a loud sound or a set time of stillness. It cannot tell why nothing has moved or whether someone needs help, and it calls no one.',
    ]);
    expect(body(3)).toEqual([
      "Point a camera at the yard or the porch. SafeOS compares what it sees with the colours and shape in your pet's photos and alerts on a possible sighting. It cannot tell your pet from a look-alike, so post an alert on PawBoost or Petco Love Lost too.",
    ]);
    expect(body(4)).toEqual([
      `Point a phone at the bowl. It names each cat or dog that comes to eat, among the ${COCO_ANIMAL_CLASSES.length} kinds of animal it knows, and keeps one entry a visit, with its picture unless you turn that off.`,
    ]);
    expect(body(5)).toEqual([
      `Point a phone at a feeder or the yard. The Animals page names birds, cats and dogs among ${COCO_ANIMAL_CLASSES.length} kinds of animal and keeps one entry a visit, with its picture unless you turn that off.`,
    ]);
  });

  it('carries the not-a-medical-device sentence once, under the baby entry, with its NIH link in a new tab', () => {
    const sentence = 'SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS.';
    expect(count(sentence)).toBe(1);
    // The entry's first link is its name, to its page; the sentence's link follows.
    const link = entries[0].querySelector('p a');
    expect(words(link)).toBe('Safe-sleep guidance (NIH)');
    expect(link?.getAttribute('href')).toBe('https://safetosleep.nichd.nih.gov/reduce-risk/reduce');
    expect(link?.getAttribute('target')).toBe('_blank');
    for (const health of ['medical', 'breathing', 'SIDS']) expect(count(health)).toBe(1);
    for (const gone of ['vital', 'falls', 'babysitter', 'carer', 'identify']) expect(pageWords.toLowerCase()).not.toContain(gone);
    // It is the one link on the page that opens a new tab.
    expect(all('a[target]')).toHaveLength(1);
  });

  it('links PawBoost and Petco Love Lost in the lost pet paragraph', () => {
    const links = Array.from(entries[3].querySelectorAll('p a'));
    expect(links.map((link) => `${words(link)} ${link.getAttribute('href')}`)).toEqual([
      'PawBoost https://www.pawboost.com/',
      'Petco Love Lost https://lost.petcolove.org/',
    ]);
    for (const link of links) expect(link.querySelector('img, svg')).toBeNull();
  });

  it('serves a link to the dashboard with the requested way, and its answer for Motion and sound, on each use', () => {
    expect(all('#uses .home-use__key').map((link) => `${words(link)} ${bare(link.getAttribute('href'))}`)).toEqual([
      'Set it up for a nap /dashboard?way=monitor&use=baby',
      'Set it up for your pet /dashboard?way=monitor&use=pet',
      'Set it up together /dashboard?way=monitor&use=elderly',
      'Set it up for a lost pet /dashboard?way=lost-found',
      'Set it up for a feeding station /dashboard?way=wildlife',
      'Set it up for wildlife /dashboard?way=wildlife',
    ]);
    expect(words(one('#uses'))).not.toMatch(/FREE|Quick Start|SUPPLEMENTARY/);
    expect(all('#uses button')).toHaveLength(0);
  });
});

describe('watching and alerting on one device', () => {
  it('gives three numbered steps, with the step count and the camera step read from setup\'s list', () => {
    expect(words(one('#one-device h2'))).toBe('One device does the watching and the alerting');
    expect(words(one('#one-device h2 + .home-p'))).toBe(
      'The device that watches is the one that sounds the alert. It shows a notification if the browser allows it and lists the alert in History, with a picture of the moment unless you turn that off. To reach another phone, you run a server of your own.'
    );
    const steps = all('#one-device ol.home-steps > li');
    expect(steps.map((step) => [words(step.querySelector('h3')), words(step.querySelector('p'))])).toEqual([
      [
        'Open safeos.sh on the device that will watch.',
        'An old phone, a tablet or a laptop works, and so does a USB webcam. SafeOS uses any camera your browser can open. Point it at any spot, indoors or out. Plug it in, keep it out of direct sun and set its screen to stay on, because a device that sleeps stops watching.',
      ],
      [
        'Go through setup.',
        `It has ${SETUP_STEP_COUNT} short steps. At step ${SETUP_CAMERA_STEP} the browser asks for the camera and microphone, then you say what the device is watching.`,
      ],
      [
        'Stay within earshot.',
        'The alert is a sound on that device, so stay where you can hear it. A motion or sound alert nobody acknowledges climbs five levels, each louder, and the top level repeats until it is acknowledged.',
      ],
    ]);
    const section = words(one('#one-device'));
    for (const device of ['phone', 'tablet', 'laptop', 'USB webcam']) expect(section).toContain(device);
  });

  it('shows a QR code of the site\'s address that loads as it nears the screen, with its caption', () => {
    const code = one('#one-device .home-qr img');
    expect(code?.getAttribute('alt')).toBe('QR code for https://safeos.sh/');
    expect(code?.getAttribute('loading')).toBe('lazy');
    expect(words(one('#one-device .home-qr figcaption'))).toBe('Scan to open safeos.sh on the phone or tablet that will watch.');
  });

  it('says what a visitor\'s own server adds and links the server guide', () => {
    expect(words(one('.home-how__note h3'))).toBe('What a server you run adds');
    expect(words(one('.home-how__note p'))).toBe(
      'safeos.sh shows the camera and sounds the alert only on the device that is watching. A server you run adds:'
    );
    expect(all('.home-server__list li').map(words)).toEqual([
      "Email, text and Telegram alerts, from the server's own look at the frames",
      'Descriptions of frames by a model on the server, or a hosted model when you give it a key',
    ]);
    const link = one('.home-how__note a');
    expect(words(link)).toBe('Read the server guide on GitHub');
    expect(link?.getAttribute('href')).toBe(
      'https://github.com/framerslab/safeos/blob/master/docs/DEPLOYMENT.md#option-b-full-stack-deployment'
    );
  });
});

describe('the browser checks and what stays on this device', () => {
  const card = (id: string) => one(`#how-it-works details[data-card="${id}"]`);
  const paragraphs = (id: string) => Array.from(card(id)?.querySelectorAll('.home-detection__body p') ?? [], words);

  it('serves six closed disclosures in one native group', () => {
    const cards = all('#how-it-works details');
    expect(cards.map((entry) => words(entry.querySelector('summary h3')))).toEqual([
      'Motion and sound', 'Lost and Found', 'People', 'Animals',
      'Works offline once saved', 'What stays on your device',
    ]);
    expect(cards.map((entry) => entry.getAttribute('data-card'))).toEqual(['motion', 'lost-found', 'people', 'wildlife', 'offline', 'storage']);
    for (const entry of cards) {
      expect(entry.getAttribute('name')).toBe('home-detection');
      expect(entry.hasAttribute('open')).toBe(false);
      expect(words(entry.querySelector('.home-detection__summary'))).not.toBe('');
    }
  });

  it('lets the title, tags and closed sentence name each disclosure', () => {
    const summaries = all('#how-it-works details > summary');
    expect(summaries).toHaveLength(6);
    for (const summary of summaries) {
      expect(summary.hasAttribute('aria-labelledby')).toBe(false);
      expect(summary.hasAttribute('aria-label')).toBe(false);
    }
  });

  it('opens with four ways to watch, says once which run a model, and gives each way its first line', () => {
    expect(words(one('#how-it-works .home-detection__lead'))).toBe(
      'Pick one of four ways to watch. Motion and sound compares each camera frame with the one before and reads the microphone\'s level. '
      + 'Lost and Found compares the camera\'s picture with photos of your pet, by colour and shape. '
      + `People and Animals run an object-detection model for people and ${COCO_ANIMAL_CLASSES.length} kinds of animal. Open a card to see how each one works.`
    );
    expect(WAYS).toHaveLength(4);
    const summary = (id: string) => words(card(id)?.querySelector('.home-detection__summary'));
    expect(summary('motion')).toBe(
      'It compares each camera frame with the one before, five times a second, and reads the microphone\'s level ten times a second. '
      + 'It alerts when movement or loudness stays above the level you set. It reads how loud a sound is and cannot tell a bark from a slammed door.'
    );
    expect(summary('lost-found')).toBe(
      `Add ${MIN_PET_PHOTOS} to ${MAX_PET_PHOTOS} photos of your pet. SafeOS compares what the camera sees with them, by colour and shape, and shows a possible sighting beside your photo for you to check. `
      + 'Another animal, or a cushion in similar colours, can raise one. It works best in daylight.'
    );
    expect(summary('people')).toBe(
      'It alerts when more people are in view than you allow, from 0 to 10. Set it to 0 for an empty place and it alerts when someone comes into view. It counts people and does not know who anyone is.'
    );
    expect(summary('wildlife')).toBe(
      `It names ${COCO_ANIMAL_CLASSES.length} kinds of animal: ${animalList}. It keeps one entry a visit, with its time and its picture while Keep alert pictures is on, and sounds once a visit. It has no name for any other animal.`
    );
    expect(summary('offline')).toBe(
      'Open safeos.sh once online and the browser saves the app\'s files. After that, Motion and sound runs with no internet connection, and so does Lost and Found. People and Animals do too once their model is saved.'
    );
    expect(summary('storage')).toBe(
      "Frames are compared in your browser. Settings, alerts, your pet's photos and the frames a page saves stay in this browser's storage."
    );
    // Each tag names the mechanism alone.
    expect(words(one('#how-it-works'))).not.toMatch(/no model/i);
  });

  // A banned word beside a way's name or a sighting would claim the software
  // knows what it sees. Each card, each player, the jobs under the lead,
  // the ways' first line and every sentence that names a sighting are read.
  it('puts no banned word beside a way\'s name or a sighting', () => {
    const banned = /\b(?:detected|identif\w*|recogni[sz]\w*|match(?:es|ed|ing)?|confidence|intruders?|threats?|finds|track(?:s|ed|ing)?|ultra|smart|AI|security|night|any phone|any device|every|always|deep learning)\b|%/i;
    const blocks = [
      ...all('#how-it-works details'),
      ...all('[data-player]'),
      one('.home-jobs'),
      one('#how-it-works .home-detection__lead'),
      one('h1'),
      one('.home-lead'),
    ];
    const texts = blocks.flatMap((block) => (block ? homeWordingInputs(block) : []));
    const sightings = homeWordingInputs(page.body).flatMap((text) => text.split(/(?<=[.?!])\s+/)).filter((sentence) => /sighting/i.test(sentence));
    for (const text of [...texts, ...sightings]) expect([text, text.match(banned)?.[0]]).toEqual([text, undefined]);
    // Every block it reads is on the page, and the page names a sighting in more than three sentences.
    expect(blocks.every(Boolean)).toBe(true);
    expect(sightings.length).toBeGreaterThan(3);
  });

  it('reads the stillness range from the setting’s own bounds', () => {
    expect(paragraphs('motion')[0]).toBe(
      `It can also alert when nothing has moved for a time you set, from ${STILLNESS_ALERT_MIN_MINUTES} to ${STILLNESS_ALERT_MAX_MINUTES} minutes.`,
    );
    expect([STILLNESS_ALERT_MIN_MINUTES, STILLNESS_ALERT_MAX_MINUTES]).toEqual([1, 60]);
    const panel = source('src', 'components', 'monitor', 'InlineSettingsPanel.tsx');
    expect(panel).toContain('min={STILLNESS_ALERT_MIN_MINUTES}');
    expect(panel).toContain('max={STILLNESS_ALERT_MAX_MINUTES}');
  });

  it('prints the animal kinds from the detector’s own list', () => {
    expect(detector.COCO_ANIMAL_CLASSES).toBe(COCO_ANIMAL_CLASSES);
    expect(COCO_ANIMAL_CLASSES).toEqual(['dog', 'cat', 'bird', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe']);
    expect(words(card('wildlife')?.querySelector('.home-detection__summary'))).toContain(`${COCO_ANIMAL_CLASSES.length} kinds of animal: ${animalList}.`);
    expect(pageWords).not.toMatch(/It finds|finds people/);
  });

  it('prints the model size from the constant kept beside its address', () => {
    expect(MODEL_URL).toBe('https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json');
    expect([MODEL_MANIFEST_BYTES, MODEL_WEIGHTS_BYTES, MODEL_BYTES]).toEqual([527_315, 18_034_528, 18_561_843]);
    expect(MODEL_SIZE_MB).toBe('18.6');
    for (const id of ['people', 'wildlife']) {
      const tags = card(id)?.querySelector('.home-detection__tags');
      expect(words(tags)).toBe(`COCO-SSD on TensorFlow.js · ${MODEL_SIZE_MB} MB, after you agree`);
      expect(tags?.textContent).toContain(`${MODEL_SIZE_MB} MB`);
    }
    // The download and who sees it are said once, beside the model they belong to.
    expect(count('Google sees your IP address')).toBe(1);
    expect(words(card('people'))).toContain('Google sees your IP address');
    expect(words(one('[data-node="people-wildlife"]'))).toContain(`${MODEL_SIZE_MB} MB, saved after you agree`);
    expect(source('src', 'lib', 'detection-model.ts')).toMatch(/import \{[^}]*\bMODEL_URL\b[^}]*\} from '\.\/detection-model-facts';/);
  });

  it('prints the number of pet photos the uploader accepts', () => {
    expect(words(card('lost-found')?.querySelector('.home-detection__summary'))).toContain(
      `Add ${MIN_PET_PHOTOS} to ${MAX_PET_PHOTOS} photos of your pet.`
    );
    const setup = source('src', 'components', 'LostFoundSetup.tsx');
    expect(setup).toContain('images.length < MIN_PET_PHOTOS');
    expect(setup).toContain('.slice(0, MAX_PET_PHOTOS)');
    expect(source('src', 'lib', 'visual-fingerprint.ts')).toContain('allImages.slice(0, MAX_PET_PHOTOS)');
    // The photos already added show from the first one; the minimum only holds back Continue.
    expect(setup).toContain('{images.length > 0 && (');
    // Adding photos later on the Lost and Found page keeps the same cap.
    const later = source('src', 'components', 'SubjectPreview.tsx');
    expect(later).toContain("import { MAX_PET_PHOTOS } from '../lib/pet-photo-limits';");
    expect(later).not.toMatch(/maxImages\s*=\s*\d/);
  });

  it('links the detection code below the cards', () => {
    const link = one('.home-detection__code a');
    expect(words(link)).toBe('Read the detection code on GitHub');
    expect(link?.getAttribute('href')).toBe('https://github.com/framerslab/safeos/tree/master/apps/guardian-ui/src/lib');
    expect(pageWords).not.toMatch(/\bAI\b/);
    for (const gone of ['cosine', 'Sobel', 'Blurred']) expect(pageWords).not.toContain(gone);
  });
});

const WHY_FREE = 'SafeOS can be free because safeos.sh is a static site, built from its open-source code, and GitHub Pages hosts it at no charge, as it does for public repositories. '
  + 'The checks run in the browser of the device that holds the camera, and so does the deep-learning model People and Animals use.';

describe('free and open source', () => {
  it('says all four ways are free on this site, why it can be, who builds it, its licence and that it is experimental', () => {
    expect(words(one('#free h2'))).toBe('Free on safeos.sh, with the code in the open');
    expect(all('#free .home-free__words p').map(words)).toEqual([
      `All four ways to watch are free on safeos.sh, People, Animals and Lost and Found included. ${WHY_FREE} Frame builds SafeOS and pays for its development.`,
      'The code is MIT-licensed, so anyone can read it, change it and run their own copy.',
      'SafeOS is experimental software, provided as is.',
    ]);
  });

  // Each part of the reason is held to the file that makes it true.
  it('rests the reason it is free on the export, the Pages deploy and the model\'s own address', () => {
    const repo = (...parts: string[]) => fs.readFileSync(path.join(APP_ROOT, '..', '..', ...parts), 'utf8');
    // A static site: the build is an export of files.
    expect(source('next.config.js')).toMatch(/output: 'export'/);
    // GitHub Pages hosts it: the one deploy workflow uploads the export and deploys it to Pages.
    const deploy = repo('.github', 'workflows', 'deploy-pages.yml');
    expect(deploy).toContain('path: apps/guardian-ui/out');
    expect(deploy).toContain('uses: actions/upload-pages-artifact@');
    expect(deploy).toContain('uses: actions/deploy-pages@');
    // The model's files come from Google's storage, so no line says GitHub serves the model.
    expect(new URL(MODEL_URL).hostname).toBe('storage.googleapis.com');
    const free = words(one('#free .home-free__words'));
    for (const sentence of free.split(/(?<=[.?!])\s+(?=[A-Z])/)) {
      expect([sentence, /GitHub/.test(sentence) && /model/i.test(sentence)]).toEqual([sentence, false]);
    }
    // Deep learning is said of People and Wildlife alone: Lost and Found and Motion and sound run no model.
    const deep = free.split(/(?<=[.?!])\s+(?=[A-Z])/).filter((sentence) => /deep[- ]learning/i.test(sentence));
    expect(deep).toEqual(['The checks run in the browser of the device that holds the camera, and so does the deep-learning model People and Animals use.']);
    for (const file of [['src', 'lib', 'subject-matcher.ts'], ['src', 'lib', 'visual-fingerprint.ts'], ['src', 'app', 'monitor', 'page.tsx']]) {
      expect([file.join('/'), /@tensorflow|detection-model/.test(source(...file))]).toEqual([file.join('/'), false]);
    }
    for (const file of [['src', 'lib', 'person-detection.ts'], ['src', 'lib', 'animal-detection.ts']]) {
      expect([file.join('/'), /detection-model/.test(source(...file))]).toEqual([file.join('/'), true]);
    }
    // The page still says one absence, in the closing line.
    expect(free).not.toMatch(/\bno server\b|\bnothing\b|\bnever\b/i);
  });

  it('gives a repository key and five links for reading further', () => {
    const github = one('#free .home-free__key');
    expect(github?.getAttribute('href')).toBe('https://github.com/framerslab/safeos');
    expect(words(github)).toBe('View on GitHub MIT License');
    expect(all('#free ul.home-free__links > li > a').map((link) => `${words(link)} ${bare(link.getAttribute('href'))}`)).toEqual([
      'The MIT License https://github.com/framerslab/safeos/blob/master/LICENSE',
      'How to run your own copy https://github.com/framerslab/safeos#run-your-own-copy',
      'The offline check that runs before each deploy https://github.com/framerslab/safeos/blob/master/apps/guardian-ui/scripts/check-offline-start.mjs',
      'How SafeOS works, in detail /blog/how-safeos-guardian-works',
      'All questions and answers /faq',
    ]);
    for (const target of ['LICENSE', path.join('apps', 'guardian-ui', 'scripts', 'check-offline-start.mjs')]) {
      expect(fs.existsSync(path.join(APP_ROOT, '..', '..', target))).toBe(true);
    }
  });

  it('makes no promise it cannot stand behind and asks for no money', () => {
    for (const gone of ['humanitarian', 'always be free', 'never charge', 'Ever.', 'Future optional service']) expect(pageWords).not.toContain(gone);
    expect(pageWords).not.toMatch(/non-?profit|charit|donat|tax-exempt|tax-deductible|sponsor/i);
    expect(words(one('#free .home-free__words'))).not.toMatch(/\bstars?\b|\busers\b|downloads\b|testimonial/i);
  });
});

describe('answers alongside the features they describe', () => {
  it('describes offline use and storage and links the privacy page and browser list', () => {
    expect(words(one('[data-card="offline"]'))).toContain('After that, Motion and sound runs with no internet connection, and so does Lost and Found. People and Animals do too once their model is saved.');
    expect(words(one('[data-card="storage"]'))).toContain("Settings, alerts, saved frames and your pet's photos are kept in this browser's own storage, and the model in its Cache Storage.");
    const link = (element: Element | null) => `${words(element)} ${bare(element?.getAttribute('href'))}`;
    expect(link(one('#one-device .home-steps a'))).toBe('See the browser list in the FAQ /faq');
    expect(link(one('[data-card="storage"] a'))).toBe('Read the privacy page /privacy');
  });

  it('says once that no account is needed, directly above the final line, and carries none of the retired claims', () => {
    expect(count('No account')).toBe(1);
    expect(words(one('.home-closing p'))).toBe('No account and no paid plan.');
    for (const gone of ["Your camera's pictures stay in your browser", 'never leaves', '100% local', 'No telemetry', 'Who can see my camera?', 'What does it cost?']) {
      expect(pageWords).not.toContain(gone);
    }
  });

  it('adds no FAQ structured data', () => {
    const blocks = all('script[type="application/ld+json"]').map((script) => JSON.parse(script.textContent || '{}') as { '@type': string });
    expect(blocks.map((block) => block['@type'])).not.toContain('FAQPage');
  });
});

describe('the page as a whole', () => {
  const renderShell = () => served(renderToStaticMarkup(<SiteShell><HomePage /></SiteShell>));

  it('uses possible-sighting wording throughout the home, including the visitor shell', () => {
    for (const text of homeWordingInputs(renderShell().body)) expect(text).not.toMatch(barredWording);
  });

  it.each(['keeps intruders out', 'lists threats', 'detecting', 'identifying', 'recognising', 'recognises', 'detects', 'identifies', 'matched', 'matching', '50 percent'])(
    'bars phrasing and its inflections in "%s"',
    (text) => expect(text).toMatch(barredWording)
  );

  it('reads two blocks with no space between them as two words', () => {
    const root = served('<p>Keep watch</p><p>Intruders trigger an alert.</p><p>Read <a href="/">the</a><span>ory</span></p>').body;
    const [text] = homeWordingInputs(root);
    expect(text).toMatch(barredWording);
    expect(text).toBe('Keep watch Intruders trigger an alert. Read theory');
  });

  it.each([
    ['nav .site-header__brand', 'aria-label', 'keeps intruders out'],
    ['nav .site-header__brand', 'aria-description', 'lists threats'],
    ['footer a', 'title', 'identifies threats'],
    ['footer img', 'alt', 'recognises threats'],
  ])('checks %s accessible copy from %s', (selector, attribute, text) => {
    const shell = renderShell();
    const element = shell.querySelector(selector);
    expect(element).not.toBeNull();
    element?.setAttribute(attribute, text);
    expect(homeWordingInputs(shell.body)).toContain(text);
  });

  it('points readers to the explanation and the two places to start setup', () => {
    const readme = source('..', '..', 'README.md');
    const paragraph = readme.split('\n').find((line) => line.startsWith('The [SafeOS Guardian home page]'));
    expect(paragraph).toContain('https://safeos.sh/#how-it-works)');
    expect(paragraph).toContain('https://safeos.sh/#uses)');
    expect(paragraph).toContain('https://safeos.sh/#one-device)');
    for (const id of ['how-it-works', 'uses', 'one-device']) expect(page.getElementById(id)).not.toBeNull();
  });

  it('serves two muted inline players with no source and no key that plays sound', () => {
    const videos = all('video');
    expect(videos).toHaveLength(2);
    for (const video of videos) {
      expect(video.hasAttribute('muted')).toBe(true);
      expect(video.hasAttribute('playsinline')).toBe(true);
      expect(video.hasAttribute('loop')).toBe(true);
      expect(video.getAttribute('preload')).toBe('none');
      expect(video.hasAttribute('src')).toBe(false);
      expect(video.children).toHaveLength(0);
    }
    expect(all('audio')).toHaveLength(0);
    expect(pageWords).not.toMatch(/play sound|try it on/i);
  });

  it('opens every link in the same tab but the one inside the not-a-medical-device sentence', () => {
    for (const link of all('a')) {
      if (link.getAttribute('target')) expect(link.getAttribute('href')).toBe('https://safetosleep.nichd.nih.gov/reduce-risk/reduce');
    }
  });

  it('keeps names as they are in a translated page', () => {
    const kept = all('[translate="no"]').map(words);
    for (const name of ['SafeOS Guardian', 'SafeOS', 'Frame', 'GitHub', 'PawBoost', 'Petco Love Lost']) expect(kept).toContain(name);
  });
});
