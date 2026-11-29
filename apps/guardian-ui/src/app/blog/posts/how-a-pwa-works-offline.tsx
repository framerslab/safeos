/**
 * Post: How a PWA works offline: precaching and browser storage
 *
 * How safeos.sh opens with no connection: the static export, one hashed list
 * of every file, a service worker that stores the list whole, the lookup that
 * answers a request offline, the check that proves it before each deploy,
 * and where the app keeps what it saves, with what a browser may delete.
 * Every number in a sentence is read from the app's own constants through
 * app/how-it-works/numbers; quoted code is the code at the commit
 * app/how-it-works/code names.
 *
 * @module app/blog/posts/how-a-pwa-works-offline
 */

import Link from 'next/link';
import { DeviceConnections } from '@/components/DeviceConnections';
import { Code, Out } from '@/app/how-it-works/code';
import { D4A, Flow } from '@/app/how-it-works/diagrams';
import { N } from '@/app/how-it-works/numbers';
import { StorageTable } from '@/app/how-it-works/StorageTable';
import { Excerpt, type PostEntry } from './parts';

const SLUG = 'how-a-pwa-works-offline';
const TITLE = 'How a PWA works offline: precaching and browser storage';

const NEXT_STATIC_EXPORT =
  'https://github.com/vercel/next.js/blob/v14.2.35/docs/02-app/01-building-your-application/10-deploying/02-static-exports.mdx';
const MDN_ADD_ALL = 'https://developer.mozilla.org/en-US/docs/Web/API/Cache/addAll';
const SW_SPEC_ADD_ALL = 'https://w3c.github.io/ServiceWorker/#cache-addAll';
const MDN_WAIT_UNTIL = 'https://developer.mozilla.org/en-US/docs/Web/API/ExtendableEvent/waitUntil';
const MDN_SKIP_WAITING = 'https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting';
const MDN_CLAIM = 'https://developer.mozilla.org/en-US/docs/Web/API/Clients/claim';
const MDN_VERSION_CHANGE = 'https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/versionchange_event';
const MDN_BLOCKED = 'https://developer.mozilla.org/en-US/docs/Web/API/IDBOpenDBRequest/blocked_event';
const IDB_README = 'https://unpkg.com/idb@7.1.1/README.md';
const MDN_BROADCAST = 'https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel';
const MDN_STORAGE_EVENT = 'https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event';
const MDN_QUOTAS = 'https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria';
const MDN_PERSIST = 'https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist';
const MDN_SET_TIMEOUT = 'https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout';
const MDN_WAKE_LOCK = 'https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API';
const GITHUB_PAGES = 'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages';

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description:
    'A static export, one hashed list of every file, a service worker that stores it whole, IndexedDB and localStorage, and what a browser may delete.',
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '12 min read',
  tags: ['pwa', 'service-worker', 'indexeddb', 'offline'],
  content: (
    <>
      <p className="lead">
        safeos.sh is a set of static files, and a service worker stores its pages, scripts, styles and everyday images in
        the browser on the first visit. From then on the app’s pages open with no connection, the motion and sound checks and Lost and Found
        run, and People and Wildlife run once their model is saved. This post follows the code that does it, from the
        build to the browser’s storage, and ends with what a browser may still take away.
      </p>

      <p>
        The short version, with the other parts of SafeOS beside it, is the offline section of{' '}
        <Link href="/how-it-works/#offline-and-storage">how SafeOS watches a room in your browser</Link>. Here is the
        whole path:
      </p>

      <Flow spec={D4A} />

      <h2>Every page is a file</h2>

      <p>
        The web app is a Next.js 14 project set to <code>output: &apos;export&apos;</code>, with{' '}
        <code>trailingSlash: true</code> and unoptimised images, which a static export needs (
        <Code file="~/next.config.js" from={5} to={9} />). After <code>next build</code>, Next.js writes an{' '}
        <code>out</code> folder of HTML, CSS and JavaScript (
        <Out href={NEXT_STATIC_EXPORT}>the Next.js 14 guide to static exports</Out>). With the trailing slash, each
        route is a folder holding an <code>index.html</code>, so <code>/wildlife/</code> is{' '}
        <code>out/wildlife/index.html</code>. The deploy workflow uploads that folder and GitHub Pages serves it (
        <Code file=".github/workflows/deploy-pages.yml" from={115} to={135} />). No code of the app runs on a server at
        safeos.sh, which is what lets one stored copy of the folder be the whole app.
      </p>

      <h2>One hashed list of every file</h2>

      <p>
        The web app’s <code>postbuild</code> script runs a second step once the export is written (
        <Code file="~/package.json" from={11} to={12} />). It walks <code>out/</code> and keeps the files a visit needs:
        the HTML, the route data Next.js loads between pages, every script under <code>_next/static/</code> including
        the chunks loaded later, the styles, fonts, icons and everyday images, and the web app manifest. It leaves out the
        home page’s recorded runs, the Lost and Found example photos, the capture pictures, the social card, the
        screenshots and any video file (
        <Code file="~/scripts/generate-offline-manifest.mjs" from={17} to={28} />). Then it hashes the list:
      </p>

      <Excerpt file="~/scripts/generate-offline-manifest.mjs" from={29} to={49}>{`const worker = await readFile('public/sw.js', 'utf8');
// Keep each path and content digest in a separate, unambiguous record.
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = createHash('sha256').update(JSON.stringify(['worker', digest(worker)]));
const urls = [];
for (const file of files) {
  const relative = relativePath(file);
  hash.update(JSON.stringify(['file', relative, digest(await readFile(file))]));
  urls.push('/' + relative.replace(/(^|\\/)index\\.html$/, '$1'));
}
if (!urls.includes('/') || !urls.some(url => url.startsWith('/_next/static/') && url.endsWith('.js'))) {
  throw new Error('Static export is missing HTML or scripts.');
}
const posterUrls = [];
for (const file of posters) {
  const relative = relativePath(file);
  hash.update(JSON.stringify(['poster', relative, digest(await readFile(file))]));
  posterUrls.push('/' + relative);
}
const manifest = { version: hash.digest('hex'), urls, posters: posterUrls };
await writeFile(path.join(root, 'sw.js'), \`self.__SAFEOS_PRECACHE = \${JSON.stringify(manifest)};\\n\${worker}\`);`}</Excerpt>

      <p>
        Each file goes into the hash as its own JSON record, its path beside the SHA-256 digest of its bytes, after a
        record for the worker’s own source. Change one byte of one file, or of the worker, and the version changes. A
        build that produced no home page or no script stops here with an error. The last line writes the list and its
        version into the first line of <code>out/sw.js</code>, ahead of the worker’s code, so the worker that a browser
        downloads carries the exact list of the build it belongs to. The worker names its cache after that version,{' '}
        <code>safeos-shell-</code> and the digest (<Code file="~/public/sw.js" from={8} to={14} />).
      </p>

      <h2>Stored whole, or not at all</h2>

      <p>
        Every page registers <code>/sw.js</code> when it has loaded (
        <Code file="~/src/app/layout.tsx" from={206} to={219} />), so a visitor’s first page starts the install:
      </p>

      <Excerpt file="~/public/sw.js" from={56} to={73}>{`self.addEventListener('install', (event) => {
  if (UNBUILT) {
    self.skipWaiting();
    return;
  }
  event.waitUntil((async () => {
    if (!manifest?.urls?.length) throw new Error('Offline asset manifest is missing.');
    const cache = await caches.open(CACHE_NAME);
    // Installation succeeds only when HTML, scripts, styles and lazy chunks exist.
    await cache.addAll(manifest.urls);
    // The new build takes over once it is stored whole, so a returning visitor
    // gets it on the load after the one that found it, not after closing every
    // tab. A page already open keeps the scripts it loaded; one that then asks
    // for a file the new build replaced reloads once onto it (the app's error
    // page, once for each build).
    await self.skipWaiting();
  })());
});`}</Excerpt>

      <p>
        <code>cache.addAll</code> fetches every address on the list and rejects if any answer’s status is not in the
        200 range (<Out href={MDN_ADD_ALL}>MDN on Cache.addAll</Out>). It writes to the cache only once every response has
        arrived, as one batch that is undone if any part of it fails (
        <Out href={SW_SPEC_ADD_ALL}>the Service Workers specification</Out>). Its promise goes to{' '}
        <code>event.waitUntil</code>, and MDN states the consequence: “If the promise passed to{' '}
        <code>waitUntil()</code> rejects, the install is considered a failure, and the installing service worker is
        discarded” (<Out href={MDN_WAIT_UNTIL}>MDN, Mozilla Contributors, CC BY-SA 2.5</Out>). So a browser holds
        either the whole build or none of it, never a page whose scripts are missing. A worker with no list, which is
        what <code>next dev</code> serves, stores nothing and steps aside (<Code file="~/public/sw.js" from={7} to={13} />
        ).
      </p>

      <p>
        <code>skipWaiting()</code> makes the new worker the active one without waiting for the visitor to close every tab
        (<Out href={MDN_SKIP_WAITING}>MDN on skipWaiting</Out>), so a returning visitor gets a new build on the load after
        the one that found it. Activation then tidies up:
      </p>

      <Excerpt file="~/public/sw.js" from={102} to={118}>{`self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const older = names.filter(name => (name.startsWith('safeos-shell-') || /^safeos-v\\d+$/.test(name)) && name !== CACHE_NAME);
    // The build that ran last stays, since a page loaded from it may still ask
    // for its own scripts; every build before it goes. A worker with no build
    // list keeps none.
    let kept = null;
    if (!UNBUILT && older.length) {
      const times = await Promise.all(older.map(takenOver));
      kept = older[times.indexOf(Math.max(...times))];
    }
    await Promise.all(older.filter(name => name !== kept).map(name => caches.delete(name)));
    if (!UNBUILT) await markTakenOver(await caches.open(CACHE_NAME));
    await self.clients.claim();
  })());
});`}</Excerpt>

      <p>
        Each build writes the time it took over into its own cache, under <code>/__safeos-taken-over</code> (
        <Code file="~/public/sw.js" from={75} to={100} />). On activation the new worker keeps the one older build that
        took over last and deletes every build before it. The kept build is there for pages still open from it, which may
        yet ask for scripts the new build renamed. <code>clients.claim()</code> makes the new worker the controller of
        every open page in its scope (<Out href={MDN_CLAIM}>MDN on Clients.claim</Out>). The cache filter matches
        nothing else, so the detection model’s own cache survives every update.
      </p>

      <h2>Answering a request with no connection</h2>

      <p>
        The worker answers only <code>GET</code> requests to its own origin. It leaves requests to <code>/api/</code>,
        MP4 videos and range requests to the network (<Code file="~/public/sw.js" from={142} to={147} />), and every
        other origin too, so the model’s download from Google’s storage passes by it into the loader’s own cache, which{' '}
        <Link href="/blog/object-detection-in-the-browser/">the post on object detection in the browser</Link> follows.
        For everything else it looks in this order:
      </p>

      <Excerpt file="~/public/sw.js" from={157} to={164}>{`const cached = await cache.match(request) ||
  (request.mode === 'navigate' ? await cache.match(storedPage(url)) : undefined) ||
  (url.pathname.endsWith('.txt') ? await cache.match(url.origin + url.pathname) : undefined) ||
  // A page loaded from the build before this one may still ask for its own
  // scripts and styles, which this build replaced: that build's files stay
  // until the next build takes over.
  (request.mode !== 'navigate' && url.pathname.startsWith('/_next/') ? await caches.match(request) : undefined);
if (cached) return cached;`}</Excerpt>

      <p>
        First the request exactly as stored. Then, for a page, its path with the closing slash added and the query left
        out, so <code>/monitor</code>, <code>/monitor/</code> and <code>/monitor/?source=shortcut</code> are one stored
        page (<Code file="~/public/sw.js" from={16} to={22} />). Then, for route data, the file without its{' '}
        <code>?_rsc=</code> query, which a static host ignores anyway. Last, for a file under <code>_next/</code>, any cache at all,
        which is how the kept older build serves the pages still open from it. Only when every lookup misses does the
        request go to the network:
      </p>

      <Excerpt file="~/public/sw.js" from={166} to={181}>{`try {
  const answer = await fetch(request);
  if (!answer.ok && alternative) return (await cache.match(alternative)) || answer;
  if (request.mode === 'navigate') event.waitUntil(refillIfEmpty(cache));
  return answer;
} catch {
  if (alternative) {
    const poster = await cache.match(alternative);
    if (poster) return poster;
  }
  if (request.mode === 'navigate') {
    const fallback = await cache.match('/offline.html');
    if (fallback) return fallback;
  }
  return new Response('Offline', { status: 503 });
}`}</Excerpt>

      <p>
        Offline, a page the build does not hold gets <code>/offline.html</code>, a page titled “This page is not on this
        device” that points to the dashboard (<Code file="~/public/offline.html" from={124} to={125} />), and any other
        file gets a 503. A page that does reach the network also calls <code>refillIfEmpty</code>: if the build’s cache
        was emptied while the worker stayed active, as “Clear all data on this device” does, the worker stores the whole
        list again, and tries again after a passing error while the device has a connection (
        <Code file="~/public/sw.js" from={24} to={54} />).
      </p>

      <h2>Proving it before each deploy</h2>

      <p>
        The deploy workflow builds the export on every pull request and deploys only from master (
        <Code file=".github/workflows/deploy-pages.yml" from={17} to={22} />,{' '}
        <Code file=".github/workflows/deploy-pages.yml" from={121} to={123} />). Between the build and the upload it runs
        one check in Chromium (<Code file=".github/workflows/deploy-pages.yml" from={98} to={104} />). The script serves{' '}
        <code>out/</code> on a local port, opens only the home page and waits for the worker to report ready (
        <Code file="~/scripts/check-offline-start.mjs" from={7} to={45} />). Then:
      </p>

      <Excerpt file="~/scripts/check-offline-start.mjs" from={46} to={51}>{`await context.setOffline(true);
const offlinePage = await context.newPage();
await offlinePage.goto(base + '/wildlife/');
await offlinePage.getByRole('button', { name: 'Settings', exact: true }).click();
await expect(offlinePage.getByRole('heading', { name: 'Wildlife Settings', exact: true })).toBeVisible();
console.log('Previously unopened Wildlife page starts and responds offline.');`}</Excerpt>

      <p>
        With the browser context offline, it opens the Wildlife page, which it never visited, presses Settings and finds
        the Wildlife Settings heading. That proves the precache holds an unvisited route and enough of its scripts to
        respond. A failure stops the build job, and the deploy job waits on it. The check runs no watch, and it runs in
        Chromium alone; no phone was tried.
      </p>

      <h2>Where the app keeps what it saves</h2>

      <p>
        The worker’s cache holds the app’s files. What the app saves goes to three places in the same browser: the
        IndexedDB database <code>{N.dbName}</code>, version {N.dbVersion}, opened through the idb library (
        <Code file="~/src/lib/client-db.ts" from={314} to={320} />,{' '}
        <Code file="~/src/lib/client-db.ts" from={356} to={475} />); localStorage, where the settings and Wildlife’s
        sightings live as persisted stores (
        <Code file="~/src/stores/settings-store.ts" from={1049} to={1053} />); and Cache Storage, which also holds the
        detection model once the person agrees to it.
      </p>

      <StorageTable />

      <p>
        The limits are in the code that writes each store. People keeps {N.maxPeoplePictures} pictures (
        <Code file="~/src/lib/client-db.ts" from={2211} to={2247} />), and Wildlife keeps {N.maxWildlife} sightings with
        their pictures (<Code file="~/src/stores/animal-alert-store.ts" from={60} to={66} />,{' '}
        <Code file="~/src/stores/animal-alert-store.ts" from={250} to={254} />).
      </p>

      <p>
        A database version change is one moment two tabs of the same site can get in each other’s way. When a new
        build raises the version, the browser fires <code>versionchange</code> at every older connection (
        <Out href={MDN_VERSION_CHANGE}>MDN on versionchange</Out>), and an open request that those connections hold up
        fires <code>blocked</code> (<Out href={MDN_BLOCKED}>MDN on blocked</Out>). The idb library hands both to
        callbacks named <code>blocking</code> and <code>blocked</code> (<Out href={IDB_README}>idb’s README</Out>):
      </p>

      <Excerpt file="~/src/lib/client-db.ts" from={356} to={368}>{`const opening = openDB<SafeOSDB>(DB_NAME, DB_VERSION, {
  blocked() {
    requestDatabaseReload(BLOCKED_NOTICE);
    rejectBlocked(new Error(BLOCKED_NOTICE));
  },
  blocking(_currentVersion, _blockedVersion, event) {
    (event.target as IDBDatabase).close();
    dbPromise = null;
    requestDatabaseReload(UPDATED_NOTICE);
  },
  terminated() {
    dbPromise = null;
  },`}</Excerpt>

      <p>
        The older tab closes its connection, so the upgrade can go ahead, and asks the person to reload. The newer tab,
        if it is the one held up, tells the person to close the other SafeOS tabs and reload. Until a reload, new alerts
        in that tab show but are not saved, and the notice says so (
        <Code file="~/src/lib/client-db.ts" from={326} to={329} />).
      </p>

      <p>
        A device out of room refuses the write. SafeOS notes it once for the visit, so the dashboard can say so, and the
        alert sound plays all the same: a save that fails for lack of room never stops the alert it was saving (
        <Code file="~/src/lib/storage-full.ts" from={1} to={34} />).
      </p>

      <h2>One watch across tabs</h2>

      <p>
        Every tab of the site joins one channel. A tab says when an alert was saved, seen or deleted, and when its watch
        starts and ends; a tab about to start a watch asks first, and a watching tab answers. Of two tabs that ask at
        once, the one that asked first goes on, with the tab’s random id breaking a tie (
        <Code file="~/src/lib/tab-channel.ts" from={1} to={14} />,{' '}
        <Code file="~/src/lib/tab-channel.ts" from={170} to={251} />). The channel is a <code>BroadcastChannel</code>{' '}
        named <code>safeos</code>, which carries messages between documents of the same origin (
        <Out href={MDN_BROADCAST}>MDN on BroadcastChannel</Out>). A browser without one gets the same words through
        localStorage: each write fires a <code>storage</code> event in the site’s other tabs, never in the tab that wrote
        it (<Out href={MDN_STORAGE_EVENT}>MDN on the storage event</Out>;{' '}
        <Code file="~/src/lib/tab-channel.ts" from={71} to={97} />). Either way the words stay inside the browser.
      </p>

      <h2>What a browser may take away</h2>

      <p>
        A site’s storage is best-effort by default: it stays while the site is under its quota and the device has room,
        and the browser may delete it under storage pressure, least recently used site first (
        <Out href={MDN_QUOTAS}>MDN on storage quotas and eviction</Out>). A site can ask for persistent storage with{' '}
        <code>navigator.storage.persist()</code> (<Out href={MDN_PERSIST}>MDN on persist</Out>); SafeOS does not ask.
        Safari, with cross-site tracking prevention on, deletes a site’s script-written data when it has had no click or
        tap in the last seven days of browser use. An eviction takes all of a site’s data at once, IndexedDB and Cache
        Storage together (MDN, the same page).
      </p>

      <p>
        So a device that has not opened safeos.sh for a while may hold nothing of it. The next visit online stores the
        build again, and People and Wildlife ask again before the model downloads. The person can also empty everything
        on purpose with “Clear all data on this device”, on Settings, Data. It empties both databases, then:
      </p>

      <Excerpt file="~/src/lib/local-data.ts" from={54} to={65}>{`if ('caches' in window) {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith('safeos')).map((name) => caches.delete(name)));
}
for (const storage of [localStorage, sessionStorage]) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    // The clear markers survive every clear, so other tabs can tell that one happened.
    if (!key || key === LOCAL_CLEAR_MARKER_KEY || key === ACCOUNT_CLEAR_MARKER_KEY || key === PICTURES_CLEAR_MARKER_KEY || (options.preserveBackendConfig && key === 'safeos_backend_config')) continue;
    if (key.startsWith('safeos') || GUARDIAN_KEYS.includes(key)) storage.removeItem(key);
  }
}`}</Excerpt>

      <p>
        Every cache whose name starts with <code>safeos</code> goes, the app’s build and the model among them, and so
        does every localStorage and sessionStorage key that starts with <code>safeos</code>, with three older{' '}
        <code>guardian-</code> keys. Three markers stay, so the site’s other tabs can tell that a clear happened (
        <Code file="~/src/lib/local-data.ts" from={18} to={66} />).
      </p>

      <p>Three more limits come from the browser rather than the storage:</p>

      <ul>
        <li>
          Browsers slow the timers of a tab out of sight; Firefox for Android waits at least 15 minutes in an inactive tab
          and may unload it (<Out href={MDN_SET_TIMEOUT}>MDN on setTimeout</Out>). Keep the watching page open and in
          front.
        </li>
        <li>
          SafeOS keeps no screen awake: it does not use the Screen Wake Lock API (
          <Out href={MDN_WAKE_LOCK}>MDN on Screen Wake Lock</Out>).
        </li>
        <li>
          Notifications come from the open page. The worker has a push handler (
          <Code file="~/public/sw.js" from={185} to={221} />), but the web app makes no push subscription, so nothing
          alerts with the browser closed.
        </li>
      </ul>

      <h2>What leaves the device</h2>

      <p>
        Stored files are only half of the picture. These are the connections the app makes or leads to, each with when
        it happens, who sees what and how to stop it. The privacy page shows the same table from the same component (
        <Code file="~/src/components/DeviceConnections.tsx" from={29} to={54} />).
      </p>

      <DeviceConnections />

      <p>
        The first row is GitHub’s: on a Pages site, “the visitor’s IP address is logged and stored for security purposes”
        (<Out href={GITHUB_PAGES}>GitHub Docs</Out>). The last row is a server the person runs, which the next post takes
        apart.
      </p>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the
        camera, so stay within reach.
      </p>

      <p>
        Next: <Link href="/blog/self-hosted-camera-ai-ollama/">self-hosted camera AI with Ollama, Moondream and LLaVA</Link>,
        what that server receives, how long it keeps a frame and when a cloud provider sees one.
      </p>

      <p className="text-sm text-slate-400">
        Next.js, Safari, Firefox, Chrome, Chromium and GitHub are named to describe what SafeOS is built with and runs
        on. Product names belong to their owners; SafeOS is not affiliated with them.
      </p>
    </>
  ),
};
