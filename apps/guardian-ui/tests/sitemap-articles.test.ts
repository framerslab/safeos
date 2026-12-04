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
import fs from 'fs';
import os from 'os';
import path from 'path';
import sitemap from '@/app/sitemap';
import { CONTACT_PATH } from '@/lib/contact';
import { GUIDES, GUIDES_LAST_CHANGED, GUIDES_PATH } from '@/lib/guides';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import { USES, USES_PATH } from '@/lib/uses';
import { lastCommitDay as lastDayIn } from './helpers/last-commit-day';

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

it('lists /guides/, every guide\'s own page and /contact/, each with its day, and no longer lists /tutorials/', () => {
  const entries = sitemap();
  const listed = (page: string) => entries.find((item) => item.url === `${SITE}${page}`);
  expect(GUIDES.length).toBeGreaterThanOrEqual(11);
  for (const page of [GUIDES_PATH, ...GUIDES.map(({ path: own }) => own)]) {
    expect({ page, listed: listed(page) !== undefined }).toEqual({ page, listed: true });
    expect({ page, lastModified: day(listed(page)?.lastModified) }).toEqual({ page, lastModified: GUIDES_LAST_CHANGED });
  }
  expect(GUIDES_LAST_CHANGED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect({ page: CONTACT_PATH, lastModified: day(listed(CONTACT_PATH)?.lastModified) })
    .toEqual({ page: CONTACT_PATH, lastModified: PAGE_LAST_CHANGED['/contact'] });
  // The old address forwards, so the sitemap names the guides' own pages instead.
  expect(entries.filter((item) => /\/tutorials?\//.test(item.url)).map((item) => item.url)).toEqual([]);
  // No address is listed twice.
  const urls = entries.map((item) => item.url);
  expect(urls.filter((url, at) => urls.indexOf(url) !== at)).toEqual([]);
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
  const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: APP_ROOT, encoding: 'utf8' }).trim();
  expect({ shallow }).toEqual({ shallow: 'false' });
  return lastDayIn(APP_ROOT, files);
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

describe('the day of a change survives the way it reaches master', () => {
  let repo = '';
  const at = (when: string) => ({
    ...process.env,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
    GIT_AUTHOR_DATE: when,
    GIT_COMMITTER_DATE: when,
  });
  const git = (when: string, ...args: string[]) => execFileSync('git', args, { cwd: repo, env: at(when), stdio: 'pipe' });
  const change = (when: string, text: string, message: string) => {
    fs.writeFileSync(path.join(repo, 'words.ts'), text);
    git(when, 'add', 'words.ts');
    git(when, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  };

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'page-day-'));
    git('2026-11-30T12:00:00Z', 'init', '-q', '-b', 'master');
    change('2026-11-30T12:00:00Z', 'a\nb\nc\n', 'start');
  });
  afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

  it('reads the change\'s own day when a merge on a later day brings it in beside another change to the file', () => {
    git('2026-12-01T12:00:00Z', 'checkout', '-q', '-b', 'words');
    change('2026-12-01T12:00:00Z', 'A\nb\nc\n', 'the words');
    git('2026-12-01T13:00:00Z', 'checkout', '-q', 'master');
    change('2026-12-01T13:00:00Z', 'a\nb\nC\n', 'another change');
    git('2026-12-03T09:00:00Z', '-c', 'commit.gpgsign=false', 'merge', '-q', '--no-edit', 'words');
    expect(lastDayIn(repo, ['words.ts'])).toBe('2026-12-01');
  });

  it('reads the day the change was written when it is committed again on a later day, as a rebase does', () => {
    fs.writeFileSync(path.join(repo, 'words.ts'), 'A\nb\nc\n');
    git('2026-12-01T12:00:00Z', 'add', 'words.ts');
    execFileSync('git', ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'the words'], {
      cwd: repo,
      env: { ...at('2026-12-01T12:00:00Z'), GIT_COMMITTER_DATE: '2026-12-04T08:00:00Z' },
      stdio: 'pipe',
    });
    expect(lastDayIn(repo, ['words.ts'])).toBe('2026-12-01');
  });
});
