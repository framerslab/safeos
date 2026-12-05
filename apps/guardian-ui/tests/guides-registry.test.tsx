/** @jest-environment node */
/**
 * Every guide is its own page, written once in the guides registry
 *
 * Each guide in src/lib/guides.ts has its own address under /guides/, its own
 * title and description written for the search it answers, one h1, the answer
 * first under it, its own structured data (a HowTo with its steps, or an
 * article, with the breadcrumb trail) and the contact line. /guides/ lists
 * and links every one of them and holds none of their words. The FAQ's
 * entries on the new guides link them, the contact page says how to reach
 * the team, and the contact line closes the home page, each guide, the FAQ
 * and Help.
 *
 * The pages are rendered here as the server writes them, before any script
 * runs. The static export is read by tests/export/guides-export.test.ts in
 * the job that builds the site.
 */

import { readFileSync } from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Metadata } from 'next';
import { FAQ_ITEMS, answerText } from '@/app/faq/questions';
import { CONTACT_EMAIL, CONTACT_INCLUDE, CONTACT_PATH, CONTACT_PROMISE, ISSUES_URL } from '@/lib/contact';
import { GUIDES, GUIDES_PAGE, GUIDES_PATH, GUIDE_GROUPS, GUIDE_PAGE, findGuide, plainGuideWords, type Guide } from '@/lib/guides';
import * as guidePaths from '@/lib/guide-paths';
import { TITLE_WIDTH_PX, titleWidth } from '@/lib/page-metadata';
import { bare, served, words } from './helpers/served-html';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  notFound: () => {
    throw new Error('not found');
  },
}));

const SITE = 'https://safeos.sh';
const DESCRIPTION_CHARACTERS = 160;
const SLUGS = GUIDES.map(({ slug }) => slug);

/** A name as words() reads it: a curly apostrophe is a straight one. */
const said = (text: string) => text.replace(/’/g, "'");

// eslint-disable-next-line @typescript-eslint/no-var-requires
const guideModule = () => require('@/app/guides/[slug]/page') as {
  default: (props: { params: Promise<{ slug: string }> }) => Promise<React.ReactElement>;
  generateMetadata: (props: { params: Promise<{ slug: string }> }) => Promise<Metadata>;
  generateStaticParams: () => { slug: string }[];
  dynamicParams: boolean;
};

/** A guide's page as served, awaited as Next.js 15 awaits a page with its params. */
const guidePage = async (slug: string) => {
  const GuidePage = guideModule().default;
  return served(renderToStaticMarkup(await GuidePage({ params: Promise.resolve({ slug }) })));
};

/** The structured data on a page, each block's @graph opened out. */
const nodesOf = (page: Document) =>
  Array.from(page.querySelectorAll('script[type="application/ld+json"]')).flatMap((script) => {
    const data = JSON.parse(script.textContent || '{}') as Record<string, unknown>;
    return (Array.isArray(data['@graph']) ? data['@graph'] : [data]) as Record<string, unknown>[];
  });
const typesOf = (node: Record<string, unknown>) => ([] as unknown[]).concat(node['@type']).map(String);

/** Every word a guide's record holds, as one text. */
function allWords(guide: Guide): string {
  const parts = [
    guide.name, guide.title, guide.description, guide.h1, guide.summary, guide.stepsTitle ?? '',
    plainGuideWords(guide.lead),
    ...(guide.steps ?? []).flatMap((step) => [plainGuideWords(step.head), plainGuideWords(step.body)]),
    ...(guide.parts ?? []).flatMap((part) => [part.title, ...(part.paragraphs ?? []).map(plainGuideWords), ...(part.list ?? []).map(plainGuideWords)]),
    ...guide.limits.map(plainGuideWords),
    ...guide.questions.flatMap(({ question, answer }) => [question, plainGuideWords(answer)]),
    ...guide.more.map((link) => link.text),
  ];
  return parts.join('\n');
}

describe('the guides registry', () => {
  it('holds the eight guides the one page held and the three new ones, each at its own address under /guides/', () => {
    expect(GUIDES_PATH).toBe('/guides/');
    expect(SLUGS).toEqual([
      'first-watch',
      'low-cost-phone',
      'several-phones',
      'lost-and-found-no-model',
      'nap-mode',
      'pet-alerts',
      'people-in-view',
      'lost-and-found-photos',
      'wildlife-alerts',
      'fewer-false-alerts',
      'your-data',
    ]);
    expect(new Set(SLUGS).size).toBe(SLUGS.length);
    for (const guide of GUIDES) {
      expect({ slug: guide.slug, path: guide.path }).toEqual({ slug: guide.slug, path: `/guides/${guide.slug}/` });
      expect(guide.slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(GUIDE_GROUPS).toContain(guide.group);
      expect(findGuide(guide.slug)).toBe(guide);
    }
    // The names for code name every guide's page, and nothing else.
    expect(Object.values(GUIDE_PAGE).sort()).toEqual(GUIDES.map(({ path }) => path).sort());
  });

  it('gives every guide a title and a description of its own, each short enough to show whole', () => {
    const titles = [GUIDES_PAGE.title, ...GUIDES.map(({ title }) => title)];
    const descriptions = [GUIDES_PAGE.description, ...GUIDES.map(({ description }) => description)];
    const twice = (list: string[]) => list.filter((item, at) => list.indexOf(item) !== at);
    expect({ titles: twice(titles), descriptions: twice(descriptions), h1s: twice(GUIDES.map(({ h1 }) => h1)) })
      .toEqual({ titles: [], descriptions: [], h1s: [] });
    for (const title of titles) {
      expect({ title, width: titleWidth(title) <= TITLE_WIDTH_PX ? 'fits' : titleWidth(title) }).toEqual({ title, width: 'fits' });
    }
    for (const description of descriptions) {
      expect({ description, length: description.length <= DESCRIPTION_CHARACTERS ? 'fits' : description.length })
        .toEqual({ description, length: 'fits' });
      // What the guide is about stands in the description's first sentence.
      expect(description).toMatch(/SafeOS/);
    }
  });

  it('writes a walk through steps as steps and an explanation as parts, each with what the app cannot do and its questions', () => {
    for (const guide of GUIDES) {
      const at = guide.slug;
      if (guide.kind === 'HowTo') {
        expect({ at, steps: (guide.steps ?? []).length >= 4, heading: /^How to /.test(guide.stepsTitle ?? '') }).toEqual({ at, steps: true, heading: true });
      } else {
        expect({ at, parts: (guide.parts ?? []).length >= 3, steps: guide.steps }).toEqual({ at, parts: true, steps: undefined });
      }
      expect({ at, limits: guide.limits.length >= 3, questions: guide.questions.length >= 3, more: guide.more.length >= 3 })
        .toEqual({ at, limits: true, questions: true, more: true });
      expect({ at, faq: guide.more.some((link) => link.href === '/faq/') }).toEqual({ at, faq: true });
      // A part's fragment is its own on the page.
      const ids = (guide.parts ?? []).map(({ id }) => id);
      expect({ at, ids: ids.filter((id, index) => ids.indexOf(id) !== index) }).toEqual({ at, ids: [] });
    }
  });

  it('says nothing the app does not do: no score word beside a sighting, no price, and no part the app has dropped', () => {
    for (const guide of GUIDES) {
      const text = allWords(guide);
      const found = text.match(/\b(detected|identified|recogni[sz]ed|match(?:es|ed|ing)?|confidence|intruders?|threats?|tracks?|tracking)\b|\d\s?%|[$€£]\s?\d|\b(?:USD|dollars?)\b/gi) ?? [];
      expect({ guide: guide.slug, found }).toEqual({ guide: guide.slug, found: [] });
      // The parts of the old page that described what the app does not have.
      const dropped = text.match(/session timer|re-arm|24 hours|Security mode|filter sightings by size|size categor|upload custom (?:images|audio)/gi) ?? [];
      expect({ guide: guide.slug, dropped }).toEqual({ guide: guide.slug, dropped: [] });
    }
  });

  it('keeps the statement of what SafeOS adds wherever a guide names a baby, a child or an elderly person', () => {
    const named = GUIDES.filter((guide) => /\b(bab(y|ies)|child(ren)?|elderly|crib)\b/i.test(allWords(guide)));
    expect(named.map(({ slug }) => slug)).toEqual(expect.arrayContaining(['first-watch', 'nap-mode', 'low-cost-phone']));
    for (const guide of named) {
      const limits = guide.limits.map(plainGuideWords).join('\n');
      expect({ guide: guide.slug, adds: /SafeOS adds an alert\. It does not replace a person nearby\./.test(limits) })
        .toEqual({ guide: guide.slug, adds: true });
    }
    // A guide that names a baby carries the not-medical line under its lead.
    for (const guide of GUIDES.filter((each) => /\bbab(y|ies)\b/i.test(allWords(each)))) {
      expect({ guide: guide.slug, medical: guide.medical }).toEqual({ guide: guide.slug, medical: true });
    }
  });
});

describe('the three guides on low-cost devices say what is live and no more', () => {
  it('the lowest-cost setup names an older or low-cost Android phone, with no price, and what each way downloads', () => {
    const text = allWords(findGuide('low-cost-phone')!);
    expect(text).toMatch(/An older or low-cost Android phone/);
    expect(text).toMatch(/Motion and sound and Lost and Found download none\./);
    expect(text).toMatch(/People and Animals download one object-detection model of [\d.]+ MB/);
    expect(text).toMatch(/No phone was measured\./);
    expect(text).toMatch(/SafeOS keeps no screen awake/);
  });

  it('several phones each keep their own alerts, and no channel is claimed that sends them to one place', () => {
    const guide = findGuide('several-phones')!;
    const text = allWords(guide);
    expect(text).toMatch(/Every phone runs its own watch in its own browser, sounds its own alert and keeps its own History/);
    const onePlace = (guide.parts ?? []).find(({ id }) => id === 'alerts-in-one-place');
    expect(onePlace?.title).toBe('Can every phone send its alerts to one place?');
    const answer = (onePlace?.paragraphs ?? []).map(plainGuideWords).join(' ');
    expect(answer).toMatch(/^Not on safeos\.sh today\./);
    expect(answer).toMatch(/The browser sends no email or text and calls no one\./);
    expect(answer).toMatch(/So a server does not gather the phones’ alerts either\./);
    expect(text).not.toMatch(/sync(s|ed)? (between|across)|shared (dashboard|account)|sends? (its|their|every|all) alerts? to (your|one) phone/i);
  });

  it('describes the default comparison, the optional model, and Animals as its own way to watch', () => {
    const guide = findGuide('lost-and-found-no-model')!;
    const text = allWords(guide);
    expect(plainGuideWords(guide.lead)).toMatch(/^With its comparison switch off, Lost and Found needs no AI model\./);
    expect(text).toContain('Turn on Compare only cats, Compare only dogs or Leave people out on the Lost and Found watch to use the shared model. The switch starts off.');
    expect(text).toMatch(/Can it run together with Animals\?\nNot as one watch\./);
    // No guide says the two are combined.
    for (const each of GUIDES) expect({ guide: each.slug, combined: /\bcombin/i.test(allWords(each)) }).toEqual({ guide: each.slug, combined: false });
  });
});

describe.each(SLUGS)('the page of the guide "%s"', (slug) => {
  const guide = findGuide(slug)!;

  it('has its own title, description and canonical address', async () => {
    const metadata = await guideModule().generateMetadata({ params: Promise.resolve({ slug }) });
    expect(metadata.alternates?.canonical).toBe(guide.path);
    expect(metadata.description).toBe(guide.description);
    const title = typeof metadata.title === 'string' ? metadata.title : (metadata.title as { absolute: string }).absolute;
    expect(title).toBe(guide.title);
    expect(metadata.robots).toBeUndefined();
    expect((metadata.openGraph as { url?: string }).url).toBe(guide.path);
  });

  it('has one h1 with the answer first under it, the trail, and what the app cannot do', async () => {
    const page = await guidePage(slug);
    expect(Array.from(page.querySelectorAll('h1')).map(words)).toEqual([said(guide.h1)]);
    const lead = page.querySelector('h1 + p');
    expect(words(lead)).toBe(said(plainGuideWords(guide.lead)));
    expect(words(lead)).not.toMatch(/^(It|Point it)\b/);
    const trail = Array.from(page.querySelectorAll('nav[aria-label="Breadcrumb"] li')).map((crumb) => words(crumb).replace(/^› ?/, ''));
    expect(trail).toEqual(['Home', 'Guides', said(guide.name)]);
    expect(Array.from(page.querySelectorAll('nav[aria-label="Breadcrumb"] a')).map((link) => bare(link.getAttribute('href')))).toEqual(['/', '/guides']);
    expect(words(page.querySelector('#limits-title'))).toBe('What it cannot do');
    expect(page.querySelectorAll('#limits-title + ul > li')).toHaveLength(guide.limits.length);
    // Headings go h1, h2, h3 with no level skipped.
    const levels = Array.from(page.querySelectorAll('h1, h2, h3, h4')).map((heading) => Number(heading.tagName[1]));
    expect(levels.filter((level, at) => at > 0 && level > levels[at - 1] + 1)).toEqual([]);
  });

  it('carries its own structured data: a HowTo with its steps or an article, the trail and the publisher', async () => {
    const nodes = nodesOf(await guidePage(slug));
    const url = `${SITE}${guide.path}`;
    const main = nodes.find((node) => node['@id'] === `${url}#guide`);
    expect(main).toBeDefined();
    if (guide.kind === 'HowTo') {
      expect(typesOf(main!)).toEqual(['HowTo']);
      const steps = main!.step as { '@type': string; position: number; name: string; text: string; url: string }[];
      expect(steps.map((step) => [step['@type'], step.position, step.name])).toEqual(
        guide.steps!.map((step, index) => ['HowToStep', index + 1, plainGuideWords(step.head)]),
      );
      expect(steps.every((step) => step.text.length > 0 && step.url.startsWith(`${url}#step-`))).toBe(true);
    } else {
      expect(typesOf(main!)).toEqual(['TechArticle', 'Article']);
      expect(main!.articleSection).toEqual(guide.parts!.map((part) => part.title));
    }
    expect({ name: main!.name, description: main!.description, url: main!.url, page: main!.mainEntityOfPage })
      .toEqual({ name: guide.h1, description: guide.description, url, page: url });
    expect(String(main!.dateModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(String(main!.image)).toMatch(/^https:\/\/safeos\.sh\/.+\.jpg$/);
    const byId = new Map(nodes.map((node) => [node['@id'] as string, node]));
    expect([byId.get((main!.author as { '@id': string })['@id'])?.name, byId.get((main!.publisher as { '@id': string })['@id'])?.name]).toEqual(['Frame', 'Frame']);
    const crumbs = nodes.find((node) => typesOf(node).includes('BreadcrumbList'))?.itemListElement as { position: number; name: string; item: string }[];
    expect(crumbs.map((crumb) => [crumb.position, crumb.name, crumb.item])).toEqual([
      [1, 'Home', `${SITE}/`],
      [2, 'Guides', `${SITE}/guides/`],
      [3, guide.name, url],
    ]);
  });

  it('gives each step an address of its own, and closes on the contact line and the start call', async () => {
    const page = await guidePage(slug);
    if (guide.steps) {
      expect(words(page.querySelector('#steps-title'))).toBe(said(guide.stepsTitle!));
      expect(Array.from(page.querySelectorAll('ol.home-steps > li')).map((step) => step.id)).toEqual(guide.steps.map((_, index) => `step-${index + 1}`));
    } else {
      expect(page.querySelector('ol.home-steps')).toBeNull();
    }
    for (const part of guide.parts ?? []) expect([part.id, words(page.getElementById(part.id))]).toEqual([part.id, said(part.title)]);
    const line = page.querySelector('main [data-contact-line]');
    expect(words(line)).toContain(`Write to ${CONTACT_EMAIL}. ${CONTACT_PROMISE}`);
    expect(words(line)).toContain(CONTACT_INCLUDE);
    expect(Array.from(line?.querySelectorAll('a') ?? []).map((link) => bare(link.getAttribute('href')))).toEqual([`mailto:${CONTACT_EMAIL}`]);
    expect(words(page.querySelector('.home-closing a'))).toBe('Start setup');
    // The questions and the links to read more.
    expect(Array.from(page.querySelectorAll('[aria-labelledby="questions-title"] h3')).map(words)).toEqual(guide.questions.map(({ question }) => said(question)));
    expect(Array.from(page.querySelectorAll('[aria-labelledby="more-title"] a')).map((link) => bare(link.getAttribute('href'))))
      .toEqual(guide.more.map((link) => bare(link.href)));
    // A link row is a flex row: its words stand in one span, so the spaces
    // around a kept "SafeOS" are not dropped between flex items.
    for (const link of Array.from(page.querySelectorAll('[aria-labelledby="more-title"] a.link-row'))) {
      expect([link.getAttribute('href'), link.childNodes.length, (link.firstChild as Element | null)?.tagName]).toEqual([link.getAttribute('href'), 1, 'SPAN']);
    }
  });

  it('keeps the name SafeOS as it is in a translated page, and the not-medical line where the guide names a baby', async () => {
    const page = await guidePage(slug);
    const MEDICAL = 'SafeOS is not a medical device:';
    const loose: string[] = [];
    const walker = page.createTreeWalker(page.body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      if (node.parentElement?.closest('script, style')) continue;
      if (/SafeOS/.test(text) && !text.trim().startsWith(MEDICAL) && !node.parentElement?.closest('[translate="no"]')) loose.push(text);
    }
    expect(loose).toEqual([]);
    expect(words(page.body).includes(MEDICAL)).toBe(!!guide.medical || /Does it monitor breathing/.test(allWords(guide)));
  });
});

describe('/guides/', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const index = () => served(renderToStaticMarkup(React.createElement(require('@/app/guides/page').default as () => React.ReactElement)));

  it('lists and links every guide once, in its group, and holds no guide\'s steps', () => {
    const page = index();
    expect(Array.from(page.querySelectorAll('h1')).map(words)).toEqual([GUIDES_PAGE.h1]);
    expect(Array.from(page.querySelectorAll('main h2')).map(words)).toEqual([...GUIDE_GROUPS]);
    const cards = Array.from(page.querySelectorAll('[data-guide]'));
    expect(cards.map((card) => [card.getAttribute('data-guide'), words(card.querySelector('h3 a')), bare(card.querySelector('h3 a')?.getAttribute('href'))]))
      .toEqual(GUIDE_GROUPS.flatMap((group) => GUIDES.filter((guide) => guide.group === group)).map((guide) => [guide.slug, said(guide.name), bare(guide.path)]));
    expect(cards).toHaveLength(GUIDES.length);
    expect(page.querySelector('ol.home-steps')).toBeNull();
    // It names a baby's nap, so it carries the not-medical line.
    expect(words(page.body)).toContain('SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS.');
    expect(words(page.querySelector('main [data-contact-line]'))).toContain(CONTACT_PROMISE);
  });

  it('has its own metadata, and structured data that lists every guide\'s address', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { metadata } = require('@/app/guides/page') as { metadata: Metadata };
    expect(metadata.alternates?.canonical).toBe('/guides/');
    expect(metadata.description).toBe(GUIDES_PAGE.description);
    const nodes = nodesOf(index());
    const list = nodes.find((node) => typesOf(node).includes('ItemList'));
    expect(list?.numberOfItems).toBe(GUIDES.length);
    expect((list?.itemListElement as { url: string }[]).map((item) => item.url)).toEqual(GUIDES.map((guide) => `${SITE}${guide.path}`));
    const crumbs = nodes.find((node) => typesOf(node).includes('BreadcrumbList'))?.itemListElement as { name: string; item: string }[];
    expect(crumbs.map((crumb) => [crumb.name, crumb.item])).toEqual([['Home', `${SITE}/`], ['Guides', `${SITE}/guides/`]]);
  });

  it('builds a page for every guide and for no other address', () => {
    const page = guideModule();
    expect(page.dynamicParams).toBe(false);
    expect(page.generateStaticParams().map(({ slug }) => slug)).toEqual(SLUGS);
  });

  it('is read in the browser for word size and contrast with every guide and /contact/, each held to its structured data', () => {
    // scripts/article-checks.mjs cannot import the registry, so its list is
    // written out; this keeps it in step: a new guide is measured too.
    const script = readFileSync(path.resolve(__dirname, '..', 'scripts', 'article-checks.mjs'), 'utf8');
    const listed = Array.from(script.matchAll(/\{ path: '(\/(?:guides|contact)\/[^']*)', type: '([^']+)' \}/g)).map(([, page, type]) => [page, type]);
    expect(listed).toEqual([
      [GUIDES_PATH, 'ItemList'],
      ...GUIDES.map((guide) => [guide.path, guide.kind]),
      [CONTACT_PATH, 'ContactPage'],
    ]);
  });
});

describe('the FAQ', () => {
  const entry = (question: string) => FAQ_ITEMS.find((item) => item.question === question);
  const linked = (question: string) => (entry(question)?.answer ?? []).flatMap((part) => (typeof part === 'string' ? [] : [part.href]));

  it.each([
    ['What is the cheapest device that runs SafeOS?', GUIDE_PAGE.lowCostPhone],
    ['Can I use several phones at once?', GUIDE_PAGE.severalPhones],
    ['Does Lost and Found need an AI model?', GUIDE_PAGE.lostAndFoundNoModel],
    ['How do I get help or send feedback?', CONTACT_PATH],
  ])('answers "%s" and links %s', (question, href) => {
    expect({ question, asked: entry(question) !== undefined }).toEqual({ question, asked: true });
    expect(linked(question)).toContain(href);
    const text = answerText(entry(question)!);
    expect(text).not.toMatch(/[$€£]\s?\d|\b(?:USD|dollars?)\b|\bcombin/i);
  });

  it('names an older or low-cost Android phone with no price, says no channel gathers several phones\' alerts, and that Lost and Found downloads nothing', () => {
    expect(answerText(entry('What is the cheapest device that runs SafeOS?')!)).toMatch(/^An older or low-cost Android phone/);
    expect(answerText(entry('Can I use several phones at once?')!)).toMatch(/No channel sends every phone’s alerts to one place today\./);
    expect(answerText(entry('Does Lost and Found need an AI model?')!)).toMatch(/^No\. .*it downloads nothing/);
    expect(answerText(entry('How do I get help or send feedback?')!)).toContain(`${CONTACT_EMAIL}`);
    expect(answerText(entry('How do I get help or send feedback?')!)).toContain(CONTACT_PROMISE);
  });
});

describe('/contact/', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const contact = () => served(renderToStaticMarkup(React.createElement(require('@/app/contact/page').default as () => React.ReactElement)));

  it('gives the team\'s address as a mailto link, says every message is read and answered, and what to put in one', () => {
    const page = contact();
    expect(Array.from(page.querySelectorAll('h1')).map(words)).toEqual(['Contact the SafeOS team']);
    const lead = page.querySelector('h1 + p');
    expect(words(lead)).toContain(`Write to ${CONTACT_EMAIL}`);
    expect(words(lead)).toContain(CONTACT_PROMISE);
    expect(CONTACT_PROMISE).toBe('We read and answer every message.');
    const mail = Array.from(page.querySelectorAll(`a[href="mailto:${CONTACT_EMAIL}"]`));
    expect(mail.length).toBeGreaterThanOrEqual(2);
    const include = Array.from(page.querySelectorAll('#what-to-include ~ ul > li')).map(words).join(' ');
    for (const part of [/device/i, /browser/i, /what you saw/i, /screenshot/i]) expect(include).toMatch(part);
    expect(page.querySelector(`a[href="${ISSUES_URL}"]`)).not.toBeNull();
    expect(ISSUES_URL).toBe('https://github.com/framerslab/safeos/issues');
    // No answer time is promised.
    expect(words(page.body)).not.toMatch(/within \d|\b\d+ (hours?|days?|minutes?)\b|\bquickly\b|\bimmediately\b/i);
  });

  it('has its own metadata and ContactPage structured data with the team\'s address', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { metadata } = require('@/app/contact/page') as { metadata: Metadata };
    expect(metadata.alternates?.canonical).toBe('/contact/');
    expect(String(metadata.description).length).toBeLessThanOrEqual(DESCRIPTION_CHARACTERS);
    expect(metadata.robots).toBeUndefined();
    const nodes = nodesOf(contact());
    const page = nodes.find((node) => typesOf(node).includes('ContactPage'));
    expect(page?.url).toBe(`${SITE}/contact/`);
    const frame = nodes.find((node) => typesOf(node).includes('Organization'));
    expect(frame?.['@id']).toBe((page?.mainEntity as { '@id': string })['@id']);
    expect((frame?.contactPoint as { email: string; url: string }).email).toBe(CONTACT_EMAIL);
    const crumbs = nodes.find((node) => typesOf(node).includes('BreadcrumbList'))?.itemListElement as { name: string; item: string }[];
    expect(crumbs.map((crumb) => [crumb.name, crumb.item])).toEqual([['Home', `${SITE}/`], ['Contact', `${SITE}/contact/`]]);
  });
});

describe('the contact line', () => {
  const line = (page: Document) => page.querySelector('[data-contact-line]');
  const reads = (page: Document) => {
    expect(words(line(page))).toContain(`Write to ${CONTACT_EMAIL}. ${CONTACT_PROMISE}`);
    expect(line(page)?.querySelector(`a[href="mailto:${CONTACT_EMAIL}"]`)).not.toBeNull();
  };

  it('closes the home page', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { HomeClosing } = require('@/components/home/HomeSections');
    const page = served(renderToStaticMarkup(<HomeClosing />));
    reads(page);
    // It stands after the closing block's own words and key, which keep theirs.
    expect(Array.from(page.querySelectorAll('.home-closing [data-contact-line]'))).toHaveLength(0);
    expect(page.querySelector('.home-closing ~ .home-contact [data-contact-line]')).not.toBeNull();
  });

  it('closes the FAQ', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const FaqPage = require('@/app/faq/page').default as () => React.ReactElement;
    reads(served(renderToStaticMarkup(<FaqPage />)));
  });

  it('closes Help', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const HelpPage = require('@/app/help/page').default as () => React.ReactElement;
    const page = served(renderToStaticMarkup(<HelpPage />));
    reads(page);
    // Help links the guides, each on its own page.
    const guides = Array.from(page.querySelectorAll('a[href^="/guides"]')).map((link) => bare(link.getAttribute('href')));
    expect(guides).toEqual(expect.arrayContaining(['/guides', bare(GUIDE_PAGE.firstWatch), bare(GUIDE_PAGE.lowCostPhone), bare(GUIDE_PAGE.severalPhones)]));
  });
});

describe('the pages that run in the browser link a guide without the registry', () => {
  const SRC = path.resolve(__dirname, '..', 'src');
  // The header and the footer are on every public page, and Help and the FAQ
  // are client pages: each takes a guide's address from lib/guide-paths, so
  // the registry's words and its imports (the settings store among them) stay
  // out of their scripts. The use pages' words do too, which also keeps
  // lib/use-words and lib/guides from importing each other.
  it.each([
    'components/visitor/VisitorHeader.tsx',
    'components/visitor/VisitorFooter.tsx',
    'app/help/page.tsx',
    'app/faq/page.tsx',
    'app/faq/questions.ts',
    'lib/use-words.ts',
  ])('%s', (file) => {
    const code = readFileSync(path.join(SRC, file), 'utf8');
    expect(code).not.toMatch(/from\s+['"](?:@\/lib\/|(?:\.\.?\/)+(?:lib\/)?)guides['"]/);
  });

  it('every address in lib/guide-paths is a guide in the registry, and the registry re-exports them', () => {
    expect(Object.values(guidePaths.GUIDE_PAGE).sort()).toEqual(GUIDES.map(({ path: address }) => address).sort());
    expect(guidePaths.GUIDES_PATH).toBe(GUIDES_PATH);
    expect(guidePaths.GUIDE_PAGE).toBe(GUIDE_PAGE);
  });
});
