/**
 * The blog's posts
 *
 * The one list of posts. The blog's index shows a card for each, the post page
 * renders each and builds its address, and the sitemap lists each. A post is
 * added here and in a content file of its own beside this one.
 *
 * @module app/blog/posts
 */

import type { PostEntry } from './parts';
import { post as objectDetection } from './object-detection-in-the-browser';
import { post as motionDetection } from './webcam-motion-detection-javascript';
import { post as imageSimilarity } from './image-similarity-by-colour-and-edges';
import { post as offline } from './how-a-pwa-works-offline';
import { post as selfHosted } from './self-hosted-camera-ai-ollama';
import { post as fakeCamera } from './playwright-fake-camera-ci';
import { post as howItWorks } from './how-safeos-guardian-works';

export type { PostEntry } from './parts';

/** Every post, newest first; posts of the same day in the order they are read. */
export const POSTS: PostEntry[] = [
  objectDetection,
  motionDetection,
  imageSimilarity,
  offline,
  selfHosted,
  fakeCamera,
  howItWorks,
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A post's day as YYYY-MM-DD, from the words it prints ("November 28, 2026"). */
export function postDay(post: Pick<PostEntry, 'date'>): string {
  const found = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(post.date);
  const month = found ? MONTHS.indexOf(found[1]) : -1;
  if (!found || month < 0) throw new Error(`A post's date reads "Month D, YYYY": ${post.date}`);
  return `${found[3]}-${String(month + 1).padStart(2, '0')}-${found[2].padStart(2, '0')}`;
}

/** The post at this address, or undefined. */
export function postBySlug(slug: string): PostEntry | undefined {
  return POSTS.find((post) => post.slug === slug);
}
