/**
 * Every page sets its type in the home's roles
 *
 * Opens every page of the site at 320, 390, 768, 1280 and 1440 px wide (two
 * phones and one width at each of the tokens' four steps), in the light and
 * the dark look, on a first visit and on a device that has been set up, and
 * at 390 px with Larger text on. For every visible element that holds words
 * of its own (and every text field), it reads the computed face, weight,
 * size and line height, and fails when they match none of the roles in the
 * Type table of docs/DEVELOPMENT.md:
 *
 *   headline, part, entry, group, numeral and the wordmark in Space Grotesk;
 *   body, word, label, key, start key, readout and a link in Inter;
 *   code in JetBrains Mono, and only inside pre, code, kbd or samp;
 *   two weights, 400 and 700.
 *
 * Each failure names the route, width, look, state, the element (a short
 * CSS path), its first words and the values read, as
 *   /settings/ 390 dark first-visit: h1.set-page__title "Settings" is Space Grotesk 600 28px/36px
 *
 * Five settings outside the table are allowed by name: the home's large
 * lockup (.home-lockup, from 768 px), the home diagram's stage names in
 * Space Grotesk 700 at the body's size (.home-diagram__label), the caption
 * under the home's recordings, whose letters close by 0.03 em at 352 px and
 * under (.home-run__caption), the 15 px option words of the watch chooser
 * under 360 px (.watch-for__option), and the 16.25 px words of the pages
 * built in the look on the narrowest phones (.app-shell--look sets
 * --type-word-size to 1.015625rem at 340 px and under; the walk reads that
 * token on the element itself). A line height may differ from the
 * role's by half a pixel, and body's may be 1.55 times its size, as the
 * home's sentences set it; a select's line is not read, since Chromium draws
 * a select's words at its own line whatever the page sets. Words drawn
 * inside an SVG are measured by the article walk (scripts/article-checks.mjs)
 * and skipped here.
 *
 * Three more reads hold what the roles leave out:
 *
 *   - case and spacing: no style sets capitals and none spaces letters, but
 *     the wordmark (capitals, 0.08 em) and the home's lockup;
 *   - a key reads as a key: a button, a tab or a menu row whose own words
 *     are Inter 400 at the body's size reads as a sentence, and fails;
 *   - at 320 px the page is no wider than its viewport; a page that is names
 *     the elements that run past its edge.
 *
 * Two checks at 320 px read inside a page, where a row can run past its card
 * while the page stays inside its viewport: the Resend guide's rows of a
 * badge and a heading, with Larger text and without, and the sensitivity
 * readout of QuickSettingsPanel with Larger text, which no page draws, so its
 * classes are read from its source and set on a served page.
 *
 * @module e2e/type-system.spec
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { setUpDevice } from './helpers/seeded-device';
import { USES } from '../src/lib/uses';

test.skip(({ browserName }) => browserName !== 'chromium', 'One browser reads the computed type');

// =============================================================================
// The roles
// =============================================================================

type Face = 'Space Grotesk' | 'Inter' | 'JetBrains Mono';
/** Size and line height in CSS px. */
type Pair = readonly [number, number];
/** One pair for each step: under 768, from 768, from 1024, from 1440 px. */
type Steps = readonly [Pair, Pair, Pair, Pair];

interface Role {
  name: string;
  face: Face;
  weights: readonly number[];
  sizes: Steps;
  /** The sizes with Larger text on. */
  larger: Steps;
}

const all = (p: Pair): Steps => [p, p, p, p];

const ROLES: readonly Role[] = [
  { name: 'headline', face: 'Space Grotesk', weights: [700],
    sizes: [[30, 34], [40, 46], [48, 52], [52, 56]], larger: [[30, 34], [40, 46], [48, 52], [52, 56]] },
  { name: 'part', face: 'Space Grotesk', weights: [700],
    sizes: [[26, 32], [30, 36], [32, 40], [36, 44]], larger: [[26, 32], [30, 36], [32, 40], [36, 44]] },
  { name: 'entry', face: 'Space Grotesk', weights: [700],
    sizes: [[20, 26], [20, 26], [20, 26], [22, 28]], larger: [[22, 28], [22, 28], [22, 28], [24, 30]] },
  { name: 'group', face: 'Space Grotesk', weights: [700], sizes: all([16, 24]), larger: all([18, 28]) },
  { name: 'numeral', face: 'Space Grotesk', weights: [700],
    sizes: [[28, 32], [32, 36], [40, 44], [40, 44]], larger: [[28, 32], [32, 36], [40, 44], [40, 44]] },
  { name: 'wordmark', face: 'Space Grotesk', weights: [400, 700],
    sizes: [[16, 18], [16, 18], [16, 18], [18, 20]], larger: [[16, 18], [16, 18], [16, 18], [18, 20]] },
  { name: 'body', face: 'Inter', weights: [400],
    sizes: [[18, 28], [18, 28], [18, 28], [20, 30]], larger: [[20, 30], [20, 30], [20, 30], [22, 34]] },
  { name: 'word', face: 'Inter', weights: [400], sizes: all([16, 24]), larger: all([18, 28]) },
  { name: 'label', face: 'Inter', weights: [700], sizes: all([16, 24]), larger: all([18, 28]) },
  { name: 'key', face: 'Inter', weights: [400, 700], sizes: all([16, 24]), larger: all([18, 28]) },
  { name: 'start key', face: 'Inter', weights: [700], sizes: all([18, 24]), larger: all([20, 28]) },
  { name: 'readout', face: 'Inter', weights: [400], sizes: all([16, 24]), larger: all([18, 28]) },
  { name: 'link in a sentence', face: 'Inter', weights: [700],
    sizes: [[18, 28], [18, 28], [18, 28], [20, 30]], larger: [[20, 30], [20, 30], [20, 30], [22, 34]] },
];

/** A block of code: JetBrains Mono 400 at 15/24 (17/26 with Larger text). */
const CODE_BLOCK: Role = {
  name: 'code', face: 'JetBrains Mono', weights: [400], sizes: all([15, 24]), larger: all([17, 26]),
};

const stepOf = (width: number): number => (width >= 1440 ? 3 : width >= 1024 ? 2 : width >= 768 ? 1 : 0);

// =============================================================================
// The pages
// =============================================================================

// The walk runs from apps/guardian-ui, as CI runs it.
const APP_DIR = path.join(process.cwd(), 'src', 'app');

/** Every page.tsx under src/app as its address; each post of the blog and each use's page by its slug. */
function routes(): string[] {
  const found: string[] = [];
  const walk = (dir: string, parts: string[]) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name === 'posts') continue;
        if (name.startsWith('[')) {
          if (name === '[slug]' && parts.join('/') === 'blog') {
            const posts = readdirSync(path.join(APP_DIR, 'blog', 'posts'))
              .filter((f) => f.endsWith('.tsx') && f !== 'parts.tsx')
              .map((f) => f.replace(/\.tsx$/, ''));
            for (const slug of posts) found.push(`/blog/${slug}/`);
          }
          // Each use's page, from the uses registry that builds them.
          if (name === '[slug]' && parts.join('/') === 'uses') {
            for (const use of USES) found.push(use.path);
          }
          continue;
        }
        walk(full, [...parts, name]);
      } else if (name === 'page.tsx') {
        found.push(parts.length ? `/${parts.join('/')}/` : '/');
      }
    }
  };
  walk(APP_DIR, []);
  // The not-found page, as the static build serves it.
  found.push('/404.html');
  return found;
}

const WIDTHS = [
  { width: 320, height: 640, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 768, height: 1024, phone: false },
  { width: 1280, height: 800, phone: false },
  // The widest step of the tokens: body 20/30, headline 52/56, part 36/44.
  { width: 1440, height: 900, phone: false },
] as const;

const LOOKS = ['light', 'dark'] as const;
type State = 'first-visit' | 'set-up' | 'larger-text';

// =============================================================================
// Reading a page
// =============================================================================

interface Read {
  path: string;
  words: string;
  family: string;
  weight: number;
  size: number;
  line: number | null;
  inPre: boolean;
  inCode: boolean;
  inLockup: boolean;
  inChooserOption: boolean;
  /** The word size token reads the narrowest phones' 16.25 px here. */
  narrowWords: boolean;
  inRunCaption: boolean;
  inHomeDiagramLabel: boolean;
  /** A select's line is the browser's own: Chromium draws it at normal whatever a page sets. */
  isSelect: boolean;
  /** The computed text-transform: none unless a style sets the case. */
  transform: string;
  /** The computed letter spacing in px; 0 when it is normal. */
  spacing: number;
  inWordmark: boolean;
  /** A button, a tab or a menu row: its own words are a key's. */
  isKey: boolean;
}

/** Runs in the page: every visible element with words of its own, and every text field. */
function readType(): Read[] {
  const out: Read[] = [];
  const seen = new Set<Element>();
  const short = (el: Element): string => {
    const names: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.body && names.length < 4) {
      let name = node.tagName.toLowerCase();
      if (node.id) name += `#${node.id}`;
      const classes = Array.from(node.classList).filter((c) => !/[:[\]/]/.test(c)).slice(0, 2);
      if (classes.length) name += `.${classes.join('.')}`;
      names.unshift(name);
      node = node.parentElement;
    }
    return names.join(' > ');
  };
  const hidden = (el: Element): boolean => {
    if (el.closest('svg, script, style, noscript, template, .sr-only')) return true;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return true;
    if (box.right <= 0 || box.bottom <= 0) return true;
    return false;
  };
  const record = (el: Element, words: string) => {
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight);
    out.push({
      path: short(el),
      words: words.replace(/\s+/g, ' ').trim().slice(0, 60),
      family: style.fontFamily,
      weight: Number(style.fontWeight),
      size: parseFloat(style.fontSize),
      line: Number.isFinite(line) ? line : null,
      inPre: Boolean(el.closest('pre, .type-code')),
      inCode: Boolean(el.closest('pre, code, kbd, samp, .type-code')),
      inLockup: Boolean(el.closest('.home-lockup')),
      inChooserOption: Boolean(el.closest('.watch-for__option')),
      narrowWords: style.getPropertyValue('--type-word-size').trim() === '1.015625rem',
      inRunCaption: Boolean(el.closest('.home-run__caption')),
      inHomeDiagramLabel: Boolean(el.closest('.home-diagram__label')),
      isSelect: el.tagName === 'SELECT',
      transform: style.textTransform,
      spacing: parseFloat(style.letterSpacing) || 0,
      inWordmark: Boolean(el.closest('.wordmark, .type-wordmark, .type-wordmark-second')),
      isKey: el.matches('button, [role="tab"], [role="menuitem"]'),
    });
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!text.nodeValue || !text.nodeValue.trim()) continue;
    const el = text.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (hidden(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const drawn = Array.from(range.getClientRects()).some((r) => r.width >= 1 && r.height >= 1);
    if (!drawn) continue;
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.nodeValue ?? '')
      .join(' ');
    record(el, own);
  }

  const fields = document.querySelectorAll(
    'textarea, select, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="tel"], input[type="number"], input[type="password"]'
  );
  for (const field of Array.from(fields)) {
    if (hidden(field)) continue;
    const words =
      (field as HTMLInputElement).value ||
      (field as HTMLInputElement).placeholder ||
      field.getAttribute('aria-label') ||
      field.tagName.toLowerCase();
    record(field, words);
  }
  return out;
}

const faceOf = (family: string): Face | null => {
  const first = family.split(',')[0].replace(/["']/g, '').trim();
  if (/space.?grotesk/i.test(first)) return 'Space Grotesk';
  if (/jetbrains/i.test(first)) return 'JetBrains Mono';
  if (/inter/i.test(first)) return 'Inter';
  return null;
};

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
/** A line height within half a pixel: a line set as a multiple rounds. */
const nearLine = (a: number, b: number) => Math.abs(a - b) <= 0.5;
/** Body's line is 1.55 times its size, which the tokens round to 28 and 30. */
const BODY_LINE = 1.55;

/** The roles a read matches, by name; empty when it is in none. */
function rolesFor(read: Read, width: number, larger: boolean): string[] {
  const face = faceOf(read.family);
  if (!face || (read.line === null && !read.isSelect)) return [];
  const step = stepOf(width);
  const sizeOf = (role: Role): Pair => (larger ? role.larger : role.sizes)[step];

  // The pages built in the look set their 16 px words at 16.25 px at 340 px and under.
  const sixteen = (size: number) => near(size, 16) || (width <= 340 && read.narrowWords && near(size, 16.25));
  const sizeMatches = (want: number, got: number) => (want === 16 ? sixteen(got) : near(got, want));

  const lineMatches = (role: Role, size: number, line: number) =>
    read.isSelect ||
    nearLine(read.line!, line) || (/body|sentence/.test(role.name) && nearLine(read.line!, size * BODY_LINE));
  const matches = (role: Role, asFace: Face) => {
    const [size, line] = sizeOf(role);
    return role.face === asFace && role.weights.includes(read.weight) && sizeMatches(size, read.size) && lineMatches(role, size, line);
  };

  if (face === 'JetBrains Mono') {
    if (!read.inCode) return [];
    if (read.inPre) return matches(CODE_BLOCK, 'JetBrains Mono') ? ['code'] : [];
    // Code in a sentence takes the size and line of the words around it.
    const inline = ROLES.filter((r) => r.face === 'Inter').some((r) => {
      const [size, line] = sizeOf(r);
      return read.weight === 400 && sizeMatches(size, read.size) && lineMatches(r, size, line);
    });
    return inline ? ['code in a sentence'] : [];
  }
  const named = ROLES.filter((r) => matches(r, face)).map((r) => r.name);
  if (named.length) return named;
  // The home's diagram names its stages in Space Grotesk 700 at the body's size.
  if (read.inHomeDiagramLabel && face === 'Space Grotesk' && read.weight === 700) {
    const body = ROLES.find((r) => r.name === 'body')!;
    const [size, line] = sizeOf(body);
    if (near(read.size, size) && lineMatches(body, size, line)) return ["the home's diagram stage"];
  }
  // The watch chooser's option words under 360 px.
  if (width < 360 && read.inChooserOption && face === 'Inter' && near(read.size, 15) && [400, 700].includes(read.weight)) {
    return ['chooser option under 360 px'];
  }
  return [];
}

/**
 * What a style does to the words' case or spacing outside the roles, or null.
 * The wordmark is set in capitals with its letters 0.08 em apart.
 */
function caseOrSpacing(read: Read, width: number): string | null {
  if (read.transform !== 'none' && !read.inWordmark) {
    return `is drawn in ${read.transform} by its style, where the words keep the case they are written in`;
  }
  if (Math.abs(read.spacing) < 0.01) return null;
  if (read.inWordmark && near(read.spacing, 0.08 * read.size)) return null;
  // The home's recording caption closes its letters to hold its lines at 352 px and under.
  if (read.inRunCaption && width <= 352 && near(read.spacing, -0.03 * read.size)) return null;
  return `has its letters ${Number(read.spacing.toFixed(2))}px apart, where no role spaces letters`;
}

/** A key's own words in Inter 400 at the body's size read as a sentence. */
function keyAsSentence(read: Read, width: number, larger: boolean): boolean {
  if (!read.isKey || faceOf(read.family) !== 'Inter' || read.weight !== 400) return false;
  const body = ROLES.find((r) => r.name === 'body')!;
  const [size] = (larger ? body.larger : body.sizes)[stepOf(width)];
  return near(read.size, size);
}

/**
 * Runs in the page: how much wider than its viewport the page is, and the
 * innermost elements that run past its right edge outside a row that
 * scrolls inside itself (at most four, with their right edges). A bar that
 * spans the whole page from its left edge is stretched by the page's width,
 * not its cause, and is not named.
 */
function wider(): { by: number; past: string[] } {
  const root = document.documentElement;
  const edge = root.clientWidth;
  const by = root.scrollWidth - edge;
  if (by <= 1) return { by, past: [] };
  const name = (el: Element) => {
    let n = el.tagName.toLowerCase();
    const classes = Array.from(el.classList).filter((c) => !/[:[\]/]/.test(c)).slice(0, 2);
    if (classes.length) n += `.${classes.join('.')}`;
    const parent = el.parentElement;
    if (parent && parent !== document.body) {
      const up = Array.from(parent.classList).filter((c) => !/[:[\]/]/.test(c)).slice(0, 2);
      n = `${parent.tagName.toLowerCase()}${up.length ? `.${up.join('.')}` : ''} > ${n}`;
    }
    return n;
  };
  const clipped = (el: Element) => {
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowX !== 'visible') return true;
    }
    return false;
  };
  const over = new Set<Element>();
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (el.closest('svg')) continue;
    const box = el.getBoundingClientRect();
    const spans = box.left <= 1 && box.right >= root.scrollWidth - 1;
    if (box.width > 0 && box.right > edge + 1 && !spans && !clipped(el)) over.add(el);
  }
  const innermost = Array.from(over).filter((el) => !Array.from(el.children).some((c) => over.has(c)));
  const past = innermost
    .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)
    .slice(0, 4)
    .map((el) => {
      const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      return `${name(el)}${words ? ` "${words}"` : ''} ends at ${Math.round(el.getBoundingClientRect().right)} px`;
    });
  return { by, past };
}

const describe = (r: Read) =>
  `${faceOf(r.family) ?? r.family.split(',')[0]} ${r.weight} ${r.size}px/${r.line === null ? 'normal' : `${r.line}px`}`;

// =============================================================================
// The walk
// =============================================================================

/** Two of the page's frames, then a tenth of a second. */
async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await page.waitForTimeout(100);
}

/**
 * Waits for the fonts and for the page's words to settle (a client page fills
 * in after it starts; an old address forwards to its new page), then reads
 * until two reads a few frames apart agree, so a page caught in the middle of
 * a change (an old address that forwards from a page built in the look to one
 * that is not, read in the frame its shell changes) is read again at rest.
 */
async function settledReads(page: Page): Promise<Read[]> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      let last = -1;
      for (let i = 0; i < 20; i += 1) {
        const now = await page.evaluate(() => document.body.innerText.length);
        if (now === last) break;
        last = now;
        await page.waitForTimeout(250);
      }
      let reads = await page.evaluate(readType);
      for (let i = 0; i < 10; i += 1) {
        await nextFrames(page);
        const again = await page.evaluate(readType);
        if (JSON.stringify(again) === JSON.stringify(reads)) return again;
        reads = again;
      }
      return reads;
    } catch (error) {
      // A forward replaced the page while it was read: read the new one.
      if (attempt >= 3 || !/context was destroyed|navigat/i.test(String(error))) throw error;
      await page.waitForTimeout(500);
    }
  }
}

async function walkRoute(browser: Browser, route: string): Promise<string[]> {
  const findings: string[] = [];
  const runs: { state: State; look: (typeof LOOKS)[number]; sizes: readonly (typeof WIDTHS)[number][] }[] = [];
  for (const look of LOOKS) {
    runs.push({ state: 'first-visit', look, sizes: WIDTHS });
    runs.push({ state: 'set-up', look, sizes: WIDTHS });
  }
  runs.push({ state: 'larger-text', look: 'dark', sizes: WIDTHS.filter((w) => w.width === 390) });

  for (const run of runs) {
    for (const phone of [true, false]) {
      const sizes = run.sizes.filter((s) => s.phone === phone);
      if (!sizes.length) continue;
      const context = await browser.newContext({
        viewport: { width: sizes[0].width, height: sizes[0].height },
        isMobile: phone,
        hasTouch: phone,
        colorScheme: run.look,
        reducedMotion: 'reduce',
      });
      if (run.state === 'set-up') await setUpDevice(context, { use: 'pet' });
      await context.addInitScript((larger: boolean) => {
        localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
        localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
        if (larger) {
          localStorage.setItem('guardian-theme', JSON.stringify({
            state: { themeMode: 'system', accessibility: { largeText: true } }, version: 0,
          }));
        }
      }, run.state === 'larger-text');
      const page = await context.newPage();
      try {
        for (const size of sizes) {
          await page.setViewportSize({ width: size.width, height: size.height });
          const answer = await page.goto(route, { waitUntil: 'load', timeout: 60_000 });
          if (answer && answer.status() >= 400 && route !== '/404.html') {
            findings.push(`${route} ${size.width} ${run.look} ${run.state}: the page answered ${answer.status()}`);
            continue;
          }
          const reads = await settledReads(page);
          const larger = run.state === 'larger-text';
          const at = `${route} ${size.width} ${run.look} ${run.state}`;
          for (const read of reads) {
            if (read.inLockup && size.width >= 768) continue;
            const who = `${read.path} "${read.words}"`;
            if (!rolesFor(read, size.width, larger).length) {
              findings.push(`${at}: ${who} is ${describe(read)}, not a role`);
              continue;
            }
            const styled = caseOrSpacing(read, size.width);
            if (styled) findings.push(`${at}: ${who} ${styled}`);
            if (keyAsSentence(read, size.width, larger)) {
              findings.push(`${at}: ${who} is a key at ${describe(read)}, the body's size, where a key is key or start key`);
            }
          }
          if (size.width === 320) {
            const sideways = await page.evaluate(wider);
            if (sideways.by > 1) {
              const past = sideways.past.length ? `: ${sideways.past.join('; ')}` : '';
              findings.push(`${at}: the page is ${Math.round(sideways.by)} px wider than its viewport${past}`);
            }
          }
        }
      } finally {
        await context.close();
      }
    }
  }
  return findings;
}

/** One line for each element and style, with the widths, looks and states it was read at. */
function summarise(findings: string[]): string[] {
  const grouped = new Map<string, string[]>();
  for (const line of findings) {
    const match = line.match(/^(\S+) (\d+) (\S+) (\S+): (.*)$/);
    if (!match) {
      grouped.set(line, []);
      continue;
    }
    const [, , width, look, state, what] = match;
    const at = grouped.get(what) ?? [];
    at.push(`${width} ${look} ${state}`);
    grouped.set(what, at);
  }
  return Array.from(grouped, ([what, at]) => (at.length ? `${what} (at ${at.join(', ')})` : what));
}

for (const route of routes()) {
  test(`every word on ${route} is set in a role`, async ({ browser }, testInfo) => {
    test.setTimeout(420_000);
    const findings = await walkRoute(browser, route);
    const lines = summarise(findings);
    await testInfo.attach('type findings', { body: findings.join('\n') || 'none', contentType: 'text/plain' });
    console.log(`type walk ${route}: ${findings.length} findings, ${lines.length} distinct`);
    const shown = lines.slice(0, 80);
    const more = lines.length > shown.length ? `\n...and ${lines.length - shown.length} more (attached)` : '';
    expect(findings.length, `${route}: words outside the roles\n${shown.join('\n')}${more}`).toBe(0);
  });
}

// =============================================================================
// Larger text at 320 px: rows and boxes inside a page
// =============================================================================

/** A 320 px phone in the dark look, with Larger text on or off. */
async function narrowPhone(browser: Browser, larger: boolean): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await context.addInitScript((on: boolean) => {
    localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
    localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
    if (on) {
      localStorage.setItem('guardian-theme', JSON.stringify({
        state: { themeMode: 'system', accessibility: { largeText: true } }, version: 0,
      }));
    }
  }, larger);
  return context.newPage();
}

async function openAtRest(page: Page, route: string, larger: boolean): Promise<void> {
  await page.goto(route, { waitUntil: 'load', timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains('large-text')), { timeout: 10_000 })
    .toBe(larger);
  await nextFrames(page);
}

test('the Resend guide keeps each badge and its heading inside their row at 320 px, with Larger text and without', async ({ browser }) => {
  for (const larger of [false, true]) {
    const page = await narrowPhone(browser, larger);
    try {
      await openAtRest(page, '/help/integrations/resend/', larger);
      // A row that holds a badge and a heading: its words past its right edge run out of its card.
      const rows = await page.evaluate(() => Array.from(document.querySelectorAll('h3'))
        .map((heading) => heading.parentElement!)
        .filter((row) => getComputedStyle(row).display === 'flex')
        .map((row) => ({
          words: (row.textContent ?? '').replace(/\s+/g, ' ').trim(),
          over: Math.round(row.scrollWidth - row.clientWidth),
        })));
      expect(rows.length, 'the guide holds its two rows of a badge and a heading').toBeGreaterThanOrEqual(2);
      expect(rows.filter((row) => row.over > 1), `${larger ? 'Larger text' : 'default text'}: rows whose words run past their edge`).toEqual([]);
    } finally {
      await page.context().close();
    }
  }
});

test('QuickSettingsPanel’s sensitivity readout holds "100%" inside its box with Larger text', async ({ browser }) => {
  // No page draws the panel (nothing imports it), so its readout's own classes are read from its
  // source and set on a slider's row on a served page, with the site's stylesheets and Larger text.
  const source = readFileSync(path.join(process.cwd(), 'src', 'components', 'QuickSettingsPanel.tsx'), 'utf8');
  const classes = /<span className="([^"]*\btype-readout\b[^"]*)">\{value\}%<\/span>/.exec(source)?.[1];
  expect(classes, 'the sensitivity readout in QuickSettingsPanel.tsx').toBeTruthy();
  const page = await narrowPhone(browser, true);
  try {
    await openAtRest(page, '/settings/', true);
    const box = await page.evaluate((readoutClasses: string) => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-2';
      row.style.width = '288px';
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'flex-1';
      const readout = document.createElement('span');
      readout.className = readoutClasses;
      readout.textContent = '100%';
      row.append(slider, readout);
      document.body.prepend(row);
      return { size: getComputedStyle(readout).fontSize, need: readout.scrollWidth, room: readout.clientWidth };
    }, classes!);
    expect(box.size, 'Larger text sets the readout at 18 px').toBe('18px');
    expect(box.need, `"100%" needs ${box.need} px in a box ${box.room} px wide`).toBeLessThanOrEqual(box.room);
  } finally {
    await page.context().close();
  }
});
