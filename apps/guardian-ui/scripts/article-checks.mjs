// Walks How it works, the six posts, the FAQ, the blog's index, /uses/, the
// five use pages, /guides/, every guide's page and /contact/ in a real browser.
//
//   node scripts/article-checks.mjs <base-url> <out-dir>
//
// Each page is opened at 390 and 1280 pixels wide, and the use pages, the
// guides and the contact page at 320 as well, in the light and the dark look (the browser's
// prefers-color-scheme). On each it checks that:
// - every navigation row keeps its links and keys on one row: the header's
//   row (the navigation named "Site"), the page's trail (named
//   "Breadcrumb") and, under an article, the row named "More from SafeOS".
//   A row whose links run past the screen passes only if the row itself
//   scrolls; a link whose words wrap onto a second line fails;
// - the page does not scroll sideways: nothing reaches past the screen's
//   right edge except inside an element that scrolls on its own, such as a
//   code block;
// - every heading of the page's own words (H1 to H3) is drawn in the look's
//   own ink: dark on the light look, light on the dark look, so no heading
//   is left in the other look's colour;
// - the served page prints its canonical address and one JSON-LD graph with
//   the page's type in it (the blog's index, which is no article, is held to
//   the rows, the sideways scroll, the headings and the words alone);
// - the page's own words are readable: body text (a heading, or the words of
//   a paragraph or a list item) at 18 px and 12:1 or more against the colour
//   behind it; every other word (links, code, captions, tables, the meta row,
//   the trail, the diagrams' words, a search field's placeholder) at 15 px
//   and 7:1 or more; a glyph with no letter or digit, such as the trail's
//   separator, at 4.5:1. The colour behind a word is its first solid
//   background with every half-clear colour and every gradient stop above
//   it; against a gradient the word is held to its worst stop. A diagram's
//   words are measured at the size the drawing shows them.
// It writes what it found to <out-dir>/article-checks.json and exits 1 when
// any check fails. The pictures workflow (.github/workflows/pictures.yml)
// runs it on the pull request's own build.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const [baseUrl, outDir] = process.argv.slice(2);
if (!baseUrl || !outDir) {
  console.error('usage: article-checks.mjs <base-url> <out-dir>');
  process.exit(2);
}

const ARTICLE_PAGES = [
  { path: '/how-it-works/', type: 'TechArticle' },
  { path: '/blog/object-detection-in-the-browser/', type: 'BlogPosting' },
  { path: '/blog/webcam-motion-detection-javascript/', type: 'BlogPosting' },
  { path: '/blog/image-similarity-by-colour-and-edges/', type: 'BlogPosting' },
  { path: '/blog/how-a-pwa-works-offline/', type: 'BlogPosting' },
  { path: '/blog/self-hosted-camera-ai-ollama/', type: 'BlogPosting' },
  { path: '/blog/playwright-fake-camera-ci/', type: 'BlogPosting' },
  { path: '/faq/', type: 'FAQPage' },
  { path: '/blog/', type: null },
  // /uses/ and each use's page carry a trail and a BreadcrumbList.
  { path: '/uses/', type: 'BreadcrumbList' },
  { path: '/uses/baby-nap/', type: 'BreadcrumbList' },
  { path: '/uses/pet-out/', type: 'BreadcrumbList' },
  { path: '/uses/elderly-parent/', type: 'BreadcrumbList' },
  { path: '/uses/lost-pet/', type: 'BreadcrumbList' },
  { path: '/uses/feeding-station/', type: 'BreadcrumbList' },
  { path: '/uses/wildlife/', type: 'BreadcrumbList' },
  // /guides/, each guide's page and /contact/ reuse the use pages' sheet and
  // trail. tests/guides-registry.test.tsx keeps this list in step with the
  // guides registry (src/lib/guides.ts).
  { path: '/guides/', type: 'ItemList' },
  { path: '/guides/first-watch/', type: 'HowTo' },
  { path: '/guides/low-cost-phone/', type: 'Article' },
  { path: '/guides/several-phones/', type: 'HowTo' },
  { path: '/guides/lost-and-found-no-model/', type: 'Article' },
  { path: '/guides/nap-mode/', type: 'HowTo' },
  { path: '/guides/pet-alerts/', type: 'HowTo' },
  { path: '/guides/people-in-view/', type: 'HowTo' },
  { path: '/guides/lost-and-found-photos/', type: 'HowTo' },
  { path: '/guides/wildlife-alerts/', type: 'HowTo' },
  { path: '/guides/fewer-false-alerts/', type: 'HowTo' },
  { path: '/guides/your-data/', type: 'Article' },
  { path: '/contact/', type: 'ContactPage' },
];

const SIZES = [
  { width: 390, height: 844, isMobile: true },
  { width: 1280, height: 800, isMobile: false },
];
// The use pages, the guides and the contact page are also read on the
// narrowest phone the site is built for.
const NARROWEST = { width: 320, height: 568, isMobile: true };
const sizesOf = (pagePath) => (/^\/(uses|guides|contact)\//.test(pagePath) ? [NARROWEST, ...SIZES] : SIZES);
const LOOKS = ['light', 'dark'];
// A use page's start key and How it works stand on one row too, at its top and in its closing band.
const ROWS = ['nav[aria-label="Site"] > :first-child', 'nav[aria-label="Breadcrumb"]', 'nav[aria-label="More from SafeOS"]', 'main .key-pair'];

// Runs in the page: the problems of one look at one width.
function readPage({ rows, type, look }) {
  const out = [];
  const screen = document.documentElement.clientWidth;
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const scrollsAcross = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) return node;
    }
    return null;
  };
  const named = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);

  let found = 0;
  for (const selector of rows) {
    for (const row of document.querySelectorAll(selector)) {
      if (!visible(row)) continue;
      found += 1;
      const items = [...row.querySelectorAll('a, button, [aria-current="page"]')].filter(visible);
      if (items.length === 0) continue;
      const boxes = items.map((el) => el.getBoundingClientRect());
      const top = Math.max(...boxes.map((box) => box.top));
      const bottom = Math.min(...boxes.map((box) => box.bottom));
      if (top >= bottom - 1) {
        out.push(`${selector}: its links are on more than one row (${items.map(named).join(', ')})`);
      }
      for (const el of items) {
        const lines = new Set([...el.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (lines.size > 1) out.push(`${selector}: "${named(el)}" wraps onto ${lines.size} lines`);
        const box = el.getBoundingClientRect();
        if ((box.left < -0.5 || box.right > screen + 0.5) && !scrollsAcross(el)) {
          out.push(`${selector}: "${named(el)}" runs off the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${screen})`);
        }
      }
    }
  }
  if (found === 0) out.push('no navigation row on the page');
  if (type && !document.querySelector('nav[aria-label="Breadcrumb"]')) out.push('no trail named "Breadcrumb"');

  const page = document.scrollingElement;
  if (page.scrollWidth > page.clientWidth + 1) {
    const wide = [...document.body.querySelectorAll('*')]
      .filter((el) => visible(el) && el.getBoundingClientRect().right > screen + 0.5 && !scrollsAcross(el.parentElement ?? el))
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : ''} to ${Math.round(el.getBoundingClientRect().right)}`);
    out.push(`the page scrolls sideways: ${page.scrollWidth} px wide on a ${page.clientWidth} px screen (${wide.join('; ')})`);
  }

  // The headings of the page's own words, read in the colour their words are drawn in.
  const luminance = (colour) => {
    const [r, g, b] = (colour.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((part) => {
      const value = Number(part) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const heading of document.querySelectorAll('main h1, main h2, main h3, article h1, article h2, article h3, header h1')) {
    if (!visible(heading) || heading.closest('nav[aria-label="Site"], footer')) continue;
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    let inked = null;
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.trim()) {
        inked = walker.currentNode.parentElement;
        break;
      }
    }
    if (!inked) continue;
    const light = luminance(getComputedStyle(inked).color);
    if (look === 'light' ? light > 0.3 : light < 0.3) {
      out.push(`the heading "${named(heading)}" is drawn in ${getComputedStyle(inked).color} on the ${look} look`);
    }
  }

  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (!canonical) out.push('no canonical address');
  else if (new URL(canonical, location.href).pathname !== location.pathname) out.push(`canonical ${canonical} is not this page`);

  const scripts = type ? [...document.querySelectorAll('script[type="application/ld+json"]')] : [];
  if (type && scripts.length !== 1) out.push(`${scripts.length} JSON-LD scripts, not one`);
  for (const script of scripts) {
    try {
      const graph = JSON.parse(script.textContent)['@graph'] ?? [];
      const types = graph.flatMap((node) => [].concat(node['@type']));
      if (!types.includes(type)) out.push(`JSON-LD has no ${type} (${types.join(', ')})`);
      if (!types.includes('BreadcrumbList')) out.push('JSON-LD has no BreadcrumbList');
    } catch (error) {
      out.push(`JSON-LD does not parse: ${error.message}`);
    }
  }
  return out;
}

// Runs in the page: the words of the page's own content that read under the
// readability rule. The content is the article (or the page's main part) and
// the page's own header row, which holds its trail (the site's header is a
// navigation, not a header element).
function readWords() {
  const out = [];
  const roots = [
    document.querySelector('article') ?? document.querySelector('main'),
    document.querySelector('header'),
  ].filter(Boolean);
  if (roots.length === 0) return ['no article or main part to measure'];

  const parse = (value) => {
    const n = (String(value).match(/[\d.]+/g) || []).map(Number);
    return { r: n[0] ?? 0, g: n[1] ?? 0, b: n[2] ?? 0, a: n.length > 3 ? n[3] : 1 };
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
  const ratio = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  // Every colour that can stand behind the element: its first solid ground,
  // with each half-clear colour and each gradient's stops laid over it.
  const grounds = (element) => {
    const layers = [];
    let base = null;
    for (let node = element; node && !base; node = node.parentElement) {
      const style = getComputedStyle(node);
      const stops = style.backgroundImage.includes('gradient')
        ? (style.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(parse)
        : [];
      if (stops.length) {
        if (stops.every((stop) => stop.a >= 1)) {
          layers.push(stops);
          base = stops;
          break;
        }
        layers.push(stops);
      }
      const colour = parse(style.backgroundColor);
      if (colour.a >= 1) base = [colour];
      else if (colour.a > 0) layers.push([colour]);
    }
    let found = base ?? [{ r: 255, g: 255, b: 255, a: 1 }];
    const above = base && layers[layers.length - 1] === base ? layers.slice(0, -1) : layers;
    for (const layer of above.reverse()) found = found.flatMap((under) => layer.map((top) => over(top, under)));
    return found;
  };
  const shown = (element) => {
    const box = element.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      if (style.clipPath === 'inset(50%)' || /^rect\(0(px)?,? 0/.test(style.clip)) return false;
    }
    return true;
  };
  const opacity = (element) => {
    let value = 1;
    for (let node = element; node; node = node.parentElement) value *= Number(getComputedStyle(node).opacity);
    return value;
  };
  const words = (text) => text.trim().replace(/\s+/g, ' ').slice(0, 50);

  const seen = new Set();
  const measure = (element, text, colour, size) => {
    const glyph = !/[\p{L}\p{N}]/u.test(text);
    const drawn = element.closest('svg');
    // A paragraph's or a list item's words are body text, a shut answer's
    // too; a heading's words are, except a mark the heading hides from
    // screen readers. A step's numeral, a mark in the look's green that the
    // list numbers for screen readers, is held as the other words are.
    const body = !glyph && !drawn && !element.closest('a, code, pre, figcaption, table, nav, .home-step__numeral')
      && (!!element.closest('p, li') || (!!element.closest('h1, h2, h3') && !element.closest('[aria-hidden="true"]')));
    const least = glyph ? 4.5 : body ? 12 : 7;
    const smallest = glyph ? 0 : body ? 17.5 : 14.5;
    const contrast = Math.min(...grounds(element).map((ground) => ratio(over(colour, ground), ground)));
    const kind = glyph ? 'the glyph' : body ? 'body text' : 'the words';
    if (size < smallest) out.push(`${kind} "${words(text)}" (${element.tagName.toLowerCase()}) is ${size.toFixed(1)} px, under ${body ? 18 : 15}`);
    if (contrast < least) out.push(`${kind} "${words(text)}" (${element.tagName.toLowerCase()}) stands at ${contrast.toFixed(2)}:1, under ${least}:1`);
  };

  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent;
      const element = walker.currentNode.parentElement;
      if (!text.trim() || !element || seen.has(element)) continue;
      if (element.closest('script, style, title, desc, noscript')) continue;
      if (!shown(element)) continue;
      seen.add(element);
      const style = getComputedStyle(element);
      const svg = element instanceof SVGElement ? element.ownerSVGElement ?? null : null;
      if (svg) {
        const fill = parse(style.fill);
        fill.a *= Number(style.fillOpacity) * opacity(element);
        const scale = svg.getScreenCTM()?.a ?? 1;
        measure(element, text, fill, parseFloat(style.fontSize) * scale);
      } else {
        const colour = parse(style.color);
        colour.a *= opacity(element);
        measure(element, text, colour, parseFloat(style.fontSize));
      }
    }
    for (const field of root.querySelectorAll('input[placeholder]')) {
      if (!shown(field)) continue;
      const style = getComputedStyle(field, '::placeholder');
      measure(field, field.getAttribute('placeholder'), parse(style.color), parseFloat(style.fontSize));
    }
  }
  // A page whose words all fail would list hundreds: the first 30 say enough.
  return out.length > 30 ? [...out.slice(0, 30), `and ${out.length - 30} more words under the readability rule`] : out;
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const report = [];
let failures = 0;
try {
  for (const { path: pagePath, type } of ARTICLE_PAGES) {
    for (const size of sizesOf(pagePath)) {
      for (const look of LOOKS) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          isMobile: size.isMobile,
          hasTouch: size.isMobile,
          colorScheme: look,
        });
        const page = await context.newPage();
        const where = `${pagePath} at ${size.width} px, ${look}`;
        let problems;
        try {
          const response = await page.goto(new URL(pagePath, baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
          if (response && response.ok()) {
            await page.evaluate(() => document.fonts.ready);
            problems = [...(await page.evaluate(readPage, { rows: ROWS, type, look })), ...(await page.evaluate(readWords))];
          } else {
            problems = [`answered ${response?.status()}`];
          }
        } catch (error) {
          problems = [error.message];
        } finally {
          await context.close();
        }
        report.push({ page: pagePath, width: size.width, look, problems });
        if (problems.length > 0) {
          failures += problems.length;
          for (const problem of problems) console.error(`${where}: ${problem}`);
        } else {
          console.log(`checked ${where}`);
        }
      }
    }
  }
} finally {
  await browser.close();
  await writeFile(path.join(outDir, 'article-checks.json'), JSON.stringify(report, null, 2) + '\n');
}
process.exit(failures > 0 ? 1 : 0);
