/** @jest-environment node */
/**
 * The uses are written once, in the uses registry
 *
 * Each use's name, its page's address, its setup key's words and its setup
 * address are written in src/lib/uses.ts and nowhere else in the app's
 * source. The footer's Uses group, the home page's use cards and the sitemap
 * read them from there, so none of them can name a use, an address or a
 * setup key the others lack.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { bare, served, words } from './helpers/served-html';
import { jpegIsWhole, pictureSize } from './helpers/picture-size';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const SRC = path.resolve(__dirname, '..', 'src');
const REGISTRY = 'lib/uses.ts';

function sources(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) return sources(name);
    return /\.(?:ts|tsx|js|jsx|mjs|cjs|json)$/.test(entry.name) ? [name] : [];
  });
}

const FILES = sources(SRC).map((file) => ({
  name: path.relative(SRC, file).split(path.sep).join('/'),
  code: fs.readFileSync(file, 'utf8'),
}));

/** The page words, keyed by the registry's slugs. */
const WORDS = 'lib/use-words.ts';

/** The source files, other than the registry, in which a test finds something. */
const writtenOutside = (found: (code: string, name: string) => boolean) =>
  FILES.filter(({ name, code }) => name !== REGISTRY && found(code, name)).map(({ name }) => name);

const NAMES = ['A baby’s nap', 'A pet while you are out', 'An elderly parent', 'A lost pet near home', 'Strays at a food bowl', 'Backyard wildlife'];
const SETUP_KEYS = ['Set it up for a nap', 'Set it up for your pet', 'Set it up together', 'Set it up for a lost pet', 'Set it up for a feeding station', 'Set it up for wildlife'];
const SLUGS = ['baby-nap', 'pet-out', 'elderly-parent', 'lost-pet', 'feeding-station', 'wildlife'];

/** A name as words() reads it: a curly apostrophe is a straight one. */
const said = (name: string) => name.replace(/\u2019/g, "'");

describe('the app\'s source writes each use once, in src/lib/uses.ts', () => {
  it.each(NAMES)('writes the name "%s" in the registry alone', (name) => {
    const plain = name.replace(/’/g, "'");
    expect({ name, outside: writtenOutside((code) => code.includes(name) || code.includes(plain)) }).toEqual({ name, outside: [] });
  });

  it.each(SETUP_KEYS)('writes the setup key "%s" in the registry alone', (key) => {
    expect({ key, outside: writtenOutside((code) => code.includes(key)) }).toEqual({ key, outside: [] });
  });

  it.each(SLUGS)('writes no address of the use "%s" outside the registry', (slug) => {
    // Its page under /uses/, the home card's old anchor, or the slug as a
    // quoted word (the Wildlife way's own id is the word "wildlife", so that
    // one is checked as an address only). The page words in lib/use-words are
    // keyed by the registry's UseSlug type, so a slug the registry lacks fails
    // the type check there; its keys are the one place a quoted slug stands.
    const address = new RegExp(`(?:/uses/|#|id=["'{]\\s*["']?)${slug}(?![\\w-])`);
    const quoted = new RegExp(`["'\`]${slug}["'\`]`);
    const found = (code: string, name: string) =>
      address.test(code) || (slug !== 'wildlife' && name !== WORDS && quoted.test(code));
    expect({ slug, outside: writtenOutside(found) }).toEqual({ slug, outside: [] });
  });
});

interface UseEntry {
  slug: string;
  name: string;
  path: string;
  setupLabel: string;
  startHref: string;
}

/** The registry, read when a test runs, so a missing one fails that test alone. */
function registry(): { USES: readonly UseEntry[]; USES_PATH: string } {
  expect({ registry: fs.existsSync(path.join(SRC, REGISTRY)) }).toEqual({ registry: true });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('@/lib/uses');
}

describe('the registry', () => {
  it('holds the six uses in order, each with its page under /uses/ and its call, which opens the dashboard with its way', () => {
    const { USES, USES_PATH } = registry();
    expect(USES_PATH).toBe('/uses/');
    expect(USES.map(({ slug, name, path: address, setupLabel, startHref }) => ({ slug, name, address, setupLabel, startHref }))).toEqual([
      { slug: 'baby-nap', name: NAMES[0], address: '/uses/baby-nap/', setupLabel: SETUP_KEYS[0], startHref: '/dashboard/?way=monitor&use=baby' },
      { slug: 'pet-out', name: NAMES[1], address: '/uses/pet-out/', setupLabel: SETUP_KEYS[1], startHref: '/dashboard/?way=monitor&use=pet' },
      { slug: 'elderly-parent', name: NAMES[2], address: '/uses/elderly-parent/', setupLabel: SETUP_KEYS[2], startHref: '/dashboard/?way=monitor&use=elderly' },
      { slug: 'lost-pet', name: NAMES[3], address: '/uses/lost-pet/', setupLabel: SETUP_KEYS[3], startHref: '/dashboard/?way=lost-found' },
      { slug: 'feeding-station', name: NAMES[4], address: '/uses/feeding-station/', setupLabel: SETUP_KEYS[4], startHref: '/dashboard/?way=wildlife' },
      { slug: 'wildlife', name: NAMES[5], address: '/uses/wildlife/', setupLabel: SETUP_KEYS[5], startHref: '/dashboard/?way=wildlife' },
    ]);
  });

  it('feeds the footer\'s Uses group: the names, in order, each linking its page', () => {
    const { USES } = registry();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { VisitorFooter } = require('@/components/visitor/VisitorFooter');
    const page = served(renderToStaticMarkup(<VisitorFooter />));
    const group = Array.from(page.querySelectorAll('nav > div')).find((each) => words(each.querySelector('h2')) === 'Uses');
    const links = Array.from(group?.querySelectorAll('a') ?? []).map((link) => [words(link), bare(link.getAttribute('href'))]);
    expect(links).toEqual(USES.map((use) => [said(use.name), bare(use.path)]));
  });

  it('feeds the home page\'s use cards: each heading links its page and each key opens the dashboard with its way', () => {
    const { USES } = registry();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { HomeUses } = require('@/components/home/HomeSections');
    const page = served(renderToStaticMarkup(<HomeUses />));
    const cards = Array.from(page.querySelectorAll('#uses .home-use'));
    expect(cards.map((card) => [card.querySelector('h3')?.id, words(card.querySelector('h3 a')), bare(card.querySelector('h3 a')?.getAttribute('href'))]))
      .toEqual(USES.map((use) => [use.slug, said(use.name), bare(use.path)]));
    expect(cards.map((card) => [words(card.querySelector('.home-use__key')), bare(card.querySelector('.home-use__key')?.getAttribute('href'))]))
      .toEqual(USES.map((use) => [use.setupLabel, bare(use.startHref)]));
  });

  it('feeds the sitemap: /uses/ and each use page, each with its day', () => {
    const { USES } = registry();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sitemap = require('@/app/sitemap').default as () => Array<{ url: string; lastModified?: string | Date }>;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PAGE_LAST_CHANGED } = require('@/lib/page-last-changed') as { PAGE_LAST_CHANGED: Record<string, string> };
    const listed = sitemap().map(({ url }) => new URL(url).pathname);
    for (const address of ['/uses/', ...USES.map((use) => use.path)]) {
      expect({ address, listed: listed.includes(address) }).toEqual({ address, listed: true });
      expect({ address, day: PAGE_LAST_CHANGED[address.replace(/\/$/, '')] }).toEqual({ address, day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    }
  });
});

describe('the use pages keep the name SafeOS as it is in a translated page', () => {
  // The site's one not-medical sentence is written once, in its own component, for every page.
  const MEDICAL = 'SafeOS is not a medical device:';
  /** The words "SafeOS" stands in, outside any part a translation leaves as it is. */
  const loose = (page: Document) => {
    const found: string[] = [];
    const walker = page.createTreeWalker(page.body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      if (node.parentElement?.closest('script, style')) continue;
      if (/SafeOS/.test(text) && !text.trim().startsWith(MEDICAL) && !node.parentElement?.closest('[translate="no"]')) found.push(text);
    }
    return found;
  };

  it.each(SLUGS)('on the page of the use "%s"', async (slug) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsePage = require('@/app/uses/[slug]/page').default as (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
    const page = served(renderToStaticMarkup(await UsePage({ params: Promise.resolve({ slug }) })));
    expect({ slug, loose: loose(page) }).toEqual({ slug, loose: [] });
  });

  // A Read more row is a flex row: its words stand in one span, so the
  // spaces around a kept "SafeOS" are not dropped between flex items (the
  // low-cost phone guide's link read "runSafeOS").
  it.each(SLUGS)('in one span in each Read more row of the use "%s"', async (slug) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsePage = require('@/app/uses/[slug]/page').default as (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
    const page = served(renderToStaticMarkup(await UsePage({ params: Promise.resolve({ slug }) })));
    const rows = Array.from(page.querySelectorAll('[aria-labelledby="more-title"] a.link-row'));
    expect(rows.length).toBeGreaterThan(0);
    for (const link of rows) {
      expect([link.getAttribute('href'), link.childNodes.length, (link.firstChild as Element | null)?.tagName]).toEqual([link.getAttribute('href'), 1, 'SPAN']);
    }
    const lowCost = rows.find((link) => bare(link.getAttribute('href')) === bare('/guides/low-cost-phone/'));
    if (lowCost) expect(words(lowCost)).toBe('What an old or low-cost phone needs to run SafeOS');
  });

  it('on /uses/', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsesPage = require('@/app/uses/page').default as () => React.ReactElement;
    expect(loose(served(renderToStaticMarkup(<UsesPage />)))).toEqual([]);
  });

  it('on the home page\'s use cards', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { HomeUses } = require('@/components/home/HomeSections');
    expect(loose(served(renderToStaticMarkup(<HomeUses />)))).toEqual([]);
  });
});

describe('each use page answers what people search, and shares a card of its own', () => {
  // The phrase people search for each use, as its title, lead and step heading say it.
  const PHRASE: Record<string, RegExp> = {
    'baby-nap': /baby monitor/i,
    'pet-out': /pet camera/i,
    'elderly-parent': /camera for an elderly parent/i,
    'lost-pet': /lost (pet|cat or dog)/i,
    'feeding-station': /feeding station/i,
    wildlife: /wildlife camera/i,
  };

  const usePage = async (slug: string) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsePage = require('@/app/uses/[slug]/page').default as (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
    return served(renderToStaticMarkup(await UsePage({ params: Promise.resolve({ slug }) })));
  };
  const questions = async (slug: string) =>
    Array.from((await usePage(slug)).querySelectorAll('[aria-labelledby="questions-title"] h3')).map((heading) => words(heading));

  it.each(SLUGS)('the steps of "%s" open with a heading that names the searched phrase', async (slug) => {
    const heading = words((await usePage(slug)).querySelector('#how-title'));
    expect({ slug, heading: PHRASE[slug].test(heading) ? 'names it' : heading }).toEqual({ slug, heading: 'names it' });
  });

  it('the elderly parent page answers whether it works without Wi-Fi', async () => {
    expect(await questions('elderly-parent')).toContain('Does it work without Wi-Fi?');
  });

  it('the nap page asks what people type about breathing', async () => {
    expect(await questions('baby-nap')).toContain('Does it monitor breathing?');
  });

  it.each(SLUGS)('the page of "%s" shares its own card: a committed 1200 by 630 JPEG, never the home page\'s', async (slug) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { generateMetadata } = require('@/app/uses/[slug]/page') as {
      generateMetadata: (props: { params: Promise<{ slug: string }> }) => Promise<{
        openGraph?: { images?: { url: string; width: number; height: number; alt: string; type: string }[] };
        twitter?: { images?: { url: string; alt: string }[] };
      }>;
    };
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) });
    const card = meta.openGraph?.images?.[0];
    const shared = meta.twitter?.images?.[0];
    const own = `/uses/${slug}-card.jpg`;
    expect({ slug, card: card?.url, x: shared?.url }).toEqual({ slug, card: own, x: own });
    expect({ slug, width: card?.width, height: card?.height, type: card?.type }).toEqual({ slug, width: 1200, height: 630, type: 'image/jpeg' });
    expect({ slug, alt: shared?.alt }).toEqual({ slug, alt: card?.alt });
    expect({ slug, alt: card?.alt }).toEqual({ slug, alt: expect.stringMatching(/\S/) });
    const file = path.resolve(__dirname, '..', 'public', own.slice(1));
    expect({ slug, committed: fs.existsSync(file) }).toEqual({ slug, committed: true });
    const bytes = fs.readFileSync(file);
    expect({ slug, size: pictureSize(bytes), whole: jpegIsWhole(bytes) }).toEqual({ slug, size: { width: 1200, height: 630 }, whole: true });
  });

  it('/uses/ shares its own card: a committed 1200 by 630 JPEG, never the home page\'s or a use page\'s', () => {
    // The home card carries the site's words; Google asks for no generic image and no text in og:image
    // (https://developers.google.com/search/docs/appearance/google-images).
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { metadata } = require('@/app/uses/page') as {
      metadata: {
        openGraph?: { images?: { url: string; width: number; height: number; alt: string; type: string }[] };
        twitter?: { images?: { url: string; alt: string }[] };
      };
    };
    const card = metadata.openGraph?.images?.[0];
    const shared = metadata.twitter?.images?.[0];
    const own = '/uses/uses-card.jpg';
    expect({ card: card?.url, x: shared?.url }).toEqual({ card: own, x: own });
    expect({ width: card?.width, height: card?.height, type: card?.type }).toEqual({ width: 1200, height: 630, type: 'image/jpeg' });
    expect({ alt: shared?.alt }).toEqual({ alt: card?.alt });
    expect({ alt: card?.alt }).toEqual({ alt: expect.stringMatching(/\S/) });
    const file = path.resolve(__dirname, '..', 'public', own.slice(1));
    expect({ committed: fs.existsSync(file) }).toEqual({ committed: true });
    const bytes = fs.readFileSync(file);
    expect({ size: pictureSize(bytes), whole: jpegIsWhole(bytes) }).toEqual({ size: { width: 1200, height: 630 }, whole: true });
  });
});

describe('the use pages\' steps give their outside facts with their sources, and Nap Mode\'s checks', () => {
  const usePage = async (slug: string) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsePage = require('@/app/uses/[slug]/page').default as (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
    return served(renderToStaticMarkup(await UsePage({ params: Promise.resolve({ slug }) })));
  };
  const stepLinks = async (slug: string) =>
    Array.from((await usePage(slug)).querySelectorAll('.home-step a')).map((link) => [words(link), link.getAttribute('href')]);
  const steps = async (slug: string) => Array.from((await usePage(slug)).querySelectorAll('.home-step')).map((step) => words(step));

  it('the nap page links its three feet to the CPSC\'s sheet on monitor cords', async () => {
    // "Place cords at least three feet away from any part of the crib" (CPSC, read 1 Dec 2026).
    expect(await stepLinks('baby-nap')).toContainEqual(['3 feet (1 metre) or more', 'https://www.cpsc.gov/s3fs-public/5066.pdf']);
  });

  it('the lost pet page links its calm line to Lost Pet Research', async () => {
    // "If you rush outside when you see your cat, you will likely scare them away" (read 1 Dec 2026).
    expect(await stepLinks('lost-pet')).toContainEqual(['a rush can scare a lost cat away', 'https://lostpetresearch.com/?p=8649']);
  });

  it('the nap page\'s last step names the checks Nap Mode asks for before Start Nap Mode', async () => {
    // Nap Mode's start key reads Complete All Tests until its camera, motion and sound checks pass.
    expect((await steps('baby-nap')).some((step) => /camera, motion and sound checks[^.]*Start Nap Mode/.test(step))).toBe(true);
  });
});

describe('the use pages say how long an alert\'s picture stays', () => {
  it('every line that promises a picture in History names the days it is kept', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { USE_WORDS, plainWords } = require('@/lib/use-words') as typeof import('@/lib/use-words');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DEFAULT_DELETE_AFTER_DAYS } = require('@/lib/alert-pictures/rules') as { DEFAULT_DELETE_AFTER_DAYS: number };
    // A kept picture is deleted after DEFAULT_DELETE_AFTER_DAYS days unless the person
    // chooses another time, so a promise of a picture with no days is untrue a week later.
    const lines = Object.entries(USE_WORDS).flatMap(([slug, words]) => [
      [slug, words.description],
      [slug, plainWords(words.lead)],
      ...words.questions.map(({ answer }) => [slug, plainWords(answer)]),
      ...words.limits.map((line) => [slug, plainWords(line)]),
    ]);
    const promising = lines.filter(([, line]) => /History/.test(line) && /picture/.test(line));
    expect(promising.length).toBeGreaterThan(0);
    const missing = promising.filter(([, line]) => !line.includes(`${DEFAULT_DELETE_AFTER_DAYS} days`));
    expect(missing).toEqual([]);
  });
});

describe('the feeding station page plays its recorded run', () => {
  const usePage = async (slug: string) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const UsePage = require('@/app/uses/[slug]/page').default as (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
    return served(renderToStaticMarkup(await UsePage({ params: Promise.resolve({ slug }) })));
  };

  it('serves the Animals page\'s run at a food bowl: its poster, its Play key at the start of the caption\'s row, and its clip\'s credit', async () => {
    const page = await usePage('feeding-station');
    const run = page.querySelector('section[data-run="feeding-station"]');
    expect(run).not.toBeNull();
    // The served first picture is the run's own poster, the caption its text; no captured still stands in.
    const poster = run?.querySelector('img');
    expect(poster?.getAttribute('src')).toBe('/home/runs/feeding-station-square-dark.webp');
    expect(poster?.getAttribute('alt')).toBe('Cats at a food bowl: the Animals check says cat for each and keeps one entry a visit.');
    expect(page.querySelector('img[src="/uses/wildlife-sighting.jpg"]')).toBeNull();
    const key = run?.querySelector('button');
    expect([words(key), key?.getAttribute('aria-label')]).toEqual(['Play', 'Play the recording']);
    const caption = key?.nextElementSibling;
    expect(words(caption)).toBe('Cats at a food bowl: the Animals check says cat for each and keeps one entry a visit.');
    const credit = run?.querySelector('[data-run-credit]');
    expect(words(credit)).toBe('Clip: cats by Joaquim Baeta (CC BY 4.0), from Wikimedia Commons; cut and scaled.');
    expect(Array.from(credit?.querySelectorAll('a') ?? [], (link) => link.getAttribute('href'))).toEqual([
      'https://commons.wikimedia.org/wiki/File:Rury_Feeds_the_Faculty_of_Biology_Cats.webm',
      'https://creativecommons.org/licenses/by/4.0/',
    ]);
    // What the run shows, in words, for a reader who cannot see it.
    expect(Array.from(run?.querySelectorAll('ol[hidden] li') ?? [], words)).toEqual([
      'The Animals page watches a clip of a white and calico cat eating from a bowl on the ground, with an orange cat at a second bowl behind it.',
      'The camera picture shows a box on each cat the model names, its plate saying Cat. No box carries a number.',
      'Once the clip has played, the watch is stopped and the page scrolls to Recent visits: one entry, Cat, with the time it came into view.',
    ]);
  });
});
