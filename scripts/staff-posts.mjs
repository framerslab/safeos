// @ts-check
/**
 * scripts/staff-posts.mjs tells the team's Discord posts channel of each blog
 * post and guide safeos.sh publishes for the first time, with its title and
 * link. It tags nobody. .github/workflows/staff-posts.yml runs it after each
 * master deploy of the site and every 20 minutes.
 *
 * What is published is what the live sitemap lists under /blog/<slug>/ and
 * /guides/<slug>/; the index pages and the use pages are not posts. A post is
 * told once: the told addresses and the time of the last message are kept in
 * told.json on the git ref refs/staff-feed/posts, which the script pushes to
 * the repository. A push that is not a fast-forward is refused, so two runs
 * can never both claim the same post.
 *
 * - The first run marks every post the sitemap lists as told and sends nothing.
 * - At most one message an hour. Posts found within the hour wait for a later
 *   run; one message lists ten at most, and the rest go in later messages.
 * - A post whose page does not answer yet waits for a later run. Its title is
 *   the page's og:title, else its <title>, else its address's last part.
 * - Before a claim, a look at the webhook: one Discord says is gone (401,
 *   403 or 404) sends and records nothing.
 * - The posts are marked told before the message is sent, so a run cut in
 *   between never tells them twice. A message Discord refuses (a 4xx answer),
 *   or one that never reached it, is taken back from the record (pushed up to
 *   four times) and goes out an hour later: the refusal counts as the hour's
 *   try. A message whose answer is lost on the way back, or is a server or
 *   gateway error (5xx), stays told and the run names its posts. Posts
 *   claimed by a run cut before its message stay told too: each may have been
 *   posted, and a post is never told twice.
 * - Nothing here throws to the caller. A failure is one line naming its kind;
 *   no line holds the webhook address.
 *
 *   SITE_URL             the live site, as https://safeos.sh
 *   SITEMAP_URL          default: SITE_URL/sitemap.xml
 *   DISCORD_WEBHOOK_URL  the posts channel's webhook (a secret; never logged; unset: nothing is read or sent)
 *   DRY_RUN              "true": write the message to the run's summary; record and send nothing
 *   RECORD_REMOTE        the git remote that holds the record (default: origin)
 *   GITHUB_STEP_SUMMARY  from GitHub Actions
 */
import { execFile } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The git ref that holds the record. */
export const RECORD_REF = 'refs/staff-feed/posts';
/** The file in the record's commit. */
export const RECORD_FILE = 'told.json';
/** At most one message in this time. */
export const WINDOW_MS = 60 * 60 * 1000;
/** The most posts one message lists. */
export const MAX_LINES = 10;
/** Discord takes 2,000 characters in a message; this leaves room for the first line. */
const MAX_LIST_CHARS = 1_700;
/** The kinds of post, by the path they are published under. */
export const KINDS = [
  { prefix: '/blog/', what: 'blog post' },
  { prefix: '/guides/', what: 'guide' },
];
/** Discord's message flag SUPPRESS_EMBEDS (1 << 2): each link shows as a plain link. */
const SUPPRESS_EMBEDS = 1 << 2;
const READ_TIMEOUT_MS = 20_000;
const SEND_TIMEOUT_MS = 15_000;
const READ_TRIES = 3;
/** How many times a refused message's posts are pushed back before the run gives up on them. */
const GIVE_BACK_TRIES = 4;
/** Error codes of a request that never reached Discord: nothing was posted. */
const NOT_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const IDENTITY = {
  GIT_AUTHOR_NAME: 'github-actions[bot]',
  GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'github-actions[bot]',
  GIT_COMMITTER_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
};

/**
 * @typedef {{ told: string[], lastSentAt: string | null }} Told
 * @typedef {{ url: string, what: string, title: string }} Post
 * @typedef {{ reason: string, told: string[], text?: string }} Outcome
 *   reason: first-run, nothing-new, nothing-ready, held, sent, refused, unanswered, dry-run, no-webhook,
 *   webhook-gone, sitemap-unreadable, record-unreadable, record-unwritable
 */

/** A failure the run reports by its kind alone. */
class Stop extends Error {
  /** @param {string} kind */
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

/** @param {string} text @returns {string} */
export function decodeEntities(text) {
  const named = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' });
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    const lower = String(body).toLowerCase();
    if (lower.startsWith('#x')) return safeCodePoint(parseInt(lower.slice(2), 16), whole);
    if (lower.startsWith('#')) return safeCodePoint(parseInt(lower.slice(1), 10), whole);
    return named[lower] ?? whole;
  });
}

/** @param {number} code @param {string} whole */
function safeCodePoint(code, whole) {
  return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

/**
 * The posts a sitemap lists, in its order, each address once.
 * @param {string} xml @param {string} siteUrl
 * @returns {{ url: string, what: string }[]}
 */
export function postsIn(xml, siteUrl) {
  const site = new URL(siteUrl);
  /** @type {Map<string, string>} */
  const found = new Map();
  for (const match of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
    let url;
    try {
      url = new URL(decodeEntities(match[1]));
    } catch {
      continue;
    }
    if (url.origin !== site.origin) continue;
    const path = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
    const kind = KINDS.find(({ prefix }) => path.startsWith(prefix) && /^[^/]+\/$/.test(path.slice(prefix.length)));
    if (!kind) continue;
    const address = `${url.origin}${path}`;
    if (!found.has(address)) found.set(address, kind.what);
  }
  return [...found].map(([url, what]) => ({ url, what }));
}

/**
 * A page's title: its og:title, else its <title>, else the address's last part.
 * @param {string} html @param {string} url
 * @returns {string}
 */
export function titleOf(html, url) {
  const og = /<meta\s+[^>]*property=["']og:title["'][^>]*>/i.exec(html)?.[0];
  const content = og ? /content=(?:"([^"]*)"|'([^']*)')/i.exec(og) : null;
  const raw = content?.[1] ?? content?.[2] ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  const title = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  if (title) return title;
  const slug = new URL(url).pathname.split('/').filter(Boolean).pop() ?? url;
  return slug.replace(/-/g, ' ');
}

/** @param {Post} post @param {number} limit @param {string} host */
function linked(post, limit, host) {
  const flat = post.title.replace(/\s+/g, ' ').trim();
  const cut = [...flat];
  const title = cut.length <= limit ? flat : `${cut.slice(0, limit - 1).join('').trimEnd()}…`;
  return `[${title.replace(/[\\[\]*_~`|<>]/g, '\\$&')}](${post.url}) · ${host}`;
}

/**
 * The message for these posts, and the posts it lists: one post on its own, or a list that fits one message.
 * @param {Post[]} posts @param {string} host
 * @returns {{ text: string, listed: Post[] }}
 */
export function postsText(posts, host) {
  if (posts.length === 1) return { text: [`**New ${posts[0].what}**`, linked(posts[0], 200, host)].join('\n'), listed: posts };
  /** @type {string[]} */
  const lines = [];
  /** @type {Post[]} */
  const listed = [];
  for (const post of posts.slice(0, MAX_LINES)) {
    const line = `• ${linked(post, 70, host)}`;
    if (lines.length && lines.join('\n').length + line.length + 1 > MAX_LIST_CHARS) break;
    lines.push(line);
    listed.push(post);
  }
  if (listed.length === 1) return postsText(listed, host);
  return { text: [`**${listed.length} new posts**`, ...lines].join('\n'), listed };
}

/**
 * @param {string[]} args @param {{ cwd: string, input?: string, env?: Record<string, string> }} options
 * @returns {Promise<{ code: number, out: string }>}
 */
function git(args, options) {
  return new Promise((resolve) => {
    const child = execFile(
      'git',
      args,
      { cwd: options.cwd, env: { ...process.env, ...options.env, GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        resolve({ code, out: String(stdout) });
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });
}

/**
 * The record and its commit; an empty commit when there is none yet.
 * @param {string} cwd @param {string} remote
 * @returns {Promise<{ commit: string, record: Told | null }>}
 */
async function readRecord(cwd, remote) {
  const listed = await git(['ls-remote', remote, RECORD_REF], { cwd });
  if (listed.code !== 0) throw new Stop('record-unreadable');
  const commit = listed.out.split(/\s+/)[0] ?? '';
  if (!commit) return { commit: '', record: null };
  const fetched = await git(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', remote, `+${RECORD_REF}:${RECORD_REF}`], { cwd });
  if (fetched.code !== 0) throw new Stop('record-unreadable');
  const shown = await git(['show', `${commit}:${RECORD_FILE}`], { cwd });
  if (shown.code !== 0) throw new Stop('record-unreadable');
  try {
    const parsed = JSON.parse(shown.out);
    if (!Array.isArray(parsed?.told)) throw new Error('no told list');
    return {
      commit,
      record: { told: parsed.told.map(String), lastSentAt: typeof parsed.lastSentAt === 'string' ? parsed.lastSentAt : null },
    };
  } catch {
    throw new Stop('record-unreadable');
  }
}

/**
 * Pushes a new record as a child of `parent`. A push that is not a fast-forward is refused. `tries` pushes are made
 * before it gives up, `sleep` apart.
 * @param {string} cwd @param {string} remote @param {string} parent @param {Told} record @param {string} message
 * @param {{ tries?: number, sleep?: (ms: number) => Promise<void> }} [retry]
 * @returns {Promise<string>} the new commit
 */
async function writeRecord(cwd, remote, parent, record, message, retry = {}) {
  const body = `${JSON.stringify({ told: [...new Set(record.told)].sort(), lastSentAt: record.lastSentAt }, null, 1)}\n`;
  const blob = await git(['hash-object', '-w', '--stdin'], { cwd, input: body });
  if (blob.code !== 0) throw new Stop('record-unwritable');
  const tree = await git(['mktree'], { cwd, input: `100644 blob ${blob.out.trim()}\t${RECORD_FILE}\n` });
  if (tree.code !== 0) throw new Stop('record-unwritable');
  const commit = await git(['commit-tree', tree.out.trim(), ...(parent ? ['-p', parent] : []), '-m', message], { cwd, env: IDENTITY });
  if (commit.code !== 0) throw new Stop('record-unwritable');
  const sha = commit.out.trim();
  const tries = retry.tries ?? 1;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const pushed = await git(['push', '--quiet', remote, `${sha}:${RECORD_REF}`], { cwd });
    if (pushed.code === 0) return sha;
    if (attempt < tries) await (retry.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(attempt * 5_000);
  }
  throw new Stop('record-unwritable');
}

/**
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl @param {string} url @param {(ms: number) => Promise<void>} sleep
 * @returns {Promise<string | null>} the body of a 200 answer, or null
 */
async function readPage(fetchImpl, url, sleep, tries = READ_TRIES) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetchImpl(url, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
      if (res.status === 200) return await res.text();
      if (res.status === 404) return null;
    } catch {
      // Asked again below.
    }
    if (attempt < tries) await sleep(attempt * 5_000);
  }
  return null;
}

/**
 * Posts the message. sent: Discord took it; refused: Discord turned it down (4xx), or the request never reached it;
 * unanswered: it may have been posted (no answer, or a server or gateway error, which can follow a stored message).
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl @param {string} webhookUrl @param {string} content
 * @returns {Promise<{ result: 'sent' | 'refused' | 'unanswered', kind: string }>}
 */
async function send(fetchImpl, webhookUrl, content) {
  let url;
  try {
    url = new URL(webhookUrl);
  } catch {
    return { result: 'refused', kind: 'webhook-not-an-address' };
  }
  url.searchParams.set('wait', 'true');
  try {
    const res = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // An empty parse list: the message can ping nobody.
      body: JSON.stringify({ content, allowed_mentions: { parse: [] }, flags: SUPPRESS_EMBEDS }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    await res.arrayBuffer().catch(() => undefined);
    if (res.status >= 200 && res.status < 300) return { result: 'sent', kind: `HTTP ${res.status}` };
    return { result: res.status >= 400 && res.status < 500 ? 'refused' : 'unanswered', kind: `HTTP ${res.status}` };
  } catch (err) {
    const code = String(/** @type {any} */ (err)?.cause?.code ?? /** @type {any} */ (err)?.code ?? '');
    if (NOT_CONNECTED.has(code)) return { result: 'refused', kind: code };
    const name = String(/** @type {any} */ (err)?.name ?? 'Error');
    return { result: 'unanswered', kind: code || name };
  }
}

/**
 * Whether Discord says the webhook is gone. Anything else, a failed look too, leaves the answer to the message itself.
 * Reading a webhook by its address needs no other authentication, and ?wait=true makes the message's answer say
 * whether it was saved (https://docs.discord.com/developers/resources/webhook.md, "Get Webhook with Token" and
 * "Execute Webhook", read 22 Dec 2026).
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl @param {string} webhookUrl
 * @returns {Promise<string>} the kind of answer when it is gone, else an empty string
 */
async function webhookGone(fetchImpl, webhookUrl) {
  try {
    const res = await fetchImpl(webhookUrl, { method: 'GET', signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    await res.arrayBuffer().catch(() => undefined);
    return [401, 403, 404].includes(res.status) ? `HTTP ${res.status}` : '';
  } catch {
    return '';
  }
}

/** @param {string} file @param {string[]} lines */
function appendLines(file, lines) {
  if (!file) return;
  try {
    appendFileSync(file, `${lines.join('\n')}\n`);
  } catch {
    // The summary is a convenience; the log line says the same.
  }
}

/**
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fetchImpl?: (url: string, init?: any) => Promise<any>,
 *   write?: (line: string) => void,
 *   sleep?: (ms: number) => Promise<void>,
 *   now?: () => number,
 *   cwd?: string,
 * }} [options]
 * @returns {Promise<Outcome>}
 */
export async function main(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());
  const cwd = options.cwd ?? process.cwd();
  const value = (/** @type {string} */ name) => String(env[name] ?? '').trim();
  const summary = value('GITHUB_STEP_SUMMARY');
  /** @param {string} reason @param {string} line @param {Partial<Outcome>} [more] @returns {Outcome} */
  const done = (reason, line, more = {}) => {
    write(`staff-posts: ${line}`);
    appendLines(summary, [`Staff posts: ${line}`]);
    return { reason, told: [], ...more };
  };
  /** @param {string} kind @param {string} [reason] @returns {Outcome} */
  const failed = (kind, reason = kind) => {
    write(`::warning::staff-posts: ${kind}; nothing was sent`);
    appendLines(summary, [`Staff posts: ${kind}; nothing was sent.`]);
    return { reason, told: [] };
  };

  try {
    const dryRun = value('DRY_RUN') === 'true';
    const webhookUrl = value('DISCORD_WEBHOOK_URL');
    if (!webhookUrl && !dryRun) {
      // The off switch: with the secret removed, nothing is read, recorded or sent.
      return done('no-webhook', 'the secret DISCORD_POSTS_WEBHOOK_URL is not set, so nothing is read or sent.');
    }
    let siteUrl;
    try {
      siteUrl = new URL(value('SITE_URL') || 'https://safeos.sh');
    } catch {
      return failed('site-url-not-an-address');
    }
    const site = siteUrl.origin;
    const host = siteUrl.host;
    const remote = value('RECORD_REMOTE') || 'origin';

    const xml = await readPage(fetchImpl, value('SITEMAP_URL') || `${site}/sitemap.xml`, sleep);
    if (xml === null || !/<loc>/.test(xml)) return failed('sitemap-unreadable');
    const published = postsIn(xml, site);

    const { commit, record } = await readRecord(cwd, remote);
    if (!record) {
      if (!published.length) return failed('sitemap-lists-no-post');
      if (dryRun) return done('dry-run', `the first run would mark ${published.length} published posts as told and send nothing.`);
      await writeRecord(cwd, remote, '', { told: published.map((p) => p.url), lastSentAt: null }, `Staff posts: ${published.length} published before the first run`);
      return done('first-run', `the first run marked ${published.length} published posts as told; nothing was sent.`, {
        told: published.map((p) => p.url),
      });
    }

    const told = new Set(record.told);
    const untold = published.filter((p) => !told.has(p.url));
    if (!untold.length) return done('nothing-new', 'no new post.');

    const last = record.lastSentAt ? Date.parse(record.lastSentAt) : NaN;
    const at = now();
    if (Number.isFinite(last) && at - last < WINDOW_MS) {
      const next = new Date(last + WINDOW_MS).toISOString();
      return done('held', `${untold.length} new, held until ${next}: one message an hour.`);
    }

    /** @type {Post[]} */
    const ready = [];
    for (const post of untold) {
      if (ready.length >= MAX_LINES) break;
      const html = await readPage(fetchImpl, post.url, sleep, 2);
      if (html === null) continue;
      ready.push({ ...post, title: titleOf(html, post.url) });
    }
    if (!ready.length) return done('nothing-ready', `${untold.length} new, but no page answers yet; a later run sends them.`);

    const { text, listed } = postsText(ready, host);
    if (dryRun) {
      appendLines(summary, ['', '```', text, '```']);
      write(text);
      return done('dry-run', `a real run would send ${listed.length} new.`, { text });
    }

    const gone = await webhookGone(fetchImpl, webhookUrl);
    if (gone) return failed(`webhook-gone (${gone})`, 'webhook-gone');

    // Marked told before the send, so a run cut in between never tells them twice.
    const claimed = await writeRecord(
      cwd,
      remote,
      commit,
      { told: [...record.told, ...listed.map((p) => p.url)], lastSentAt: new Date(at).toISOString() },
      `Staff posts: told ${listed.length}`,
    );
    const outcome = await send(fetchImpl, webhookUrl, text);
    if (outcome.result === 'sent') {
      return done('sent', `told ${listed.length} new.`, { told: listed.map((p) => p.url), text });
    }
    if (outcome.result === 'unanswered') {
      write(
        `::warning::staff-posts: the message got no clear answer (${outcome.kind}); these posts stay told, since it may have been posted: ${listed.map((p) => p.url).join(' ')}`,
      );
      return done('unanswered', `no clear answer (${outcome.kind}); ${listed.length} kept as told.`, { told: listed.map((p) => p.url), text });
    }
    // Discord did not take it: the posts go out with a later run, and the try counts as the hour's message, so a
    // channel that keeps refusing is tried once an hour.
    try {
      await writeRecord(
        cwd,
        remote,
        claimed,
        { told: record.told, lastSentAt: new Date(at).toISOString() },
        `Staff posts: ${listed.length} given back (${outcome.kind})`,
        // A give-back that fails loses the posts, so it is pushed again before the run gives up.
        { tries: GIVE_BACK_TRIES, sleep },
      );
    } catch (err) {
      // The posts stay told unsent: name them, so they can be posted by hand. Their addresses are public pages.
      write(`::error::staff-posts: these posts stay marked told but were not sent: ${listed.map((p) => p.url).join(' ')}`);
      return failed(`refused (${outcome.kind}) and the record was not given back (${err instanceof Stop ? err.kind : 'error'})`, 'refused');
    }
    write(`::warning::staff-posts: Discord did not take the message (${outcome.kind}); it is tried again in an hour`);
    return done('refused', `Discord did not take the message (${outcome.kind}); ${listed.length} given back, tried again in an hour.`);
  } catch (err) {
    return failed(err instanceof Stop ? err.kind : 'error');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
