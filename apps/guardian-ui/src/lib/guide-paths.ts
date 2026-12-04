/**
 * Where the guides are
 *
 * The guides' addresses and the index's name, apart from the guides' words in
 * lib/guides, so the header, the footer, Help and the FAQ (pages that run in
 * the browser) link a guide without taking the whole registry, and its
 * imports, into every page's script. lib/guides re-exports all of it.
 *
 * @module lib/guide-paths
 */

export type GuideSlug =
  | 'first-watch'
  | 'nap-mode'
  | 'pet-alerts'
  | 'people-in-view'
  | 'lost-and-found-photos'
  | 'wildlife-alerts'
  | 'your-data'
  | 'fewer-false-alerts'
  | 'low-cost-phone'
  | 'several-phones'
  | 'lost-and-found-no-model';

/** The page that lists the guides, and its name in the header, the footer and the trails. */
export const GUIDES_PATH = '/guides/';
export const GUIDES_TITLE = 'Guides';

/** Where a guide's page is: the one place the address is put together. */
export const guidePath = (slug: GuideSlug) => `${GUIDES_PATH}${slug}/`;

/** Each guide's page by a name for code, for a link from the FAQ, Help or a use page. */
export const GUIDE_PAGE = {
  firstWatch: guidePath('first-watch'),
  napMode: guidePath('nap-mode'),
  petAlerts: guidePath('pet-alerts'),
  peopleInView: guidePath('people-in-view'),
  lostAndFoundPhotos: guidePath('lost-and-found-photos'),
  wildlifeAlerts: guidePath('wildlife-alerts'),
  yourData: guidePath('your-data'),
  fewerFalseAlerts: guidePath('fewer-false-alerts'),
  lowCostPhone: guidePath('low-cost-phone'),
  severalPhones: guidePath('several-phones'),
  lostAndFoundNoModel: guidePath('lost-and-found-no-model'),
} as const;
