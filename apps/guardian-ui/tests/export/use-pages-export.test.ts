/**
 * The use pages as the static export serves them
 *
 * Reads the HTML the build writes to out/, the files a search engine and a
 * shared link get, for /uses/ and every use page the registry names:
 *
 * - one title that names the phrase people search before the brand, short
 *   enough to show whole; one description short enough to show whole; one
 *   h1; a canonical address on https://safeos.sh; a breadcrumb trail a parser
 *   reads; the page in the sitemap with its day; and links to it from the
 *   footer, the home page's card and /uses/; and a shared-link card of its
 *   own under /uses/, never the home page's card, which carries words;
 * - the first paragraph after the h1 is the page's lead, it names the phrase
 *   people search, and it does not open on "It" or "Point it", so a snippet
 *   or a summary can quote it alone;
 * - each use page is linked from the text of a post or an FAQ answer and from
 *   How it works (inside main, or the article on a page framed as one), in
 *   words other than the use's bare name, and each use page's Read more
 *   names a neighbouring use.
 *
 * The export exists only after a build, so these tests run in the CI job
 * that builds the site (SAFEOS_EXPORT=out npx jest tests/export) and are left
 * out of the plain Jest run. A missing export fails here, never passes.
 *
 * Title widths are estimated with Arial's advance widths at 20 px, the font
 * of a desktop result's title link. Google sets no length and cuts a title
 * link to the device's width
 * (https://developers.google.com/search/docs/appearance/title-link); about
 * 600 px is the width this check holds a title to, and 160 characters the
 * length it holds a description to. Both are a lint, not Google's rule.
 */

import fs from 'fs';
import path from 'path';
import { plainWords, USE_WORDS, USES_PAGE } from '@/lib/use-words';
import { USES, USES_PATH } from '@/lib/uses';

// jsdom ships no type declarations; the two members used here are declared.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JSDOM } = require('jsdom') as { JSDOM: new (html: string) => { window: { document: Document } } };

const APP_ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(APP_ROOT, process.env.SAFEOS_EXPORT || 'out');
const SITE = 'https://safeos.sh';
const SUFFIX = ' | SafeOS Guardian';
const TITLE_PX = 600;
const DESCRIPTION_CHARACTERS = 160;

/** The phrase people search for each page, as it stands in its title and its lead. */
const PHRASE: Record<string, RegExp> = {
  [USES_PATH]: /old phone, tablet or laptop/i,
  'baby-nap': /baby monitor/i,
  'pet-out': /pet camera/i,
  'elderly-parent': /camera for an elderly parent/i,
  'lost-pet': /lost cat or dog/i,
  'feeding-station': /feeding station/i,
  wildlife: /wildlife camera/i,
};

/** Arial's advance widths, in thousandths of the font size. */
const ARIAL: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '&': 667, "'": 191, '(': 333, ')': 333, ',': 278, '-': 333, '.': 278, '/': 278,
  ':': 278, ';': 278, '?': 556, '|': 260, '’': 222, '‘': 222,
  ...Object.fromEntries('0123456789'.split('').map((c) => [c, 556])),
  ...Object.fromEntries(Object.entries({
    a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833,
    n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
    A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833,
    N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  })),
};

/** A title's width in pixels at Arial 20 px; an unknown character counts as an "m". */
const widthAt20 = (text: string) => Math.round(Array.from(text).reduce((sum, c) => sum + (ARIAL[c] ?? 833), 0) * 20 / 1000);

const read = (address: string): Document => {
  const file = path.join(OUT, address.replace(/^\//, ''), address.endsWith('/') ? 'index.html' : '');
  expect({ address, exported: fs.existsSync(file) }).toEqual({ address, exported: true });
  return new JSDOM(fs.readFileSync(file, 'utf8')).window.document;
};

const words = (element: Element | null | undefined) =>
  (element?.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const said = (text: string) => text.replace(/’/g, "'");

/** The pathname a link opens, or null for a link off the site. */
const pathOf = (link: Element) => {
  const href = link.getAttribute('href') || '';
  const url = new URL(href, `${SITE}/`);
  return url.origin === SITE ? url.pathname.replace(/([^/])$/, '$1/') : null;
};

/** The links in a part of a page that open a path. */
const linksTo = (scope: ParentNode | null, address: string) =>
  Array.from(scope?.querySelectorAll('a[href]') ?? []).filter((link) => pathOf(link) === address);

const PAGES = [
  { address: USES_PATH, key: USES_PATH as string, title: USES_PAGE.title, description: USES_PAGE.description },
  ...USES.map((use) => ({ address: use.path, key: use.slug as string, title: USE_WORDS[use.slug].title, description: USE_WORDS[use.slug].description })),
];

it('reads a static export', () => {
  expect({ export: OUT, home: fs.existsSync(path.join(OUT, 'index.html')) }).toEqual({ export: OUT, home: true });
});

describe.each(PAGES)('$address as search engines read it', ({ address, key, title, description }) => {
  const page = () => read(address);

  it('has one title, with the searched phrase before the brand, short enough to show whole', () => {
    const titles = Array.from(page().querySelectorAll('head > title')).map(words);
    expect({ address, titles }).toEqual({ address, titles: [`${title}${SUFFIX}`] });
    const phrase = title.match(PHRASE[key]);
    expect({ address, title, phrase: phrase?.[0] ?? null }).toEqual({ address, title, phrase: expect.any(String) });
    expect({ address, title, width: widthAt20(`${title}${SUFFIX}`) <= TITLE_PX ? 'fits' : widthAt20(`${title}${SUFFIX}`) })
      .toEqual({ address, title, width: 'fits' });
  });

  it('has one description, short enough to show whole', () => {
    const descriptions = Array.from(page().querySelectorAll('head > meta[name="description"]')).map((meta) => meta.getAttribute('content'));
    expect({ address, descriptions }).toEqual({ address, descriptions: [description] });
    expect({ address, description, length: description.length <= DESCRIPTION_CHARACTERS ? 'fits' : description.length })
      .toEqual({ address, description, length: 'fits' });
  });

  it('has one h1 and its canonical address on https://safeos.sh', () => {
    const doc = page();
    expect({ address, h1: doc.querySelectorAll('h1').length }).toEqual({ address, h1: 1 });
    const canonical = Array.from(doc.querySelectorAll('link[rel="canonical"]')).map((link) => link.getAttribute('href'));
    expect({ address, canonical }).toEqual({ address, canonical: [`${SITE}${address}`] });
  });

  it('has a breadcrumb trail a parser reads, ending at the page', () => {
    const nodes = Array.from(page().querySelectorAll('script[type="application/ld+json"]')).flatMap((script) => {
      const data = JSON.parse(script.textContent || '{}') as Record<string, unknown>;
      return (Array.isArray(data['@graph']) ? data['@graph'] : [data]) as Record<string, unknown>[];
    });
    const trail = nodes.find((node) => node['@type'] === 'BreadcrumbList') as { itemListElement?: { item?: string }[] } | undefined;
    const items = trail?.itemListElement ?? [];
    expect({ address, last: items[items.length - 1]?.item ?? null }).toEqual({ address, last: `${SITE}${address}` });
  });

  it('is in the sitemap with its day', () => {
    const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8');
    const entry = sitemap.split('<url>').find((part) => part.includes(`<loc>${SITE}${address}</loc>`));
    expect({ address, lastmod: entry?.match(/<lastmod>(\d{4}-\d{2}-\d{2})/)?.[1] ?? null })
      .toEqual({ address, lastmod: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it('shares a card of its own, never the home page\'s card with its words', () => {
    const doc = page();
    const content = (selector: string) => doc.querySelector(selector)?.getAttribute('content') ?? null;
    const card = content('meta[property="og:image"]');
    const x = content('meta[name="twitter:image"]');
    const cardPath = card ? new URL(card, `${SITE}/`).pathname : null;
    expect({ address, card: cardPath, x: x ? new URL(x, `${SITE}/`).pathname : null })
      .toEqual({ address, card: expect.stringMatching(/^\/uses\/[a-z-]+-card\.jpg$/), x: cardPath });
    expect({ address, exported: !!cardPath && fs.existsSync(path.join(OUT, cardPath)) }).toEqual({ address, exported: true });
  });
});

it('gives each of the six pages a card address of its own', () => {
  const cards = PAGES.map(({ address }) => {
    const card = read(address).querySelector('meta[property="og:image"]')?.getAttribute('content');
    return card ? new URL(card, `${SITE}/`).pathname : null;
  });
  expect(new Set(cards).size).toEqual(PAGES.length);
});

describe('the internal links to each use page', () => {
  it.each(USES)('$path is linked from the footer, the home page\'s card and /uses/', ({ path: address }) => {
    const home = read('/');
    expect({ address, footer: linksTo(home.querySelector('footer'), address).length > 0 }).toEqual({ address, footer: true });
    expect({ address, card: linksTo(home.querySelector('#uses'), address).length > 0 }).toEqual({ address, card: true });
    expect({ address, uses: linksTo(read(USES_PATH).querySelector('main'), address).length > 0 }).toEqual({ address, uses: true });
  });

  it('/uses/ is linked from the home page', () => {
    expect(linksTo(read('/').body, USES_PATH).length).toBeGreaterThan(0);
  });
});

describe('the first paragraph after the h1 is the lead, and it names the searched phrase', () => {
  it.each(USES)('$path', ({ path: address, slug }) => {
    const doc = read(address);
    const h1 = doc.querySelector('main h1');
    const first = Array.from(doc.querySelectorAll('main p')).find(
      (p) => h1 !== null && (h1.compareDocumentPosition(p) & 4 /* Node.DOCUMENT_POSITION_FOLLOWING */) !== 0,
    );
    const lead = said(plainWords(USE_WORDS[slug].lead)).replace(/\s+/g, ' ').trim();
    const text = said(words(first));
    expect({ address, first: text }).toEqual({ address, first: lead });
    expect({ address, phrase: PHRASE[slug].test(text) }).toEqual({ address, phrase: true });
    expect({ address, opens: /^(It|Point it)\b/.test(text) ? text.split(' ').slice(0, 3).join(' ') : 'with what SafeOS does' })
      .toEqual({ address, opens: 'with what SafeOS does' });
  });
});

describe('posts, the FAQ and How it works link each use page in words of their own', () => {
  const POSTS = fs.existsSync(path.join(OUT, 'blog'))
    ? fs.readdirSync(path.join(OUT, 'blog'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `/blog/${entry.name}/`)
    : [];

  /**
   * The links to a page from the text of a page, never in the bare use name:
   * inside main, or on How it works and a post, whose frame is an article
   * with no main, inside the article. The header and the footer are outside
   * both.
   */
  const described = (from: string, address: string, name: string) => {
    const page = read(from);
    return linksTo(page.querySelector('main') ?? page.querySelector('article'), address).filter((link) => said(words(link)) !== said(name));
  };

  it('reads the posts', () => {
    expect(POSTS.length).toBeGreaterThanOrEqual(6);
  });

  it.each(USES)('$path from a post or an FAQ answer, and from How it works', ({ path: address, name }) => {
    const from = ['/faq/', ...POSTS].filter((page) => described(page, address, name).length > 0);
    expect({ address, postOrFaq: from.length > 0 ? 'linked' : 'from none' }).toEqual({ address, postOrFaq: 'linked' });
    expect({ address, howItWorks: described('/how-it-works/', address, name).length > 0 }).toEqual({ address, howItWorks: true });
  });

  it.each(USES)('$path names a neighbouring use in its Read more', ({ path: address }) => {
    const more = read(address).querySelector('[aria-labelledby="more-title"]');
    const others = USES.filter((use) => use.path !== address).map((use) => use.path);
    const named = Array.from(more?.querySelectorAll('a[href]') ?? []).map(pathOf).filter((to) => to !== null && others.includes(to));
    expect({ address, neighbours: named.length > 0 }).toEqual({ address, neighbours: true });
  });
});
