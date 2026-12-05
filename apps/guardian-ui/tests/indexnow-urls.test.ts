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
import http from 'http';
import os from 'os';
import path from 'path';
import { execFile, execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import type { AddressInfo } from 'net';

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

/**
 * The two commands against a stand-in site on this machine: one that never
 * answers, one that fails once, and an IndexNow endpoint that counts posts.
 * Each command is run in its own process, so this process's server answers.
 */
describe('the commands when the live site is slow or fails', () => {
  const PING = path.join(APP_ROOT, 'scripts', 'indexnow-ping.mjs');
  let server: http.Server;
  let origin = '';
  let handle: (request: http.IncomingMessage, response: http.ServerResponse) => void = () => {};
  let posts = 0;
  let dir = '';

  beforeEach(async () => {
    posts = 0;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indexnow-'));
    server = http.createServer((request, response) => handle(request, response));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const run = (script: string, args: string[], env: Record<string, string>) =>
    new Promise<{ code: number | null; out: string; ms: number }>((resolve) => {
      const started = Date.now();
      execFile(process.execPath, [script, ...args], { cwd: APP_ROOT, env: { ...process.env, GITHUB_OUTPUT: '', ...env }, timeout: 20_000 }, (error, stdout, stderr) =>
        resolve({ code: error ? (typeof error.code === 'number' ? error.code : null) : 0, out: `${stdout}${stderr}`, ms: Date.now() - started }));
    });

  const built = () => {
    const file = path.join(dir, 'sitemap.xml');
    fs.writeFileSync(file, sitemap([['https://safeos.sh/', '2026-12-01T00:00:00.000Z'], ['https://safeos.sh/faq/', '2026-11-28T00:00:00.000Z']]));
    return file;
  };

  it('gives up on a live sitemap that never answers, warns and lists nothing', async () => {
    handle = () => {}; // Takes the request and never answers.
    const result = await run(SCRIPT, [built()], { INDEXNOW_LIVE_SITEMAP: `${origin}/sitemap.xml`, INDEXNOW_READ_MS: '500', INDEXNOW_RETRY_MS: '100' });
    expect(result.code).toBe(0);
    expect(result.ms).toBeLessThan(10_000);
    expect(result.out).toMatch(/::warning::/);
    expect(result.out).toMatch(/^urls=\[\]$/m);
  }, 25_000);

  it('reads the live sitemap again after a failed read, and lists what changed', async () => {
    let asked = 0;
    handle = (request, response) => {
      asked += 1;
      if (asked === 1) {
        response.writeHead(503).end();
        return;
      }
      response.writeHead(200, { 'content-type': 'application/xml' }).end(BEFORE);
    };
    const result = await run(SCRIPT, [built()], { INDEXNOW_LIVE_SITEMAP: `${origin}/sitemap.xml`, INDEXNOW_READ_MS: '2000', INDEXNOW_RETRY_MS: '100' });
    expect(result.code).toBe(0);
    expect(asked).toBe(2);
    const listed = JSON.parse(result.out.match(/^urls=(.*)$/m)?.[1] ?? 'null') as string[];
    expect(listed.sort()).toEqual([
      'https://safeos.sh/',
      'https://safeos.sh/terms/',
      'https://safeos.sh/uses/',
      'https://safeos.sh/uses/baby-nap/',
    ]);
  }, 25_000);

  it.each([
    ['an empty body', ''],
    ['a page that is not a sitemap', '<!doctype html><title>Service unavailable</title><p>Try again later.</p>'],
  ])('counts a live answer of 200 with %s as a failed read, tries again, then warns and lists nothing', async (_kind, body) => {
    let asked = 0;
    handle = (request, response) => {
      asked += 1;
      response.writeHead(200, { 'content-type': 'text/html' }).end(body);
    };
    const result = await run(SCRIPT, [built()], { INDEXNOW_LIVE_SITEMAP: `${origin}/sitemap.xml`, INDEXNOW_READ_MS: '2000', INDEXNOW_RETRY_MS: '100' });
    expect(result.code).toBe(0);
    expect(asked).toBe(3);
    expect(result.out).toMatch(/::warning::/);
    expect(result.out).toMatch(/^urls=\[\]$/m);
  }, 25_000);

  it('stops waiting for a key file that never answers at the end of its wait, warns and posts nothing', async () => {
    handle = (request, response) => {
      if (request.method === 'POST') {
        posts += 1;
        response.writeHead(200).end();
      }
      // The key file's request is taken and never answered.
    };
    const result = await run(PING, [], {
      INDEXNOW_URLS: JSON.stringify(['https://safeos.sh/']),
      INDEXNOW_SITE: origin,
      INDEXNOW_ENDPOINT: `${origin}/indexnow`,
      INDEXNOW_WAIT_MS: '1000',
      INDEXNOW_POLL_MS: '200',
    });
    expect(result.code).toBe(0);
    expect(result.ms).toBeLessThan(10_000);
    expect(result.out).toMatch(/::warning::IndexNow: .*did not serve the key/);
    expect(posts).toBe(0);
  }, 25_000);
});
