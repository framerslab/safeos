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
 * $GITHUB_OUTPUT (or to standard output outside Actions). When the live
 * sitemap cannot be read it warns and gives an empty list, so nothing is
 * sent on a guess.
 */

import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const HOST = 'safeos.sh';
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;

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
  try {
    const answer = await fetch(SITEMAP_URL, { headers: { 'cache-control': 'no-cache' } });
    if (answer.ok) live = await answer.text();
    else console.log(`::warning::${SITEMAP_URL} answered ${answer.status}; IndexNow is sent nothing this deploy`);
  } catch (error) {
    console.log(`::warning::${SITEMAP_URL} could not be read (${error.message}); IndexNow is sent nothing this deploy`);
  }
  const urls = live === null ? [] : changedUrls(live, built);
  console.log(`IndexNow: ${urls.length} changed address${urls.length === 1 ? '' : 'es'}${urls.length ? `: ${urls.join(' ')}` : ''}`);
  const line = `urls=${JSON.stringify(urls)}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line);
  else process.stdout.write(line);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
