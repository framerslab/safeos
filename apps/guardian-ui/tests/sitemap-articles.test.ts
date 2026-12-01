/**
 * The sitemap lists How it works, the six posts and the FAQ, each with its own last change
 *
 * The sitemap gives every address the day the page-dates record holds for it
 * (lib/page-last-changed), never the day of the build: a page with no entry
 * fails here instead of telling search engines it changed on every deploy.
 * How it works and the six posts are new addresses; the FAQ is rewritten in
 * the same change.
 */
import { execFileSync } from 'child_process';
import path from 'path';
import sitemap from '@/app/sitemap';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import { USES, USES_PATH } from '@/lib/uses';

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

/**
 * The day, in UTC as the sitemap gives it, of the last commit that changed
 * any of the files. CI checks the repository out with its whole history
 * (fetch-depth: 0 in the Jest job), so the answer is the commit's own day,
 * never the day of a one-commit checkout.
 */
function lastCommitDay(files: string[]): string {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: APP_ROOT, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }).trim();
  expect({ shallow: git('rev-parse', '--is-shallow-repository') }).toEqual({ shallow: 'false' });
  return git('log', '-1', '--format=%cd', '--date=format-local:%Y-%m-%d', '--', ...files);
}

const APP_ROOT = path.resolve(__dirname, '..');

// The files that build each page whose day is checked against the history:
// the use pages' words, the registry and the route; and for the home page its
// own page, its parts and the use cards it shows.
const USE_FILES = ['src/lib/use-words.ts', 'src/lib/uses.ts', 'src/app/uses'];
const HOME_FILES = ['src/app/page.tsx', 'src/components/home', ...USE_FILES.slice(0, 2)];

it('gives /uses/, each use page and the home page the day their files last changed in a commit', () => {
  const uses = lastCommitDay(USE_FILES);
  for (const address of [USES_PATH, ...USES.map(({ path: page }) => page)].map((page) => page.replace(/\/$/, ''))) {
    expect({ address, recorded: PAGE_LAST_CHANGED[address] }).toEqual({ address, recorded: uses });
  }
  expect({ address: '/', recorded: PAGE_LAST_CHANGED['/'] }).toEqual({ address: '/', recorded: lastCommitDay(HOME_FILES) });
});
