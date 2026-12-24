/**
 * The team's posts message (scripts/staff-posts.mjs), on its real path: the
 * script reads a live sitemap and each new page over HTTP, keeps what it told
 * in a git ref it pushes to a real (local, bare) repository, and posts to a
 * Discord webhook over HTTP. The site and Discord are one local server; the
 * clock is the test's.
 *
 * - The first run marks every published post and guide as told and sends
 *   nothing; a post published after it is sent once, with its title and
 *   link, tagging nobody.
 * - One message an hour: posts published within the hour wait, then go in
 *   one message; more than ten go ten at a time.
 * - A message Discord refuses (a 4xx answer) is sent again an hour later; one
 *   answered with a server or gateway error may have been stored, so it is
 *   never sent again and the run names its posts.
 * - A page that does not answer yet goes with a later run; an unreadable sitemap, a deleted
 *   webhook, a dry run or no webhook sends and records nothing; no output
 *   holds the webhook address.
 * - The workflow runs it after each master deploy and several times an hour.
 *
 * @module tests/scripts/staff-posts.test
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { main, RECORD_REF } from '../../scripts/staff-posts.mjs';

const SECRET_PART = 'staff-posts-test-secret';
const HOUR = 60 * 60 * 1000;

interface Sent {
  content: string;
  allowed_mentions: { parse: string[] };
}

interface World {
  /** Paths the sitemap lists, with each page's title. */
  pages: Map<string, string>;
  /** Paths whose page answers 404 although the sitemap lists them. */
  missing: Set<string>;
  siteDown: boolean;
  discordStatus: number;
  /** The webhook was deleted: Discord answers 404 to a look and to a message. */
  webhookGone: boolean;
  sent: Sent[];
}

let server: Server;
let origin = '';
let dir = '';
let bare = '';
let work = '';
let clock = Date.UTC(2026, 11, 22, 12, 0, 0);
let lines: string[] = [];
let world: World;

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function sitemap(): string {
  const urls = ['/', '/blog/', '/guides/', '/uses/pet-out/', ...world.pages.keys()]
    .map((path) => `<url><loc>${origin}${path}</loc><lastmod>2026-12-22</lastmod></url>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}

beforeEach(async () => {
  world = { pages: new Map(), missing: new Set(), siteDown: false, discordStatus: 200, webhookGone: false, sent: [] };
  server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === `/api/webhooks/1/${SECRET_PART}`) {
      res.writeHead(world.webhookGone ? 404 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(world.webhookGone ? { message: 'Unknown Webhook' } : { id: '1', type: 1 }));
      return;
    }
    if (req.method === 'POST' && path === `/api/webhooks/1/${SECRET_PART}`) {
      if (world.webhookGone) {
        res.writeHead(404).end();
        return;
      }
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        world.sent.push(JSON.parse(body) as Sent);
        res.writeHead(world.discordStatus, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(world.discordStatus === 200 ? { id: '1' } : { message: 'refused' }));
      });
      return;
    }
    if (world.siteDown) {
      res.writeHead(503).end();
      return;
    }
    if (path === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml' }).end(sitemap());
      return;
    }
    const title = world.pages.get(path);
    if (title === undefined || world.missing.has(path)) {
      res.writeHead(404).end();
      return;
    }
    const html = `<!doctype html><html><head><title>${escapeHtml(title)}</title>`
      + `<meta property="og:title" content="${escapeHtml(title)}"/></head><body><h1>${escapeHtml(title)}</h1></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  dir = mkdtempSync(join(tmpdir(), 'staff-posts-'));
  bare = join(dir, 'remote.git');
  work = join(dir, 'work');
  mkdirSync(work);
  execFileSync('git', ['init', '--bare', '--quiet', bare]);
  execFileSync('git', ['init', '--quiet'], { cwd: work });
  execFileSync('git', ['remote', 'add', 'origin', bare], { cwd: work });
  lines = [];
});

afterEach(async () => {
  await new Promise<void>((done) => server.close(() => done()));
  rmSync(dir, { recursive: true, force: true });
});

function run(env: Record<string, string> = {}) {
  return main({
    env: {
      SITE_URL: origin,
      DISCORD_WEBHOOK_URL: `${origin}/api/webhooks/1/${SECRET_PART}`,
      DRY_RUN: 'false',
      ...env,
    },
    cwd: work,
    now: () => clock,
    sleep: async () => {},
    write: (line: string) => lines.push(line),
  });
}

/** The record the remote holds, or null when it has none. */
function record(): { told: string[]; lastSentAt: string | null } | null {
  try {
    const text = execFileSync('git', ['--git-dir', bare, 'show', `${RECORD_REF}:told.json`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function recordCommit(): string {
  try {
    return execFileSync('git', ['--git-dir', bare, 'rev-parse', '--verify', '--quiet', RECORD_REF], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function publish(path: string, title: string) {
  world.pages.set(path, title);
}

describe('staff posts', () => {
  it('marks what is published as told on the first run, then sends a new post once with its title and link, tagging nobody', async () => {
    publish('/blog/object-detection-in-the-browser/', 'Object detection in the browser');
    publish('/guides/first-watch/', 'How to set up SafeOS Guardian on a phone or laptop');

    const first = await run();
    expect(first.reason).toBe('first-run');
    expect(world.sent).toEqual([]);
    expect(record()?.told.sort()).toEqual([
      `${origin}/blog/object-detection-in-the-browser/`,
      `${origin}/guides/first-watch/`,
    ]);
    expect(record()?.lastSentAt).toBeNull();

    clock += 5 * 60 * 1000;
    publish('/blog/counting-birds/', 'Counting birds & cats at a feeder');
    const second = await run();
    expect(second.reason).toBe('sent');
    expect(world.sent).toHaveLength(1);
    const host = new URL(origin).host;
    expect(world.sent[0].content).toBe(
      `**New blog post**\n[Counting birds & cats at a feeder](${origin}/blog/counting-birds/) · ${host}`,
    );
    expect(world.sent[0].allowed_mentions).toEqual({ parse: [] });
    expect(record()?.told).toContain(`${origin}/blog/counting-birds/`);
    expect(record()?.lastSentAt).toBe(new Date(clock).toISOString());

    // Index pages and use pages are not posts; told posts are never told again.
    clock += 2 * HOUR;
    const third = await run();
    expect(third.reason).toBe('nothing-new');
    expect(world.sent).toHaveLength(1);
    expect(lines.join('\n')).not.toContain(SECRET_PART);
  });

  it('sends at most one message an hour: posts within the hour wait, then go together, ten at a time', async () => {
    publish('/blog/first/', 'First post');
    await run();

    publish('/guides/nap-mode/', 'Nap Mode');
    expect((await run()).reason).toBe('sent');
    expect(world.sent[0].content).toContain('**New guide**');

    clock += 10 * 60 * 1000;
    publish('/blog/second/', 'Second post');
    publish('/guides/pet-alerts/', 'Pet alerts');
    const held = await run();
    expect(held.reason).toBe('held');
    expect(world.sent).toHaveLength(1);
    expect(record()?.told).not.toContain(`${origin}/blog/second/`);

    clock += 51 * 60 * 1000;
    expect((await run()).reason).toBe('sent');
    expect(world.sent).toHaveLength(2);
    const host = new URL(origin).host;
    expect(world.sent[1].content).toBe(
      [
        '**2 new posts**',
        `• [Second post](${origin}/blog/second/) · ${host}`,
        `• [Pet alerts](${origin}/guides/pet-alerts/) · ${host}`,
      ].join('\n'),
    );

    for (let n = 1; n <= 12; n++) publish(`/blog/many-${n}/`, `Many ${n}`);
    clock += HOUR;
    expect((await run()).reason).toBe('sent');
    expect(world.sent[2].content.startsWith('**10 new posts**\n')).toBe(true);
    expect(world.sent[2].content.split('\n')).toHaveLength(11);
    clock += HOUR;
    expect((await run()).reason).toBe('sent');
    expect(world.sent[3].content.startsWith('**2 new posts**\n')).toBe(true);
    expect(world.sent[3].content).toContain(`[Many 12](${origin}/blog/many-12/)`);
    expect(world.sent.map((m) => m.content).join('\n').match(/\[Many \d+\]/g)).toHaveLength(12);
  });

  it('sends a refused message an hour later and an unanswered page later, and sends and records nothing without a sitemap or a live webhook, in a dry run or without a webhook', async () => {
    publish('/blog/first/', 'First post');
    await run();

    publish('/blog/refused/', 'Refused post');
    world.discordStatus = 429;
    expect((await run()).reason).toBe('refused');
    expect(record()?.told).not.toContain(`${origin}/blog/refused/`);
    // A refused message counts as the hour's try, so a channel that keeps
    // refusing is tried once an hour, not at every run.
    expect(record()?.lastSentAt).toBe(new Date(clock).toISOString());
    world.discordStatus = 200;
    clock += 20 * 60 * 1000;
    expect((await run()).reason).toBe('held');
    expect(world.sent).toHaveLength(1);
    clock += 40 * 60 * 1000;
    expect((await run()).reason).toBe('sent');
    expect(world.sent).toHaveLength(2);
    expect(world.sent[1].content).toContain('[Refused post]');

    clock += HOUR;
    publish('/guides/not-served-yet/', 'Not served yet');
    world.missing.add('/guides/not-served-yet/');
    expect((await run()).reason).toBe('nothing-ready');
    expect(world.sent).toHaveLength(2);
    expect(record()?.told).not.toContain(`${origin}/guides/not-served-yet/`);
    world.missing.clear();
    expect((await run()).reason).toBe('sent');
    expect(world.sent[2].content).toContain('[Not served yet]');

    clock += HOUR;
    publish('/blog/later/', 'Later post');
    const before = recordCommit();
    world.siteDown = true;
    expect((await run()).reason).toBe('sitemap-unreadable');
    world.siteDown = false;
    expect((await run({ DRY_RUN: 'true' })).reason).toBe('dry-run');
    expect((await run({ DISCORD_WEBHOOK_URL: '' })).reason).toBe('no-webhook');
    world.webhookGone = true;
    expect((await run()).reason).toBe('webhook-gone');
    expect(world.sent).toHaveLength(3);
    expect(recordCommit()).toBe(before);

    expect(lines.join('\n')).not.toContain(SECRET_PART);
  });

  it.each([500, 502, 504, 520])('keeps a post told and names it when the message is stored but the answer is HTTP %i, so it never goes twice', async (status) => {
    publish('/blog/first/', 'First post');
    expect((await run()).reason).toBe('first-run');

    // The stub keeps the message and then answers with the error, as a gateway in front of Discord can.
    publish('/blog/stored/', 'Stored post');
    world.discordStatus = status;
    const outcome = await run();
    expect(world.sent).toHaveLength(1);

    world.discordStatus = 200;
    clock += HOUR;
    const later = await run();
    expect(world.sent).toHaveLength(1);
    expect(later.reason).toBe('nothing-new');
    expect(outcome.reason).toBe('unanswered');
    expect(record()?.told).toContain(`${origin}/blog/stored/`);
    expect(
      lines.some((line) => line.startsWith('::warning::') && line.includes(`HTTP ${status}`) && line.includes(`${origin}/blog/stored/`)),
    ).toBe(true);
    expect(lines.join('\n')).not.toContain(SECRET_PART);
  });

  it('gives the posts back after a refusal when the first give-back push is turned away, and names them when every one is', async () => {
    // The remote turns away the pushes its refuse-at file names, counting from one.
    writeFileSync(
      join(bare, 'hooks', 'pre-receive'),
      [
        '#!/bin/sh',
        'n=$(cat push-count 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > push-count',
        'for k in $(cat refuse-at 2>/dev/null); do if [ "$k" = "$n" ]; then echo "turned away" >&2; exit 1; fi; done',
        'exit 0',
        '',
      ].join('\n'),
      { mode: 0o755 },
    );
    publish('/blog/first/', 'First post');
    expect((await run()).reason).toBe('first-run');

    publish('/blog/refused/', 'Refused post');
    world.discordStatus = 429;
    // Push 2 claims the post; push 3, the first give-back, is turned away.
    writeFileSync(join(bare, 'refuse-at'), '3');
    expect((await run()).reason).toBe('refused');
    expect(record()?.told).not.toContain(`${origin}/blog/refused/`);

    world.discordStatus = 200;
    clock += HOUR;
    // Push 5 claims and sends it.
    expect((await run()).reason).toBe('sent');
    expect(world.sent.at(-1)?.content).toContain('[Refused post]');

    // Push 6 claims the next post; all four give-backs, pushes 7 to 10, are turned away. The post stays told, and
    // the run names it so it can be posted by hand.
    clock += HOUR;
    publish('/blog/lost/', 'Lost post');
    world.discordStatus = 429;
    writeFileSync(join(bare, 'refuse-at'), '7 8 9 10');
    expect((await run()).reason).toBe('refused');
    expect(record()?.told).toContain(`${origin}/blog/lost/`);
    expect(lines.some((line) => line.startsWith('::error::') && line.includes(`${origin}/blog/lost/`))).toBe(true);
    expect(lines.join('\n')).not.toContain(SECRET_PART);
  });

  it('runs after each master deploy and several times an hour, with the posts webhook secret', () => {
    const deploy = readFileSync(new URL('../../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
    const workflow = readFileSync(new URL('../../.github/workflows/staff-posts.yml', import.meta.url), 'utf8');
    const name = /^name: (.+)$/m.exec(deploy)?.[1].trim();
    expect(name).toBeTruthy();
    expect(workflow).toContain(`workflows: ['${name}']`);
    expect(workflow).toMatch(/schedule:\n\s+- cron: '[\d,]+ \* \* \* \*'/);
    expect(workflow).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(workflow).toContain("github.event.workflow_run.event == 'push'");
    expect(workflow).toContain("github.event.workflow_run.head_branch == 'master'");
    expect(workflow).toContain('github.event.workflow_run.head_repository.full_name == github.repository');
    expect(workflow).toContain('secrets.DISCORD_POSTS_WEBHOOK_URL');
    expect(workflow).toContain('contents: write');
  });
});
