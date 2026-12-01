/**
 * After a deploy, IndexNow hears about the pages that changed, and only those
 *
 * scripts/indexnow-urls.mjs compares the sitemap a build writes with the one
 * the site serves before the deploy replaces it. changedUrls returns each
 * safeos.sh address whose <lastmod> is new or changed, and each address the
 * new sitemap drops, and nothing when the two agree: each address sent counts
 * toward a search engine's crawl of the site (https://www.indexnow.org/faq),
 * so one deploy sends one batch of what changed, never the whole sitemap.
 *
 * The key file the protocol asks for (https://www.indexnow.org/documentation:
 * a key of 8 to 128 characters of a-z, A-Z, 0-9 and "-", served as UTF-8 text
 * at {key}.txt on the site's root) is committed under public/, since a
 * search engine reads it from the site anyway. The master deploy runs the
 * ping after the published home is checked, and a failed ping warns without
 * failing the deploy.
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';

const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..', '..');
const SCRIPT = path.join(APP_ROOT, 'scripts', 'indexnow-urls.mjs');

/** Runs the script's changedUrls in its own Node process, as the workflow does. */
function changedUrls(oldXml: string, newXml: string): string[] {
  const code = [
    `import { changedUrls } from ${JSON.stringify(pathToFileURL(SCRIPT).href)};`,
    'const [before, after] = JSON.parse(process.argv[1]);',
    'process.stdout.write(JSON.stringify(changedUrls(before, after)));',
  ].join('\n');
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code, JSON.stringify([oldXml, newXml])], { encoding: 'utf8' }));
}

const sitemap = (entries: [string, string | null][]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(([loc, lastmod]) => `<url>\n<loc>${loc}</loc>\n${lastmod ? `<lastmod>${lastmod}</lastmod>\n` : ''}<changefreq>monthly</changefreq>\n</url>`)
    .join('\n')}\n</urlset>\n`;

const BEFORE = sitemap([
  ['https://safeos.sh/', '2026-11-30T00:00:00.000Z'],
  ['https://safeos.sh/uses/', '2026-11-30T00:00:00.000Z'],
  ['https://safeos.sh/uses/baby-nap/', '2026-11-30T00:00:00.000Z'],
  ['https://safeos.sh/faq/', '2026-11-28T00:00:00.000Z'],
  ['https://safeos.sh/terms/', '2026-11-13T00:00:00.000Z'],
]);

describe('changedUrls', () => {
  it('returns nothing when the two sitemaps agree', () => {
    expect(changedUrls(BEFORE, BEFORE)).toEqual([]);
  });

  it('returns the addresses whose day changed, those the new sitemap adds and those it drops', () => {
    const after = sitemap([
      ['https://safeos.sh/', '2026-12-01T00:00:00.000Z'],
      ['https://safeos.sh/uses/', '2026-12-01T00:00:00.000Z'],
      ['https://safeos.sh/uses/baby-nap/', '2026-12-01T00:00:00.000Z'],
      ['https://safeos.sh/faq/', '2026-11-28T00:00:00.000Z'],
      ['https://safeos.sh/uses/new-use/', '2026-12-01T00:00:00.000Z'],
    ]);
    expect(changedUrls(BEFORE, after).sort()).toEqual([
      'https://safeos.sh/',
      'https://safeos.sh/terms/',
      'https://safeos.sh/uses/',
      'https://safeos.sh/uses/baby-nap/',
      'https://safeos.sh/uses/new-use/',
    ]);
  });

  it('counts every address as new against an empty sitemap (the command sends nothing when the live one cannot be read)', () => {
    const after = sitemap([['https://safeos.sh/', '2026-12-01T00:00:00.000Z'], ['https://safeos.sh/faq/', '2026-11-28T00:00:00.000Z']]);
    expect(changedUrls('', after).sort()).toEqual(['https://safeos.sh/', 'https://safeos.sh/faq/']);
  });

  it('sends only safeos.sh addresses, and an address with no day counts as changed when it is new', () => {
    const after = sitemap([
      ['https://safeos.sh/', '2026-11-30T00:00:00.000Z'],
      ['https://safeos.sh/uses/', '2026-11-30T00:00:00.000Z'],
      ['https://safeos.sh/uses/baby-nap/', '2026-11-30T00:00:00.000Z'],
      ['https://safeos.sh/faq/', '2026-11-28T00:00:00.000Z'],
      ['https://safeos.sh/terms/', '2026-11-13T00:00:00.000Z'],
      ['https://example.com/elsewhere/', '2026-12-01T00:00:00.000Z'],
      ['https://safeos.sh/help/', null],
    ]);
    expect(changedUrls(BEFORE, after)).toEqual(['https://safeos.sh/help/']);
  });
});

describe('the key and the deploy', () => {
  const PUBLIC = path.join(APP_ROOT, 'public');
  const keys = fs.readdirSync(PUBLIC).filter((name) => /^[A-Za-z0-9-]{8,128}\.txt$/.test(name) && name !== 'robots.txt');

  it('commits one key file at the site root, whose text is its own name', () => {
    expect(keys).toHaveLength(1);
    const key = keys[0].replace(/\.txt$/, '');
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(fs.readFileSync(path.join(PUBLIC, keys[0]), 'utf8')).toBe(key);
  });

  it('pings from the master deploy only, after the published home is checked, and only warns when the ping fails', () => {
    const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'deploy-pages.yml'), 'utf8');
    const job = workflow.slice(workflow.indexOf('\n  indexnow:'));
    expect(workflow.indexOf('\n  indexnow:')).toBeGreaterThan(-1);
    expect(job).toMatch(/needs: \[build, deploy, published-home\]/);
    expect(job).toMatch(/if: \(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\) && github\.ref == 'refs\/heads\/master'/);
    expect(job).toMatch(/node scripts\/indexnow-ping\.mjs/);
    expect(fs.existsSync(path.join(APP_ROOT, 'scripts', 'indexnow-ping.mjs'))).toBe(true);
    expect(fs.readFileSync(path.join(APP_ROOT, 'scripts', 'indexnow-ping.mjs'), 'utf8')).toMatch(/::warning::/);
  });
});
