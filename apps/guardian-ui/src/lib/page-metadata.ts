/**
 * Page metadata
 *
 * The one owner of every public page's title and cards, the home page's
 * included. One call gives a page its own title, description, canonical
 * address, Open Graph card and X card. Next.js replaces a parent's
 * `openGraph` and `twitter` objects rather than merging them, so a page that
 * sets only a title and description would share another page's card; this
 * helper sets every field from the page's own values and keeps the site's
 * card picture.
 *
 * The card picture is the JPEG the Pictures workflow saves from the real
 * capture of the monitor (public/home/card.jpg). Until that file is
 * committed, the SVG card stands in. A page with a picture of its own (each
 * use page, with a crop of its run's poster) names it, and its card shows
 * that picture instead.
 *
 * @module lib/page-metadata
 */

import fs from 'fs';
import path from 'path';
import type { Metadata } from 'next';
import { COCO_ANIMAL_CLASSES } from './animal-kinds';
import { USES_PATH, USE_PAGE } from './uses';

export const SITE_NAME = 'SafeOS Guardian';

/** The root layout's title pattern, and the one a layout below it passes on. */
export const TITLE_TEMPLATE = `%s | ${SITE_NAME}`;

/**
 * About the width a desktop search result shows of a title before it cuts
 * it. Google sets no length and cuts a title link to the device's width
 * (https://developers.google.com/search/docs/appearance/title-link); this is
 * a lint the public pages hold to, not Google's rule.
 */
export const TITLE_WIDTH_PX = 600;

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

/**
 * A title's width in pixels in Arial at 20 px, the font of a desktop result's
 * title link; a character outside the table counts as an "m".
 */
export function titleWidth(text: string): number {
  return Math.round(Array.from(text).reduce((sum, c) => sum + (ARIAL[c] ?? 833), 0) * 20 / 1000);
}

/**
 * The home page's title words. They lead with what people search for (free,
 * the three capabilities and "camera") and the devices, so a cut search result
 * still shows them; the site's name follows after a pipe, as on every other
 * public page.
 */
export const HOME_TITLE = 'Free motion, people and animal detection camera from an old phone or webcam';
export const HOME_FULL_TITLE = `${HOME_TITLE} | ${SITE_NAME}`;

/** The home page's H1, in words a person would say: open a web page on an old phone, and the phone does the watching. */
export const HOME_HEADLINE = 'Open a web page on an old phone and it watches for your lost pet';

/** A count as a word, for the lead: "seven". */
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/**
 * The first paragraph under the H1: the camera, the browser, the possible
 * sighting, and the kinds of animal the model names, three of them by name and
 * the rest as a count read from the detector's own list.
 */
export const HOME_LEAD =
  'The phone becomes a free camera in your browser. It sounds its alert on a possible sighting of your pet, and names cats, dogs, birds and '
  + `${COUNT_WORDS[COCO_ANIMAL_CLASSES.length - 3] ?? String(COCO_ANIMAL_CLASSES.length - 3)} other kinds of animal as they come into view.`;

/**
 * The jobs the first screen lists under the lead, each a link to its use's
 * page, in the words people use for them. The fourth goes to the list of
 * uses, where the room's uses (a nap, a pet while you are out, an elderly
 * parent) stand.
 */
export const HOME_JOBS: readonly { words: string; href: string; job: string }[] = [
  { words: 'A lost cat or dog coming back to the door', href: USE_PAGE.lostPet, job: 'lost_pet' },
  { words: 'Strays at the food bowl', href: USE_PAGE.feedingStation, job: 'strays' },
  { words: 'Birds at a feeder or in the yard', href: USE_PAGE.wildlife, job: 'yard' },
  { words: 'People, motion and sound in a room', href: USES_PATH, job: 'room' },
];

/** The meta description, and the structured data's description, byte for byte. */
export const HOME_DESCRIPTION =
  'Turn an old phone or webcam into a free camera that shows a possible sighting of your lost pet and names '
  + `${COCO_ANIMAL_CLASSES.length} kinds of animal, from cats at a food bowl to birds. `
  + 'SafeOS Guardian also alerts you to motion, loud sound and people, and its open-source computer vision runs in your browser.';

export const CARD_PATH = '/home/card.jpg';
/** The card draws the H1, so its text equivalent quotes it. */
export const CARD_ALT = `SafeOS Guardian watching a recorded clip of a kitten, beside the words ${HOME_HEADLINE}.`;

const SVG_CARD = {
  url: '/og-image.svg',
  width: 1200,
  height: 630,
  alt: 'SafeOS Guardian: free, open-source monitor that runs in your browser, by Frame',
  type: 'image/svg+xml',
};

const JPEG_CARD = {
  url: CARD_PATH,
  width: 1200,
  height: 630,
  alt: CARD_ALT,
  type: 'image/jpeg',
};

/** The card picture every public page shows: the JPEG when the file exists. */
export function socialImage(publicDir: string = path.join(process.cwd(), 'public')) {
  return fs.existsSync(path.join(publicDir, 'home', 'card.jpg')) ? JPEG_CARD : SVG_CARD;
}

export interface PageMetadataInput {
  /**
   * The page title. " | SafeOS Guardian" is added after it when the whole
   * still fits a search result's width; a longer title stands alone, since
   * the site's name shows in the result's own line and the card's site name.
   * The home page keeps the name after its title whatever the width.
   */
  title: string;
  description: string;
  /** The page's address with a trailing slash, for example `/about/`. */
  path: string;
  /** Asks search engines not to index the page. */
  noIndex?: boolean;
  /** `article` for a blog post. */
  type?: 'website' | 'article';
  publishedTime?: string;
  authors?: string[];
  keywords?: string[];
  /** The page's own card picture: a 1200 by 630 JPEG under public/, with no words in it. */
  image?: { url: string; alt: string };
}

export function pageMetadata({
  title,
  description,
  path: pagePath,
  noIndex = false,
  type = 'website',
  publishedTime,
  authors,
  keywords,
  image: ownImage,
}: PageMetadataInput): Metadata {
  const named = `${title} | ${SITE_NAME}`;
  const socialTitle = pagePath === '/' || titleWidth(named) <= TITLE_WIDTH_PX ? named : title;
  const image = ownImage ? { ...ownImage, width: 1200, height: 630, type: 'image/jpeg' } : socialImage();
  const card = {
    locale: 'en_US',
    siteName: SITE_NAME,
    url: pagePath,
    title: socialTitle,
    description,
    images: [image],
  };
  const openGraph: Metadata['openGraph'] =
    type === 'article' ? { ...card, type: 'article', publishedTime, authors } : { ...card, type: 'website' };
  return {
    // The root layout's template adds the suffix to every page below it. The
    // home page sits beside that layout, where the template does not apply,
    // so it carries the whole title itself, and a title too wide for the
    // suffix is set whole, so the template cannot add it.
    title: pagePath === '/' || socialTitle === title ? { absolute: socialTitle } : title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: pagePath },
    openGraph,
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [{ url: image.url, alt: image.alt }],
      creator: '@framerslab',
    },
    ...(noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}

export interface AppPageMetadataInput {
  /** The page's own name; " | SafeOS" is added after it. */
  name: string;
  description: string;
  /** The page's address with a trailing slash, for example `/history/`. */
  path: string;
}

/**
 * Metadata for one of the app's own pages. What such a page shows depends on
 * the device that opens it, so it asks search engines not to index it. Its
 * title is set whole: the root layout's pattern is for the pages a visitor
 * reads.
 */
export function appPageMetadata({ name, description, path: pagePath }: AppPageMetadataInput): Metadata {
  const title = `${name} | SafeOS`;
  const image = socialImage();
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: pagePath },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      siteName: SITE_NAME,
      url: pagePath,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{ url: image.url, alt: image.alt }],
      creator: '@framerslab',
    },
    robots: { index: false, follow: true },
  };
}
