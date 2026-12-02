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

export const SITE_NAME = 'SafeOS Guardian';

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

/** The first paragraph under the H1: the camera, the browser, the limit beside the claim and the other jobs. */
export const HOME_LEAD =
  'The phone becomes a free camera in your browser and sounds its alert on a possible sighting. It also watches for people, animals, motion and loud sound.';

/** The meta description, and the structured data's description, byte for byte. */
export const HOME_DESCRIPTION =
  'Turn an old phone, laptop or webcam into a free camera that compares what it sees with photos of your lost pet and shows a possible sighting. '
  + `SafeOS Guardian also alerts you to motion, loud sound, people and ${COCO_ANIMAL_CLASSES.length} kinds of animal, and its open-source computer vision runs in your browser.`;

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
  /** The page title; " | SafeOS Guardian" is added after it. */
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
  const socialTitle = `${title} | ${SITE_NAME}`;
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
    // so it carries the whole title itself.
    title: pagePath === '/' ? { absolute: socialTitle } : title,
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
