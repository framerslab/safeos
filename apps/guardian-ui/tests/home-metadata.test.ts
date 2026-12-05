/** @jest-environment node */
/**
 * What a search result and a shared link show of the home page
 *
 * The title, the description, the canonical address and the cards come from
 * the one owner of titles and cards, lib/page-metadata, which the home page
 * calls as the other public pages do. The card picture is the JPEG saved
 * from the real capture when that file exists. The structured data says what
 * the page says, the web app manifest describes the same app, and the sitemap
 * gives the home page the day its own files last changed.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HomePage, { metadata } from '@/app/page';
import sitemap from '@/app/sitemap';
import { metadata as faqMetadata } from '@/app/faq/layout';
import { CARD_ALT, HOME_DESCRIPTION, HOME_FULL_TITLE, HOME_TITLE, pageMetadata, socialImage } from '@/lib/page-metadata';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import { MAX_PET_PHOTOS, MIN_PET_PHOTOS } from '@/lib/pet-photo-limits';
import { STILLNESS_ALERT_MAX_MINUTES, STILLNESS_ALERT_MIN_MINUTES } from '@/lib/stillness-bounds';
import { ORGANIZATION as ARTICLE_ORGANIZATION } from '@/lib/article-structured-data';
import { HOME_LAST_CHANGED, PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import appPackage from '../package.json';
import { served, words } from './helpers/served-html';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const APP_ROOT = path.resolve(__dirname, '..');
const page = served(renderToStaticMarkup(React.createElement(HomePage)));
const blocks = Array.from(page.querySelectorAll('script[type="application/ld+json"]')).map(
  (script) => JSON.parse(script.textContent || '{}') as Record<string, unknown>
);

// The words a search result shows. The title leads with what people type
// (free, the three capabilities and "camera") and gives the site's name last;
// the H1 says something else, the trait no other camera app offers.
const TITLE = 'Free motion, people and animal detection camera from an old phone or webcam | SafeOS Guardian';
const HEADLINE = 'Open a web page on an old phone and it watches for your lost pet';
const DESCRIPTION =
  'Turn an old phone or webcam into a free camera that shows a possible sighting of your lost pet and names 10 kinds of animal, from cats at a food bowl to birds. '
  + 'SafeOS Guardian also alerts you to motion, loud sound and people, and its open-source computer vision runs in your browser.';

describe('the search result', () => {
  it('titles the page with what it detects and where, then the site\'s name after a pipe', () => {
    expect(HOME_FULL_TITLE).toBe(TITLE);
    expect(HOME_FULL_TITLE).toHaveLength(93);
    // The home page sits beside the root layout, where its template does not apply.
    expect(metadata.title).toEqual({ absolute: TITLE });
    // A cut search result still shows "free", the three capabilities and "camera".
    expect(TITLE.slice(0, 60)).toBe('Free motion, people and animal detection camera from an old ');
    // The name stands once, last, after a pipe, and no other word repeats.
    expect(TITLE.endsWith(' | SafeOS Guardian')).toBe(true);
    expect(TITLE.split('SafeOS Guardian')).toHaveLength(2);
    const titleWords = HOME_TITLE.toLowerCase().split(/[\s,]+/);
    expect(new Set(titleWords).size).toBe(titleWords.length);
    // A page below the root keeps its own title, and the layout's template adds the suffix.
    expect(faqMetadata.title).toBe('FAQ: alerts, privacy, offline and the code');
  });

  it('gives the H1 its own words, about the lost pet and the old phone, not the title\'s', () => {
    expect(words(page.querySelector('h1'))).toBe(HEADLINE);
    expect(words(page.querySelector('h1'))).not.toBe(HOME_TITLE);
    expect(page.querySelectorAll('h1')).toHaveLength(1);
  });

  it('describes the page in two sentences of 283 characters, the first whole in 159', () => {
    expect(metadata.description).toBe(DESCRIPTION);
    expect(HOME_DESCRIPTION).toHaveLength(283);
    const [first] = HOME_DESCRIPTION.split(/(?<=\.) /);
    expect(first).toHaveLength(159);
    // The jobs a visitor searches for: a possible sighting, the kinds of animal and the food bowl.
    for (const words of ['possible sighting', 'kinds of animal', 'food bowl']) expect([words, HOME_DESCRIPTION.includes(words)]).toEqual([words, true]);
    // The count of animals is the detector's own.
    expect(HOME_DESCRIPTION).toContain(`${COCO_ANIMAL_CLASSES.length} kinds of animal`);
  });

  it('gives https://safeos.sh/ as the canonical address and no keywords', () => {
    expect(metadata.alternates).toEqual({ canonical: '/' });
    expect(metadata.keywords).toBeUndefined();
    const layout = fs.readFileSync(path.join(APP_ROOT, 'src', 'app', 'layout.tsx'), 'utf8');
    expect(layout).toContain("metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://safeos.sh')");
    expect(layout).not.toMatch(/keywords/);
    // The layout's defaults are the helper's own values, not a second copy.
    expect(layout).toContain('default: HOME_FULL_TITLE');
    expect(layout).toContain('description: HOME_DESCRIPTION');
  });

  it('leads with no absence claim, no health word, no "AI" and no word that claims to know what it sees', () => {
    for (const text of [HOME_FULL_TITLE, HOME_DESCRIPTION, CARD_ALT, words(page.querySelector('h1'))]) {
      expect(text).not.toMatch(/\bAI\b|no account|nothing|never|private|medical|baby|breath/i);
      expect(text).not.toMatch(/identif|recogni|\bmatch|\bfinds\b|\btrack|\bsmart\b|security|intruder|threat|confidence|deep learning|%/i);
    }
  });
});

describe('the shared-link card', () => {
  it('is the JPEG saved from the real capture when that file exists, for the Open Graph and the X card alike', () => {
    const withCard = fs.mkdtempSync(path.join(os.tmpdir(), 'safeos-card-'));
    fs.mkdirSync(path.join(withCard, 'home'));
    fs.writeFileSync(path.join(withCard, 'home', 'card.jpg'), 'card');
    expect(socialImage(withCard)).toEqual({
      url: '/home/card.jpg',
      width: 1200,
      height: 630,
      alt: 'SafeOS Guardian watching a recorded clip of a kitten, beside the words Open a web page on an old phone and it watches for your lost pet.',
      type: 'image/jpeg',
    });
    fs.rmSync(withCard, { recursive: true, force: true });
  });

  it('leaves the title and the description in place, with the earlier card, when the JPEG is missing', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'safeos-no-card-'));
    expect(socialImage(empty).url).toBe('/og-image.svg');
    expect(fs.existsSync(path.join(APP_ROOT, 'public', 'og-image.svg'))).toBe(true);
    fs.rmSync(empty, { recursive: true, force: true });
  });

  it('is committed, and the home page and every other public page show it', () => {
    expect(fs.existsSync(path.join(APP_ROOT, 'public', 'home', 'card.jpg'))).toBe(true);
    const cards = (meta: typeof metadata) => {
      const openGraph = meta.openGraph as unknown as { images: { url: string; alt: string; type: string }[]; title: string; description: string };
      const twitter = meta.twitter as unknown as { images: { url: string; alt: string }[]; title: string; card: string };
      return { openGraph, twitter };
    };
    for (const meta of [metadata, faqMetadata, pageMetadata({ title: 'About', description: 'About SafeOS.', path: '/about/' })]) {
      const { openGraph, twitter } = cards(meta);
      expect(openGraph.images).toEqual([{ url: '/home/card.jpg', width: 1200, height: 630, alt: CARD_ALT, type: 'image/jpeg' }]);
      expect(twitter.images).toEqual([{ url: '/home/card.jpg', alt: CARD_ALT }]);
      expect(twitter.card).toBe('summary_large_image');
    }
    const home = cards(metadata);
    expect(home.openGraph.title).toBe(HOME_FULL_TITLE);
    expect(home.openGraph.description).toBe(HOME_DESCRIPTION);
    expect(home.twitter.title).toBe(HOME_FULL_TITLE);
  });
});

describe('structured data', () => {
  const application = blocks.find((block) => block['@type'] === 'WebApplication') || {};
  const organization = blocks.find((block) => block['@type'] === 'Organization') || {};

  it('is one WebApplication block, one SoftwareSourceCode block, one Organization block and one WebSite block, with no rating, review or FAQ block', () => {
    expect(blocks.map((block) => block['@type']).sort()).toEqual(['Organization', 'SoftwareSourceCode', 'WebApplication', 'WebSite']);
    const everything = JSON.stringify(blocks);
    expect(everything).not.toMatch(/SecurityApplication|BabyMonitor|aggregateRating|"review"|FAQPage|\bAI\b|COCO-SSD/);
  });

  it('says what the page says: the name, the description, a price of 0, the MIT licence and built features', () => {
    expect(application.name).toBe('SafeOS Guardian');
    expect(application.description).toBe(HOME_DESCRIPTION);
    expect(application.applicationCategory).toBe('UtilitiesApplication');
    expect(application.offers).toMatchObject({ price: '0', priceCurrency: 'USD' });
    expect(application.license).toBe('https://github.com/framerslab/safeos/blob/master/LICENSE');
    expect(application.url).toBe('https://safeos.sh/');
  });

  it('names Frame as the author and publisher, and the source code with its repository and licence', () => {
    const frame = { '@id': 'https://frame.dev/#organization' };
    expect(organization['@id']).toBe(frame['@id']);
    expect({ author: application.author, publisher: application.publisher }).toEqual({ author: frame, publisher: frame });
    const code = blocks.find((block) => block['@type'] === 'SoftwareSourceCode') || {};
    expect(application.isBasedOn).toEqual({ '@id': code['@id'] });
    expect(code).toEqual({
      '@context': 'https://schema.org',
      '@type': 'SoftwareSourceCode',
      '@id': 'https://safeos.sh/#code',
      name: 'SafeOS',
      codeRepository: 'https://github.com/framerslab/safeos',
      license: application.license,
      programmingLanguage: 'TypeScript',
      author: frame,
    });
  });

  it('lists the seven things the page shows, Lost and Found first as in the description, with counts read from the code', () => {
    const animals = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(COCO_ANIMAL_CLASSES);
    expect(application.featureList).toEqual([
      `Lost and Found: possible sightings of a lost pet, from comparing the camera’s picture with ${MIN_PET_PHOTOS} to ${MAX_PET_PHOTOS} of your photos by colour and shape`,
      'Motion and loud-sound alerts from the camera and microphone of a phone, tablet or laptop, or a USB webcam',
      `Stillness alerts after a time you set, from ${STILLNESS_ALERT_MIN_MINUTES} to ${STILLNESS_ALERT_MAX_MINUTES} minutes`,
      'People: an alert when someone comes into view, from an object-detection model that runs in the browser',
      `Animals: names ${COCO_ANIMAL_CLASSES.length} kinds of animal (${animals}) and keeps one entry a visit`,
      'An alert sound, a notification if the browser allows it and a History entry on the device that watches',
      'Motion and sound and Lost and Found with no connection once the browser has saved the app; People and Animals once their model is saved',
    ]);
    for (const line of application.featureList as string[]) {
      expect(line).not.toMatch(/identif|recogni|\bfinds\b|\bmatch|security|any object/i);
    }
  });

  it('asks for what setup asks for: a camera, with a microphone for sound alerts only', () => {
    // Setup tries again without the microphone when a device has none, and
    // the monitor watches with the camera alone.
    expect(fs.readFileSync(path.join(APP_ROOT, 'src', 'lib', 'setup-camera.ts'), 'utf8')).toContain('cameraConstraints(deviceId, false)');
    expect(application.browserRequirements).toBe('Requires JavaScript and a camera; a microphone adds sound alerts');
  });

  it('reads the version from the app\'s package file and the day of the last change from the page\'s own constant', () => {
    expect(application.softwareVersion).toBe(appPackage.version);
    expect(application.dateModified).toBe(HOME_LAST_CHANGED);
  });

  it('names the site as its titles do, with a WebSite block at the home page', () => {
    // Google reads the site's name from WebSite data on the home page
    // (https://developers.google.com/search/docs/appearance/site-names).
    const site = blocks.find((block) => block['@type'] === 'WebSite') || {};
    expect(site).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': 'https://safeos.sh/#website',
      name: 'SafeOS Guardian',
      alternateName: 'SafeOS',
      url: 'https://safeos.sh/',
      publisher: { '@id': 'https://frame.dev/#organization' },
    });
  });

  it('names Frame with the addresses the footer links to', () => {
    expect(organization.name).toBe('Frame');
    expect(organization.url).toBe('https://frame.dev');
    expect(organization.sameAs).toEqual([
      'https://github.com/framerslab/safeos',
      'https://www.linkedin.com/company/framerslab',
      'https://twitter.com/framerslab',
      'https://github.com/framerslab',
      'https://wilds.ai/discord',
      'https://agentos.sh',
      'https://paracosm.agentos.sh',
    ]);
    // An article page names the same organisation with the same addresses.
    expect(ARTICLE_ORGANIZATION.sameAs).toEqual(organization.sameAs);
  });
});

describe('the install entry and the sitemap', () => {
  it('describes the app in the manifest with the dark page colour and no health category', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'public', 'manifest.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest.name).toBe('SafeOS Guardian');
    expect(manifest.description).toBe('Motion, sound, people, animal and lost-pet alerts that run in your browser. By Frame.');
    expect(manifest.categories).toEqual(['utilities', 'lifestyle']);
    expect(manifest.background_color).toBe('#0b131b');
    expect(manifest.theme_color).toBe('#0b131b');
  });

  it('lists the home page with the day its own files last changed, not the day of the build', () => {
    expect(HOME_LAST_CHANGED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(PAGE_LAST_CHANGED['/']).toBe(HOME_LAST_CHANGED);
    const entries = sitemap();
    const home = entries.find((entry) => entry.url === 'https://safeos.sh/');
    expect(home?.lastModified).toEqual(new Date(`${HOME_LAST_CHANGED}T00:00:00Z`));
    // Every other page gives its own recorded day too, never the day of the build.
    const faq = entries.find((entry) => entry.url === 'https://safeos.sh/faq/');
    expect(faq?.lastModified).toEqual(new Date(`${PAGE_LAST_CHANGED['/faq']}T00:00:00Z`));
  });

  it('keeps /donate a forward to About, out of the sitemap and the navigation', () => {
    expect(sitemap().map((entry) => entry.url).filter((url) => /\/donate\b/.test(url))).toEqual([]);
    for (const file of [['src', 'components', 'visitor', 'VisitorHeader.tsx'], ['src', 'components', 'visitor', 'VisitorFooter.tsx'], ['src', 'app', 'page.tsx']]) {
      expect(fs.readFileSync(path.join(APP_ROOT, ...file), 'utf8')).not.toMatch(/\/donate\b/);
    }
    expect(fs.existsSync(path.join(APP_ROOT, 'src', 'components', 'Forward.tsx'))).toBe(true);
    expect(fs.readFileSync(path.join(APP_ROOT, 'src', 'app', 'donate', 'page.tsx'), 'utf8')).toMatch(/<Forward[\s\S]*to="\/about\/"/);
  });
});
