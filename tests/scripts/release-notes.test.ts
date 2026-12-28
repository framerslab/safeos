/**
 * The release post (scripts/release-notes.mjs), as the Release post workflow
 * runs it for safeos.sh: the site names no commit, so the Pages deploy run's
 * head commit is live once the site answers.
 *
 * - After a deploy it says what went live, links the site, tags nobody and
 *   moves the record to the deployed commit.
 * - The first run records the deployed commit and posts nothing; the same
 *   commit again posts nothing.
 * - A site that does not answer, a commit off master or a webhook Discord
 *   refuses posts nothing and leaves the record; no error holds the address.
 * - A merge on the deployed line is read as its pull request, whose title is
 *   listed when the summary holds no bullet; a dry run posts nothing.
 * - The workflow runs after the Pages deploy, under that workflow's name, for
 *   a master push whose deploy succeeded.
 *
 * GitHub, the site, Discord and the model are stubs; nothing leaves the process.
 *
 * @module tests/scripts/release-notes.test
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { main } from '../../scripts/release-notes.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const SECRET = 'https://discord.example/api/webhooks/1/release-notes-test-secret';
const ENV = {
  PRODUCT: 'SafeOS',
  ABOUT: 'An example site.',
  SITES: 'safeos.example=https://safeos.example',
  LIVE_URL: 'https://safeos.example/',
  SITE_NAMES_NO_COMMIT: 'true',
  EXPECT_SHA: B,
  REPO: 'o/r',
  GH_TOKEN: 't',
  DRY_RUN: 'false',
  DISCORD_WEBHOOK_URL: SECRET,
  RELEASE_NOTES_OPENAI_API_KEY: 'k',
};

interface Post {
  embeds: { title: string; description: string }[];
  allowed_mentions: { parse: string[] };
}

/** GitHub, the live site and Discord, answered from a small state. */
function world(state: { recorded?: string; siteDown?: boolean; discord?: number; branch?: string; squash?: boolean }) {
  const posts: Post[] = [];
  const refs: string[] = [];
  let clock = 0;
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? 'GET';
    if (url.startsWith('https://safeos.example/')) {
      return state.siteDown ? new Response('', { status: 503 }) : new Response('<!doctype html><title>SafeOS</title>', { status: 200 });
    }
    if (url.startsWith('https://discord.example/')) {
      posts.push(JSON.parse(String(init?.body)) as Post);
      return json({}, state.discord ?? 200);
    }
    if (method !== 'GET') {
      const sha = (JSON.parse(String(init?.body ?? '{}')) as { sha?: string }).sha ?? '';
      refs.push(`${method} ${sha[0] ?? ''}`);
      return json({}, method === 'POST' ? 201 : 200);
    }
    if (url.includes('/git/ref/')) return state.recorded ? json({ object: { sha: state.recorded } }) : json({}, 404);
    if (url.includes('...master')) return json({ status: state.branch ?? 'identical' });
    if (url.includes('/compare/')) {
      return json({
        status: 'ahead',
        total_commits: 1,
        commits: state.squash
          ? [
              // A squash merge on the deployed line, and a commit pushed with no pull request.
              { sha: 'd'.repeat(40), parents: [{ sha: A }], commit: { message: 'A use page for a feeding station (#7)' } },
              { sha: B, parents: [{ sha: 'd'.repeat(40) }], commit: { message: 'Fix a typo on the FAQ' } },
            ]
          : [
              {
                sha: B,
                parents: [{ sha: A }, { sha: 'c'.repeat(40) }],
                commit: { message: 'Merge pull request #7 from framerslab/feat/feeding-station\n\nA use page for a feeding station' },
              },
            ],
      });
    }
    if (url.includes('/pulls/7')) {
      return json({
        title: 'A use page for a feeding station',
        merged_at: '2026-12-20T10:00:00Z',
        merge_commit_sha: state.squash ? 'd'.repeat(40) : B,
        labels: [],
        body: 'An old phone at the bowl names each cat or dog that comes.',
      });
    }
    throw new Error(`not answered: ${url}`);
  };
  const run = (env: Record<string, string> = {}, answer = '**New for visitors and members**\n- A page for watching a feeding station.') =>
    main({
      env: { ...ENV, ...env },
      fetchImpl,
      write: () => {},
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      generate: async ({ prompt }) => {
        if (!prompt.includes('A use page for a feeding station')) throw new Error('the pull request is not in the prompt');
        return answer;
      },
    });
  return { run, posts, refs };
}

describe('release post', () => {
  it('says what went live after a deploy, links the site, tags nobody and moves the record', async () => {
    const w = world({ recorded: A });
    const outcome = await w.run();
    expect(outcome.reason).toBe('posted');
    expect(w.posts).toHaveLength(1);
    expect(w.posts[0].allowed_mentions).toEqual({ parse: [] });
    expect(w.posts[0].embeds[0].title).toBe('SafeOS release live · bbbbbbb');
    const description = w.posts[0].embeds[0].description;
    expect(description).toContain('A page for watching a feeding station.');
    expect(description).toContain('[safeos.example](https://safeos.example) · 1 pull request');
    expect(w.refs).toEqual(['PATCH b']);
  });

  it('records the deployed commit on the first run and posts nothing, and posts nothing for the same commit again', async () => {
    const first = world({});
    expect((await first.run()).reason).toBe('first-run');
    expect(first.refs).toEqual(['POST b']);
    expect(first.posts).toEqual([]);
    const again = world({ recorded: B });
    expect((await again.run()).reason).toBe('already-announced');
    expect(again.posts).toEqual([]);
  });

  it('posts nothing and leaves the record when the site does not answer, the commit is off master or Discord refuses', async () => {
    const down = world({ recorded: A, siteDown: true });
    await expect(down.run({ LIVE_WAIT_MINUTES: '1' })).rejects.toThrow(/does not answer after the deploy/);
    expect(down.posts).toEqual([]);
    expect(down.refs).toEqual([]);

    const off = world({ recorded: A, branch: 'diverged' });
    expect((await off.run()).reason).toBe('not-on-master');
    expect(off.posts).toEqual([]);
    expect(off.refs).toEqual([]);

    const refused = world({ recorded: A, discord: 404 });
    const err = await refused.run().then(
      () => null,
      (e: Error) => e,
    );
    expect(err?.message).toMatch(/HTTP 404/);
    expect(err?.message).not.toContain('release-notes-test-secret');
    expect(refused.refs).toEqual([]);
  });

  it('reads a squash merge as its pull request and a commit with none as one change', async () => {
    const w = world({ recorded: A, squash: true });
    expect((await w.run({}, 'no bullet')).reason).toBe('posted');
    const description = w.posts[0].embeds[0].description;
    expect(description).toContain('A use page for a feeding station (#7)');
    expect(description).toContain('Fix a typo on the FAQ');
    expect(w.refs).toEqual(['PATCH b']);
  });

  it('lists the pull request by title when the summary holds no bullet, and posts nothing in a dry run', async () => {
    const w = world({ recorded: A });
    expect((await w.run({}, 'no bullet')).reason).toBe('posted');
    expect(w.posts[0].embeds[0].description).toContain('A use page for a feeding station (#7)');

    const dry = world({ recorded: A });
    expect((await dry.run({ DRY_RUN: 'true' })).reason).toBe('dry-run');
    expect(dry.posts).toEqual([]);
    expect(dry.refs).toEqual([]);
  });

  it('runs after the Pages deploy, under its name, for a master push whose deploy succeeded', () => {
    const deploy = readFileSync(new URL('../../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
    const post = readFileSync(new URL('../../.github/workflows/release-notes.yml', import.meta.url), 'utf8');
    const name = /^name: (.+)$/m.exec(deploy)?.[1].trim();
    expect(name).toBeTruthy();
    expect(post).toContain(`workflows: ['${name}']`);
    expect(post).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(post).toContain("github.event.workflow_run.event == 'push'");
    expect(post).toContain("github.event.workflow_run.head_branch == 'master'");
    expect(post).toContain('github.event.workflow_run.head_repository.full_name == github.repository');
    expect(post).toContain("SITE_NAMES_NO_COMMIT: 'true'");
    expect(post).toContain('LIVE_URL: https://safeos.sh/');
    expect(post).toContain('secrets.DISCORD_RELEASES_WEBHOOK_URL');
  });
});
