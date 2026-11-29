/**
 * The sitemap lists How it works, the six posts and the FAQ, each with its own last change
 *
 * The sitemap gives every address the day the page-dates record holds for it
 * (lib/page-last-changed), never the day of the build: a page with no entry
 * fails here instead of telling search engines it changed on every deploy.
 * How it works and the six posts are new addresses; the FAQ is rewritten in
 * the same change.
 */
import sitemap from '@/app/sitemap';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';

const SITE = 'https://safeos.sh';

const ADDRESSES = [
  '/how-it-works',
  '/blog/object-detection-in-the-browser',
  '/blog/webcam-motion-detection-javascript',
  '/blog/image-similarity-by-colour-and-edges',
  '/blog/how-a-pwa-works-offline',
  '/blog/self-hosted-camera-ai-ollama',
  '/blog/playwright-fake-camera-ci',
  '/faq',
];

const day = (when: string | Date | undefined) => (when === undefined ? undefined : new Date(when).toISOString().slice(0, 10));

it('lists How it works, the six posts and the FAQ, each with the day its record gives', () => {
  const entries = sitemap();
  for (const address of ADDRESSES) {
    const entry = entries.find((item) => item.url === `${SITE}${address}/`);
    expect({ address, listed: entry !== undefined }).toEqual({ address, listed: true });
    expect({ address, recorded: PAGE_LAST_CHANGED[address] }).toEqual({ address, recorded: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect({ address, lastModified: day(entry?.lastModified) }).toEqual({ address, lastModified: PAGE_LAST_CHANGED[address] });
  }
});

it('gives every address the day its record gives, never the day of the build', () => {
  for (const entry of sitemap()) {
    const address = entry.url.slice(SITE.length).replace(/(.)\/$/, '$1');
    expect({ address, lastModified: day(entry.lastModified) }).toEqual({ address, lastModified: PAGE_LAST_CHANGED[address] });
  }
});
