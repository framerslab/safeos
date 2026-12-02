/**
 * The day each public page last changed
 *
 * The sitemap gives a page this day as its last change, and the page prints
 * the same day in its structured data. Every page the sitemap lists has an
 * entry: a page with none fails the sitemap's test. Change a page's entry in
 * the change that edits its words, its layout or its pictures.
 *
 * @module lib/page-last-changed
 */

import { USES, USES_PATH } from './uses';

/**
 * The day /uses/ or any use's page last changed. The use pages are listed
 * from the uses registry, so they share one day: change it with any of them,
 * to the UTC day of the commit (tests/sitemap-articles.test.ts reads the
 * history).
 */
export const USES_LAST_CHANGED = '2026-12-01';

export const PAGE_LAST_CHANGED: Record<string, string> = {
  ...Object.fromEntries([USES_PATH, ...USES.map(({ path }) => path)].map((path) => [path.replace(/\/$/, ''), USES_LAST_CHANGED])),
  '/': '2026-12-01',
  '/how-it-works': '2026-12-01',
  '/about': '2026-12-02',
  '/faq': '2026-12-01',
  '/help': '2026-11-27',
  '/tutorials': '2026-11-25',
  '/blog': '2026-11-28',
  '/privacy': '2026-11-28',
  '/terms': '2026-11-13',
  '/help/integrations': '2026-11-13',
  '/help/integrations/telegram': '2026-11-13',
  '/help/integrations/push': '2026-11-13',
  '/help/integrations/twilio': '2026-11-13',
  '/help/integrations/resend': '2026-11-13',
  '/help/integrations/ollama': '2026-11-27',
  '/blog/object-detection-in-the-browser': '2026-12-01',
  '/blog/webcam-motion-detection-javascript': '2026-12-01',
  '/blog/image-similarity-by-colour-and-edges': '2026-12-01',
  '/blog/how-a-pwa-works-offline': '2026-12-02',
  '/blog/self-hosted-camera-ai-ollama': '2026-11-28',
  '/blog/playwright-fake-camera-ci': '2026-11-28',
  '/blog/how-safeos-guardian-works': '2026-12-02',
};

/** The day the home page's own files last changed, as YYYY-MM-DD. */
export const HOME_LAST_CHANGED = PAGE_LAST_CHANGED['/'];
