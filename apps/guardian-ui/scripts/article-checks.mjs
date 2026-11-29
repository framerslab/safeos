// Walks How it works, the six posts and the FAQ in a real browser.
//
//   node scripts/article-checks.mjs <base-url> <out-dir>
//
// Each page is opened at 390 and 1280 pixels wide, in the light and the dark
// look (the browser's prefers-color-scheme). On each it checks that:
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
//   the page's type in it.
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
];

const SIZES = [
  { width: 390, height: 844, isMobile: true },
  { width: 1280, height: 800, isMobile: false },
];
const LOOKS = ['light', 'dark'];
const ROWS = ['nav[aria-label="Site"] > :first-child', 'nav[aria-label="Breadcrumb"]', 'nav[aria-label="More from SafeOS"]'];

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
  if (!document.querySelector('nav[aria-label="Breadcrumb"]')) out.push('no trail named "Breadcrumb"');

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

  const scripts = [...document.querySelectorAll('script[type="application/ld+json"]')];
  if (scripts.length !== 1) out.push(`${scripts.length} JSON-LD scripts, not one`);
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

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const report = [];
let failures = 0;
try {
  for (const { path: pagePath, type } of ARTICLE_PAGES) {
    for (const size of SIZES) {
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
          problems = response && response.ok() ? await page.evaluate(readPage, { rows: ROWS, type, look }) : [`answered ${response?.status()}`];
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
