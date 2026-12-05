/**
 * The uses registry
 *
 * The six things people set SafeOS up for, each written here once: its
 * name, its page's address under /uses/, the way to watch it is for, its
 * call's words and the dashboard address the call opens, and the recorded
 * run its page plays. The footer's
 * Uses group, the home page's use cards, /uses/, the six use pages and the
 * sitemap read this list, so they cannot disagree. Each page's own words are
 * in lib/use-words, keyed by the slugs here.
 *
 * @module lib/uses
 */

import { startHref, type WayId } from './app-routes';
import type { SetupUse } from './setup-steps';
import type { RunId } from './home-runs';

export type UseSlug = 'baby-nap' | 'pet-out' | 'elderly-parent' | 'lost-pet' | 'feeding-station' | 'wildlife';

/** The runs recorded for a use's page alone, each keyed by its use's slug. */
export type UseRunId = Extract<UseSlug, 'feeding-station'>;

/** The line drawing beside a use's name. */
export type UseGlyphKind = 'crib' | 'paw' | 'armchair' | 'pin' | 'bowl' | 'bird';

export interface Use {
  slug: UseSlug;
  /** The use's name in the footer, on its card and in its page's trail. */
  name: string;
  /** Its page, with the closing slash. */
  path: string;
  /** The way to watch the use is for: its call names it, and the dashboard's Start watching uses it. */
  way: WayId;
  /** The call's words, the same on every device. */
  setupLabel: string;
  /** The dashboard, with the use's way named and, for Motion and sound, the answer its Start watching records (startHref). */
  startHref: string;
  glyph: UseGlyphKind;
  /** The recorded run its page plays, or null when it shows a capture of the page. */
  run: RunId | null;
}

/** The page that lists the uses, and its name in the header and the trails. */
export const USES_PATH = '/uses/';
export const USES_TITLE = 'Uses';

function entry(
  slug: UseSlug,
  name: string,
  way: WayId,
  answer: SetupUse | null,
  setupLabel: string,
  glyph: UseGlyphKind,
  run: RunId | null
): Use {
  return { slug, name, path: `${USES_PATH}${slug}/`, way, setupLabel, startHref: startHref(way, answer), glyph, run };
}

export const USES: readonly Use[] = [
  entry('baby-nap', 'A baby’s nap', 'monitor', 'baby', 'Set it up for a nap', 'crib', 'watching'),
  entry('pet-out', 'A pet while you are out', 'monitor', 'pet', 'Set it up for your pet', 'paw', 'watching'),
  entry('elderly-parent', 'An elderly parent', 'monitor', 'elderly', 'Set it up together', 'armchair', 'watching'),
  entry('lost-pet', 'A lost pet near home', 'lost-found', null, 'Set it up for a lost pet', 'pin', 'lost-found'),
  entry('feeding-station', 'Strays at a food bowl', 'wildlife', null, 'Set it up for a feeding station', 'bowl', 'feeding-station'),
  entry('wildlife', 'Backyard wildlife', 'wildlife', null, 'Set it up for wildlife', 'bird', null),
];

/** The use a slug names, or undefined. */
export function findUse(slug: string): Use | undefined {
  return USES.find((use) => use.slug === slug);
}

function pageOf(slug: UseSlug): string {
  const found = findUse(slug);
  if (!found) throw new Error(`No use ${slug} in the registry`);
  return found.path;
}

/**
 * Each use's page by a name for code, for a link from a post, the FAQ or How
 * it works. The link's words are the linking page's own and say what the
 * page is for, never the use's bare name.
 */
export const USE_PAGE = {
  babyNap: pageOf('baby-nap'),
  petOut: pageOf('pet-out'),
  elderlyParent: pageOf('elderly-parent'),
  lostPet: pageOf('lost-pet'),
  feedingStation: pageOf('feeding-station'),
  wildlife: pageOf('wildlife'),
} as const;
