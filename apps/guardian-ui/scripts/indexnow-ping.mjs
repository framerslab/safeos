#!/usr/bin/env node
/**
 * Tells IndexNow which safeos.sh pages a deploy changed
 *
 * The protocol (https://www.indexnow.org/documentation, read 1 Dec 2026): the
 * site serves a key of 8 to 128 characters (a-z, A-Z, 0-9 and "-") as a
 * UTF-8 text file {key}.txt at its root, and one POST of JSON
 * {host, key, keyLocation, urlList} to a search engine's /indexnow sends up
 * to 10,000 addresses. 200 means submitted and 202 received with the key's
 * check pending; 400, 403, 422 and 429 mean a bad request, a key not found,
 * addresses off the host or a key off the schema, and too many requests.
 * Search engines that take IndexNow share what they are sent with each other.
 * The global endpoint is https://api.indexnow.org/indexnow, the address the
 * FAQ gives for a POST (https://www.indexnow.org/faq, read 1 Dec 2026).
 *
 * The key is committed as apps/guardian-ui/public/{key}.txt: it is public by
 * design, since a search engine reads it from the site. The deploy's build
 * job lists the changed addresses (scripts/indexnow-urls.mjs) and hands them
 * over in INDEXNOW_URLS as a JSON list.
 *
 * It waits up to two minutes for the live site to serve the key, then posts
 * once. An empty list sends nothing. A refusal or a network error prints a
 * warning and exits 0: a failed ping never fails the deploy.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = 'safeos.sh';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const WAIT_MS = 2 * 60 * 1000;

const warn = (message) => console.log(`::warning::IndexNow: ${message}`);

/** The one key file under public/: a 32-character hex name whose text is that name. */
function readKey() {
  const files = readdirSync(PUBLIC).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
  if (files.length !== 1) throw new Error(`expected one key file under public/, found ${files.length}`);
  const key = files[0].slice(0, -'.txt'.length);
  if (readFileSync(path.join(PUBLIC, files[0]), 'utf8') !== key) throw new Error(`${files[0]} does not hold its own name`);
  return key;
}

async function servedKey(keyLocation, key) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    try {
      const answer = await fetch(keyLocation, { headers: { 'cache-control': 'no-cache' } });
      if (answer.ok && (await answer.text()) === key) return true;
    } catch {
      // The site may be between deploys; try again.
    }
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
}

async function main() {
  const urlList = JSON.parse(process.env.INDEXNOW_URLS || '[]');
  if (!Array.isArray(urlList) || urlList.length === 0) {
    console.log('IndexNow: no changed address, nothing sent');
    return;
  }
  const key = readKey();
  const keyLocation = `https://${HOST}/${key}.txt`;
  if (!(await servedKey(keyLocation, key))) {
    warn(`${keyLocation} did not serve the key within two minutes; nothing sent`);
    return;
  }
  const answer = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key, keyLocation, urlList }),
  });
  const body = (await answer.text()).slice(0, 500);
  if (answer.status === 200 || answer.status === 202) {
    console.log(`IndexNow: ${answer.status}, ${urlList.length} address${urlList.length === 1 ? '' : 'es'} sent: ${urlList.join(' ')}`);
    return;
  }
  warn(`${ENDPOINT} answered ${answer.status}: ${body || '(no body)'}`);
}

try {
  await main();
} catch (error) {
  warn(error instanceof Error ? error.message : String(error));
}
