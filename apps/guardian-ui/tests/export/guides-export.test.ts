/**
 * The guides, the contact page and the header as the static export serves them
 *
 * Reads the HTML the build writes to out/, the files a search engine and a
 * shared link get:
 *
 * - /guides/ and every guide the registry names: each in the sitemap with its
 *   day; one title and one description of its own; one h1; a canonical
 *   address on https://safeos.sh; its own structured data, a HowTo with its
 *   steps or an article, with the breadcrumb trail; the answer as the first
 *   paragraph after the h1; and the contact line;
 * - /guides/ links every guide, and every guide is linked from another page's
 *   text besides the index (the FAQ, Help or a use page);
 * - /tutorials/, the address that held every guide as a part of one page,
 *   forwards: it says where the guides went, links them, asks not to be
 *   indexed and is not in the sitemap;
 * - /contact/ exists, in the sitemap, with the team's address as a mailto
 *   link, what happens to a message, and ContactPage structured data;
 * - the header every public page serves holds Guides to /guides/, About and
 *   Contact, in one list, and the footer links the contact page;
 * - the FAQ's questions on the new guides are in its FAQPage data, each with
 *   its guide's address.
 *
 * The export exists only after a build, so these tests run in the CI job
 * that builds the site (SAFEOS_EXPORT=out npx jest tests/export) and are left
 * out of the plain Jest run. A missing export fails here, never passes.
 */

import fs from 'fs';
import path from 'path';
import { CONTACT_EMAIL, CONTACT_INCLUDE, CONTACT_PATH, CONTACT_PROMISE, ISSUES_URL } from '@/lib/contact';
import { GUIDES, GUIDES_LAST_CHANGED, GUIDES_PATH, GUIDE_PAGE, plainGuideWords } from '@/lib/guides';

// jsdom ships no type declarations; the two members used here are declared.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JSDOM } = require('jsdom') as { JSDOM: new (html: string) => { window: { document: Document } } };

const APP_ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(APP_ROOT, process.env.SAFEOS_EXPORT || 'out');
const SITE = 'https://safeos.sh';

const fileOf = (address: string) => path.join(OUT, address.replace(/^\//, ''), 'index.html');

const cache = new Map<string, Document>();
const read = (address: string): Document => {
  const file = fileOf(address);
  expect({ address, exported: fs.existsSync(file) }).toEqual({ address, exported: true });
  if (!cache.has(address)) cache.set(address, new JSDOM(fs.readFileSync(file, 'utf8')).window.document);
  return cache.get(address)!;
};

const words = (element: Element | null | undefined) =>
  (element?.textContent || '').replace(/’/g, "'").replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const said = (text: string) => text.replace(/’/g, "'");
const hrefs = (root: ParentNode, selector = 'a[href]') =>
  Array.from(root.querySelectorAll(selector)).map((link) => link.getAttribute('href') || '');

/** The structured data on a page, each block's @graph opened out. */
const nodesOf = (doc: Document) =>
  Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).flatMap((script) => {
    const data = JSON.parse(script.textContent || '{}') as Record<string, unknown>;
    return (Array.isArray(data['@graph']) ? data['@graph'] : [data]) as Record<string, unknown>[];
  });
const typesOf = (node: Record<string, unknown>) => ([] as unknown[]).concat(node['@type']).map(String);

const sitemapFile = path.join(OUT, 'sitemap.xml');
const sitemapXml = fs.existsSync(sitemapFile) ? fs.readFileSync(sitemapFile, 'utf8') : '';
const SITEMAP = new Map(
  sitemapXml.split('<url>').slice(1).map((part) => [part.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '', part.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? '']),
);

const GUIDE_PATHS = GUIDES.map(({ path: own }) => own);

it('reads a static export and its sitemap', () => {
  expect({ export: OUT, home: fs.existsSync(path.join(OUT, 'index.html')), sitemap: SITEMAP.size > 0 })
    .toEqual({ export: OUT, home: true, sitemap: true });
});

describe.each(GUIDES.map((guide) => [guide.path, guide] as const))('%s as the export serves it', (address, guide) => {
  it('is in the sitemap with the guides\' day', () => {
    expect({ address, listed: SITEMAP.has(`${SITE}${address}`), day: (SITEMAP.get(`${SITE}${address}`) ?? '').slice(0, 10) })
      .toEqual({ address, listed: true, day: GUIDES_LAST_CHANGED });
  });

  it('has one h1, its own title and description, and a canonical address on https://safeos.sh', () => {
    const doc = read(address);
    expect(Array.from(doc.querySelectorAll('h1')).map(words)).toEqual([said(guide.h1)]);
    const titles = Array.from(doc.querySelectorAll('head > title')).map(words);
    expect(titles).toHaveLength(1);
    expect(titles[0].startsWith(said(guide.title))).toBe(true);
    expect(Array.from(doc.querySelectorAll('head > meta[name="description"]')).map((meta) => meta.getAttribute('content'))).toEqual([guide.description]);
    expect(hrefs(doc, 'link[rel="canonical"]')).toEqual([`${SITE}${address}`]);
    expect(/noindex/i.test(Array.from(doc.querySelectorAll('meta[name="robots"]')).map((meta) => meta.getAttribute('content')).join(' '))).toBe(false);
  });

  it('serves the answer as the first paragraph after the h1, as text', () => {
    const doc = read(address);
    const lead = words(doc.querySelector('main h1 + p'));
    expect(lead).toBe(said(plainGuideWords(guide.lead)));
    expect(lead.length).toBeGreaterThan(80);
  });

  it('carries its own structured data: a HowTo with its steps or an article, and its trail', () => {
    const nodes = nodesOf(read(address));
    const url = `${SITE}${address}`;
    const main = nodes.find((node) => node['@id'] === `${url}#guide`);
    expect({ address, marked: main !== undefined }).toEqual({ address, marked: true });
    if (guide.kind === 'HowTo') {
      expect(typesOf(main!)).toEqual(['HowTo']);
      expect((main!.step as unknown[]).length).toBe(guide.steps!.length);
    } else {
      expect(typesOf(main!)).toContain('Article');
    }
    expect({ url: main!.url, name: main!.name, modified: main!.dateModified }).toEqual({ url, name: guide.h1, modified: GUIDES_LAST_CHANGED });
    const crumbs = nodes.find((node) => typesOf(node).includes('BreadcrumbList'))?.itemListElement as { name: string; item: string }[] | undefined;
    expect((crumbs ?? []).map((crumb) => crumb.item)).toEqual([`${SITE}/`, `${SITE}${GUIDES_PATH}`, url]);
    // The picture it names is a file the export holds.
    const image = new URL(String(main!.image));
    expect({ image: image.href, held: image.origin === SITE && fs.existsSync(path.join(OUT, image.pathname.replace(/^\//, ''))) })
      .toEqual({ image: image.href, held: true });
  });

  it('closes on the contact line, with the team\'s address as a mailto link', () => {
    const line = read(address).querySelector('main [data-contact-line]');
    expect(words(line)).toContain(`Write to ${CONTACT_EMAIL}. ${CONTACT_PROMISE}`);
    expect(words(line)).toContain(CONTACT_INCLUDE);
    expect(hrefs(line!)).toEqual([`mailto:${CONTACT_EMAIL}`]);
  });
});

describe('/guides/ as the export serves it', () => {
  it('is in the sitemap, has one h1 and links every guide\'s own page', () => {
    expect(SITEMAP.has(`${SITE}${GUIDES_PATH}`)).toBe(true);
    const doc = read(GUIDES_PATH);
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(hrefs(doc, 'link[rel="canonical"]')).toEqual([`${SITE}${GUIDES_PATH}`]);
    const linked = hrefs(doc.querySelector('main')!);
    expect(GUIDE_PATHS.filter((page) => !linked.includes(page))).toEqual([]);
    // The index lists and links: no guide's steps stand on it. The one
    // ordered list in it is the breadcrumb trail.
    expect(Array.from(doc.querySelectorAll('main ol')).filter((list) => !list.closest('nav[aria-label="Breadcrumb"]'))).toEqual([]);
    const list = nodesOf(doc).find((node) => typesOf(node).includes('ItemList'));
    expect((list?.itemListElement as { url: string }[]).map((item) => item.url)).toEqual(GUIDE_PATHS.map((page) => `${SITE}${page}`));
  });

  it('is not the only page that links a guide: the FAQ, Help and the use pages link them in their text', () => {
    const from = ['/faq/', '/help/', '/uses/baby-nap/', '/uses/pet-out/', '/uses/elderly-parent/', '/uses/lost-pet/', '/uses/wildlife/', ...GUIDE_PATHS];
    const linkedFrom = (page: string) => from.filter((other) => other !== page && hrefs(read(other).querySelector('main') ?? read(other).body).includes(page));
    const alone = GUIDE_PATHS.filter((page) => linkedFrom(page).length === 0);
    expect(alone).toEqual([]);
    // The three new guides are each linked from the FAQ.
    const faq = hrefs(read('/faq/').querySelector('main')!);
    for (const page of [GUIDE_PAGE.lowCostPhone, GUIDE_PAGE.severalPhones, GUIDE_PAGE.lostAndFoundNoModel]) {
      expect({ page, faq: faq.includes(page) }).toEqual({ page, faq: true });
    }
  });
});

describe('/tutorials/, the address that held every guide', () => {
  it('forwards to /guides/: it says where the guides went, links them, and asks not to be indexed', () => {
    const doc = read('/tutorials/');
    expect(Array.from(doc.querySelectorAll('h1')).map(words)).toEqual(['Each guide has its own page.']);
    expect(Array.from(doc.querySelectorAll('main a')).map((link) => [words(link), link.getAttribute('href')])).toEqual([['Open the guides', GUIDES_PATH]]);
    expect(hrefs(doc, 'link[rel="canonical"]')).toEqual([`${SITE}${GUIDES_PATH}`]);
    expect(Array.from(doc.querySelectorAll('meta[name="robots"]')).map((meta) => meta.getAttribute('content')).join(' ')).toMatch(/noindex/);
    // No guide's words stand on it any more.
    expect(doc.querySelectorAll('main h2, main h3, main ol')).toHaveLength(0);
  });

  it('is in neither the sitemap nor any page\'s links', () => {
    expect(Array.from(SITEMAP.keys()).filter((url) => /\/tutorials?\//.test(url))).toEqual([]);
    for (const page of ['/', '/about/', '/faq/', '/help/', GUIDES_PATH, CONTACT_PATH]) {
      expect({ page, links: hrefs(read(page)).filter((href) => /^\/tutorials?\/?$/.test(href)) }).toEqual({ page, links: [] });
    }
  });
});

describe('/contact/ as the export serves it', () => {
  it('is in the sitemap with one h1, the team\'s address as a mailto link and what happens to a message', () => {
    expect(SITEMAP.has(`${SITE}${CONTACT_PATH}`)).toBe(true);
    const doc = read(CONTACT_PATH);
    expect(Array.from(doc.querySelectorAll('h1')).map(words)).toEqual(['Contact the SafeOS team']);
    expect(hrefs(doc, 'link[rel="canonical"]')).toEqual([`${SITE}${CONTACT_PATH}`]);
    const main = doc.querySelector('main')!;
    expect(hrefs(main).filter((href) => href === `mailto:${CONTACT_EMAIL}`).length).toBeGreaterThanOrEqual(2);
    expect(words(main)).toContain(CONTACT_PROMISE);
    expect(hrefs(main)).toContain(ISSUES_URL);
    for (const part of [/device/i, /browser/i, /what you saw/i, /screenshot/i]) expect(words(main)).toMatch(part);
  });

  it('carries ContactPage structured data that names the team\'s address', () => {
    const nodes = nodesOf(read(CONTACT_PATH));
    const page = nodes.find((node) => typesOf(node).includes('ContactPage'));
    expect(page?.url).toBe(`${SITE}${CONTACT_PATH}`);
    const frame = nodes.find((node) => typesOf(node).includes('Organization'));
    expect((frame?.contactPoint as { email?: string } | undefined)?.email).toBe(CONTACT_EMAIL);
    expect(nodes.some((node) => typesOf(node).includes('BreadcrumbList'))).toBe(true);
  });
});

describe('the header and the footer every public page serves', () => {
  const PAGES = ['/', GUIDES_PATH, GUIDE_PAGE.lowCostPhone, CONTACT_PATH, '/faq/', '/about/'];

  it.each(PAGES)('on %s the header\'s row holds Guides to /guides/, then About and Contact after Privacy', (page) => {
    const row = Array.from(read(page).querySelectorAll('nav[aria-label="Site"] .site-header__links a'));
    expect(row.map((link) => `${words(link)} ${link.getAttribute('href')}`)).toEqual([
      'How it works /how-it-works/',
      'Uses /uses/',
      'Guides /guides/',
      'FAQ /faq/',
      'Privacy /privacy/',
      'About /about/',
      'Contact /contact/',
    ]);
    // One list in one row: Privacy joins it from 1024 px, About and Contact from 1280 px.
    expect(row.filter((link) => link.classList.contains('site-header__link--wider')).map(words)).toEqual(['About', 'Contact']);
  });

  it('marks Guides on a guide\'s page and Contact on the contact page as the page being read', () => {
    const current = (page: string) =>
      Array.from(read(page).querySelectorAll('nav[aria-label="Site"] .site-header__links [aria-current="page"]')).map(words);
    expect(current(GUIDES_PATH)).toEqual(['Guides']);
    expect(current(GUIDE_PAGE.severalPhones)).toEqual(['Guides']);
    expect(current(CONTACT_PATH)).toEqual(['Contact']);
  });

  it('links the guides and the contact page from the footer of every page', () => {
    for (const page of PAGES) {
      const footer = hrefs(read(page).querySelector('footer.site-footer')!);
      expect({ page, guides: footer.includes(GUIDES_PATH), contact: footer.includes(CONTACT_PATH) }).toEqual({ page, guides: true, contact: true });
    }
  });
});

describe('the contact line and the FAQ', () => {
  it('closes the home page, the FAQ and Help with the team\'s address', () => {
    for (const page of ['/', '/faq/', '/help/']) {
      const line = read(page).querySelector('[data-contact-line]');
      expect({ page, line: words(line).includes(`Write to ${CONTACT_EMAIL}. ${CONTACT_PROMISE}`) }).toEqual({ page, line: true });
      expect({ page, mail: hrefs(line ?? read(page).createElement('p')).includes(`mailto:${CONTACT_EMAIL}`) }).toEqual({ page, mail: true });
    }
  });

  it('marks up the questions on the new guides in the FAQPage data, each with its guide\'s address', () => {
    const faq = nodesOf(read('/faq/')).find((node) => typesOf(node).includes('FAQPage'));
    const answers = new Map(
      ((faq?.mainEntity as { name: string; acceptedAnswer: { text: string } }[]) ?? []).map((question) => [question.name, question.acceptedAnswer.text]),
    );
    for (const [question, page] of [
      ['What is the cheapest device that runs SafeOS?', GUIDE_PAGE.lowCostPhone],
      ['Can I use several phones at once?', GUIDE_PAGE.severalPhones],
      ['Does Lost and Found need an AI model?', GUIDE_PAGE.lostAndFoundNoModel],
      ['How do I get help or send feedback?', CONTACT_PATH],
    ]) {
      expect({ question, marked: answers.has(question) }).toEqual({ question, marked: true });
      expect({ question, links: (answers.get(question) ?? '').includes(`href="${SITE}${page}"`) }).toEqual({ question, links: true });
    }
    // The page shows every question its data marks up.
    const shown = words(read('/faq/').querySelector('main'));
    for (const question of answers.keys()) expect({ question, shown: shown.includes(said(question)) }).toEqual({ question, shown: true });
  });
});
