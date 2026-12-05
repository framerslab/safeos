#!/usr/bin/env node
/**
 * The addresses IndexNow hears about after a deploy
 *
 * changedUrls(oldXml, newXml) compares two sitemaps: the one the site serves
 * before a deploy and the one the build wrote. It returns each safeos.sh
 * address whose <lastmod> is new or changed, and each address the new
 * sitemap drops, and nothing when the two agree. Every address sent counts
 * toward a search engine's crawl of the site (https://www.indexnow.org/faq),
 * so a deploy sends what changed and never the whole sitemap.
 *
 * Run as a command in the deploy's build job, before the deploy replaces the
 * live sitemap:
 *
 *   node scripts/indexnow-urls.mjs out/sitemap.xml
 *
 * It reads https://safeos.sh/sitemap.xml and writes urls=<JSON list> to
 * $GITHUB_OUTPUT (or to standard output outside Actions). Each read, the
 * answer's body included, has 30 seconds; a failed read is tried again twice,
 * ten seconds apart, and an answer that holds no <url> entry counts as a
 * failed read. When the live sitemap cannot be read it warns and gives
 * an empty list, so nothing is sent on a guess: the pages then reach search
 * engines through the sitemap alone.
 *
 * INDEXNOW_LIVE_SITEMAP, INDEXNOW_READ_MS and INDEXNOW_RETRY_MS change the
 * address, the time a read has and the wait between reads, for the tests.
 */

import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const HOST = 'safeos.sh';
const SITEMAP_URL = process.env.INDEXNOW_LIVE_SITEMAP || `https://${HOST}/sitemap.xml`;
const READ_MS = Number(process.env.INDEXNOW_READ_MS) || 30_000;
const RETRY_MS = Number(process.env.INDEXNOW_RETRY_MS) || 10_000;
const READS = 3;

/** Each <url> entry of a sitemap: its address and its <lastmod>, or null. */
export function sitemapEntries(xml) {
  const entries = new Map();
  for (const [, body] of String(xml || '').matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = body.match(/<loc>\s*([^<]+?)\s*<\/loc>/)?.[1];
    if (!loc) continue;
    entries.set(loc, body.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/)?.[1] ?? null);
  }
  return entries;
}

const onSite = (address) => {
  try {
    return new URL(address).hostname === HOST;
  } catch {
    return false;
  }
};

/** The safeos.sh addresses whose day is new or changed, then those the new sitemap drops. */
export function changedUrls(oldXml, newXml) {
  const before = sitemapEntries(oldXml);
  const after = sitemapEntries(newXml);
  const changed = [...after].filter(([address, day]) => !before.has(address) || before.get(address) !== day).map(([address]) => address);
  const dropped = [...before.keys()].filter((address) => !after.has(address));
  return [...changed, ...dropped].filter(onSite);
}

async function main() {
  const file = process.argv[2] || 'out/sitemap.xml';
  const built = readFileSync(file, 'utf8');
  let live = null;
  let last = '';
  for (let read = 1; read <= READS && live === null; read += 1) {
    if (read > 1) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    try {
      // One deadline for the request and its body.
      const answer = await fetch(SITEMAP_URL, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(READ_MS) });
      if (!answer.ok) last = `answered ${answer.status}`;
      else {
        // A 200 that holds no <url> entry (an empty body, an error page) is a
        // failed read: compared with it, every address would look new.
        const text = await answer.text();
        if (sitemapEntries(text).size > 0) live = text;
        else last = 'answered 200 with no sitemap entry';
      }
    } catch (error) {
      last = `could not be read (${error.message})`;
    }
  }
  if (live === null) console.log(`::warning::${SITEMAP_URL} ${last} ${READS} times; IndexNow is sent nothing this deploy`);
  const urls = live === null ? [] : changedUrls(live, built);
  console.log(`IndexNow: ${urls.length} changed address${urls.length === 1 ? '' : 'es'}${urls.length ? `: ${urls.join(' ')}` : ''}`);
  const line = `urls=${JSON.stringify(urls)}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line);
  else process.stdout.write(line);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
