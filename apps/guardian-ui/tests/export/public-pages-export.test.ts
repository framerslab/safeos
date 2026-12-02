/**
 * Every public page as the static export serves it
 *
 * Reads out/sitemap.xml and, for every address it lists, the HTML the build
 * writes there: what a search engine, a directory's scraper and a shared link
 * read.
 *
 * - one title, short enough to show whole, and one description, short enough
 *   to show whole; no two pages share either;
 * - an Open Graph card and an X card that repeat the page's own title and
 *   description, with a picture that the export holds, 1200 by 630, at an
 *   address on https://safeos.sh;
 * - one canonical address on https://safeos.sh, the same as the card's;
 * - one h1, and no noindex;
 * - a day in the sitemap that has passed.
 *
 * And for the site: robots.txt names the sitemap; /favicon.ico and every icon
 * the pages link exist; the web app manifest's icons exist and include a 512
 * square; the 1024 square mark exists; the home page's structured data names
 * Frame as the WebApplication's author and publisher, its price as 0, its
 * licence and the source code's repository; every article names Frame as its
 * author and publisher.
 *
 * The export exists only after a build, so these tests run in the CI job
 * that builds the site (SAFEOS_EXPORT=out npx jest tests/export) and are left
 * out of the plain Jest run. A missing export fails here, never passes.
 *
 * Title widths are estimated with Arial's advance widths at 20 px, the font
 * of a desktop result's title link, as the use pages' test does. Google sets
 * no length and cuts a title link to the device's width
 * (https://developers.google.com/search/docs/appearance/title-link); about
 * 600 px and 160 characters are a lint, not Google's rule. The home page's
 * title and description are longer on purpose (PR 87): its title carries the
 * searched words in its first 60 characters, and its description's first
 * sentence stands whole within 160.
 */

import fs from 'fs';
import path from 'path';
import { titleWidth } from '@/lib/page-metadata';

// jsdom ships no type declarations; the two members used here are declared.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JSDOM } = require('jsdom') as { JSDOM: new (html: string) => { window: { document: Document } } };

const APP_ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(APP_ROOT, process.env.SAFEOS_EXPORT || 'out');
const SITE = 'https://safeos.sh';
const REPOSITORY = 'https://github.com/framerslab/safeos';
const TITLE_PX = 600;
const DESCRIPTION_CHARACTERS = 160;

const SITEMAP = path.join(OUT, 'sitemap.xml');
const sitemapXml = fs.existsSync(SITEMAP) ? fs.readFileSync(SITEMAP, 'utf8') : '';
const ENTRIES = sitemapXml
  .split('<url>')
  .slice(1)
  .map((part) => ({
    loc: part.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '',
    lastmod: part.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? null,
  }));
// With no export, the home page stands in, so every test below fails on the
// missing file instead of passing over an empty list.
const ADDRESSES = ENTRIES.length > 0 ? ENTRIES.map(({ loc }) => new URL(loc).pathname) : ['/'];

const fileOf = (address: string) =>
  path.join(OUT, address.replace(/^\//, ''), address.endsWith('/') ? 'index.html' : '');

const cache = new Map<string, Document>();
const read = (address: string): Document => {
  const file = fileOf(address);
  expect({ address, exported: fs.existsSync(file) }).toEqual({ address, exported: true });
  if (!cache.has(address)) cache.set(address, new JSDOM(fs.readFileSync(file, 'utf8')).window.document);
  return cache.get(address)!;
};

const words = (element: Element | null | undefined) =>
  (element?.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const all = (doc: Document, selector: string, attribute = 'content') =>
  Array.from(doc.querySelectorAll(selector)).map((element) => element.getAttribute(attribute));
const one = (doc: Document, selector: string, attribute = 'content') => all(doc, selector, attribute)[0] ?? null;

/** A JPEG's width and height, from its first start-of-frame marker. */
function jpegSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + length;
  }
  return null;
}

/** A PNG's width and height, from its header. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** The file in the export that a site address names, or null for an address off the site. */
const exportedFile = (address: string) => {
  const url = new URL(address, `${SITE}/`);
  return url.origin === SITE ? path.join(OUT, decodeURIComponent(url.pathname).replace(/^\//, '')) : null;
};

/** The structured data on a page, each block's @graph opened out. */
const nodesOf = (doc: Document) =>
  Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).flatMap((script) => {
    const data = JSON.parse(script.textContent || '{}') as Record<string, unknown>;
    return (Array.isArray(data['@graph']) ? data['@graph'] : [data]) as Record<string, unknown>[];
  });
const typesOf = (node: Record<string, unknown>) => ([] as unknown[]).concat(node['@type']).map(String);
const idOf = (value: unknown) => (value && typeof value === 'object' ? (value as { '@id'?: string })['@id'] ?? null : null);

it('reads a static export and its sitemap', () => {
  expect({ export: OUT, home: fs.existsSync(path.join(OUT, 'index.html')), sitemap: ENTRIES.length > 0 })
    .toEqual({ export: OUT, home: true, sitemap: true });
});

describe.each(ADDRESSES)('%s as search engines and shared links read it', (address) => {
  const page = () => read(address);

  it('has one title, short enough to show whole', () => {
    const titles = Array.from(page().querySelectorAll('head > title')).map(words);
    expect({ address, titles: titles.length }).toEqual({ address, titles: 1 });
    if (address !== '/') {
      expect({ address, title: titles[0], width: titleWidth(titles[0]) <= TITLE_PX ? 'fits' : titleWidth(titles[0]) })
        .toEqual({ address, title: titles[0], width: 'fits' });
    }
  });

  it('has one description, short enough to show whole', () => {
    const descriptions = all(page(), 'head > meta[name="description"]');
    expect({ address, descriptions: descriptions.length }).toEqual({ address, descriptions: 1 });
    const description = descriptions[0] ?? '';
    const shown = address === '/' ? description.split(/(?<=\.)\s/)[0] : description;
    expect({ address, shown, length: shown.length > 0 && shown.length <= DESCRIPTION_CHARACTERS ? 'fits' : shown.length })
      .toEqual({ address, shown, length: 'fits' });
  });

  it('has cards that repeat its own title and description', () => {
    const doc = page();
    const title = words(doc.querySelector('head > title'));
    const description = one(doc, 'head > meta[name="description"]');
    expect({
      address,
      ogTitle: one(doc, 'meta[property="og:title"]'),
      ogDescription: one(doc, 'meta[property="og:description"]'),
      xTitle: one(doc, 'meta[name="twitter:title"]'),
      xDescription: one(doc, 'meta[name="twitter:description"]'),
      xCard: one(doc, 'meta[name="twitter:card"]'),
    }).toEqual({ address, ogTitle: title, ogDescription: description, xTitle: title, xDescription: description, xCard: 'summary_large_image' });
  });

  it('shares a 1200 by 630 picture the export holds, on https://safeos.sh', () => {
    const doc = page();
    const card = one(doc, 'meta[property="og:image"]');
    const x = one(doc, 'meta[name="twitter:image"]');
    expect({ address, card: card?.startsWith(`${SITE}/`) ?? false, x }).toEqual({ address, card: true, x: card });
    const file = card ? exportedFile(card) : null;
    const bytes = file && fs.existsSync(file) ? fs.readFileSync(file) : null;
    expect({ address, card, size: bytes ? jpegSize(bytes) : 'missing' })
      .toEqual({ address, card, size: { width: 1200, height: 630 } });
    expect({ address, width: one(doc, 'meta[property="og:image:width"]'), height: one(doc, 'meta[property="og:image:height"]') })
      .toEqual({ address, width: '1200', height: '630' });
  });

  it('has one canonical address on https://safeos.sh, the same as its card\'s', () => {
    const doc = page();
    const canonical = all(doc, 'link[rel="canonical"]', 'href');
    expect({ address, canonical, card: one(doc, 'meta[property="og:url"]') })
      .toEqual({ address, canonical: [`${SITE}${address}`], card: `${SITE}${address}` });
  });

  it('has one h1 and asks to be indexed', () => {
    const doc = page();
    expect({ address, h1: doc.querySelectorAll('h1').length, noindex: /noindex/i.test(all(doc, 'meta[name="robots"]').join(' ')) })
      .toEqual({ address, h1: 1, noindex: false });
  });
});

it('gives no two pages the same title or description', () => {
  const titles = ADDRESSES.map((address) => words(read(address).querySelector('head > title')));
  const descriptions = ADDRESSES.map((address) => one(read(address), 'head > meta[name="description"]'));
  const twice = (list: (string | null)[]) => list.filter((item, at) => list.indexOf(item) !== at);
  expect({ titles: twice(titles), descriptions: twice(descriptions) }).toEqual({ titles: [], descriptions: [] });
});

it('gives every sitemap address a day that has passed', () => {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const wrong = ENTRIES.filter(({ lastmod }) => !lastmod || !/^\d{4}-\d{2}-\d{2}/.test(lastmod) || lastmod.slice(0, 10) > tomorrow);
  expect(wrong).toEqual([]);
});

describe('the site', () => {
  it('names its sitemap in robots.txt', () => {
    const robots = fs.readFileSync(path.join(OUT, 'robots.txt'), 'utf8');
    expect(robots).toMatch(/^Sitemap: https:\/\/safeos\.sh\/sitemap\.xml$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
  });

  it('serves /favicon.ico and every icon its pages link', () => {
    const ico = fs.readFileSync(path.join(OUT, 'favicon.ico'));
    expect(ico.readUInt16BE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const linked = all(read('/'), 'link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="mask-icon"], link[rel="manifest"]', 'href');
    const missing = linked.filter((href) => !href || !fs.existsSync(exportedFile(href) ?? ''));
    expect({ linked: linked.length > 0, missing }).toEqual({ linked: true, missing: [] });
  });

  it('lists manifest icons the export holds, a 512 square among them, and keeps a 1024 square mark', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')) as {
      icons: { src: string; sizes: string }[];
    };
    const sized = manifest.icons.map(({ src, sizes }) => {
      const file = exportedFile(src);
      const size = file && fs.existsSync(file) ? pngSize(fs.readFileSync(file)) : null;
      return { src, sizes, actual: size ? `${size.width}x${size.height}` : 'missing' };
    });
    expect(sized.filter(({ sizes, actual }) => sizes !== actual)).toEqual([]);
    expect(sized.map(({ sizes }) => sizes)).toContain('512x512');
    expect(pngSize(fs.readFileSync(path.join(OUT, 'brand', 'safeos-mark-1024.png')))).toEqual({ width: 1024, height: 1024 });
  });

  it('names Frame as the web app\'s author and publisher, its price, licence and repository', () => {
    const nodes = nodesOf(read('/'));
    const byId = new Map(nodes.map((node) => [node['@id'] as string, node]));
    const app = nodes.find((node) => typesOf(node).some((type) => type === 'WebApplication' || type === 'SoftwareApplication'));
    expect(app).toBeDefined();
    const frame = byId.get(idOf(app!.publisher) ?? '');
    expect({ publisher: frame?.name, author: byId.get(idOf(app!.author) ?? '')?.name, type: frame ? typesOf(frame) : [] })
      .toEqual({ publisher: 'Frame', author: 'Frame', type: ['Organization'] });
    expect({ price: (app!.offers as { price?: string })?.price, free: app!.isAccessibleForFree, licence: app!.license })
      .toEqual({ price: '0', free: true, licence: `${REPOSITORY}/blob/master/LICENSE` });
    const code = byId.get(idOf(app!.isBasedOn) ?? '');
    expect({ type: code ? typesOf(code) : [], repository: code?.codeRepository, licence: code?.license, author: idOf(code?.author) })
      .toEqual({ type: ['SoftwareSourceCode'], repository: REPOSITORY, licence: app!.license, author: idOf(app!.publisher) });
    const site = nodes.find((node) => typesOf(node).includes('WebSite'));
    expect(idOf(site?.publisher)).toBe(idOf(app!.publisher));
  });

  it('names Frame as every article\'s author and publisher', () => {
    const articles = ADDRESSES.filter((address) => address === '/how-it-works/' || /^\/blog\/[^/]+\/$/.test(address));
    expect(articles.length).toBeGreaterThanOrEqual(7);
    const named = articles.map((address) => {
      const nodes = nodesOf(read(address));
      const byId = new Map(nodes.map((node) => [node['@id'] as string, node]));
      const article = nodes.find((node) => typesOf(node).some((type) => /Article|BlogPosting/.test(type)));
      return {
        address,
        author: byId.get(idOf(article?.author) ?? '')?.name ?? null,
        publisher: byId.get(idOf(article?.publisher) ?? '')?.name ?? null,
      };
    });
    expect(named.filter(({ author, publisher }) => author !== 'Frame' || publisher !== 'Frame')).toEqual([]);
  });
});
