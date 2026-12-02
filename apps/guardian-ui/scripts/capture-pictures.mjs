// Captures screenshots of the built static site for review.
//
//   node scripts/capture-pictures.mjs <base-url> <out-dir> <route> [<route> ...]
//
// Each route is captured at 390, 820, 1280 and 1920 pixels wide, in the light
// and the dark look (the browser's prefers-color-scheme, which the app follows
// when no theme is saved), as a full-page PNG named <route>-<width>-<look>.png.
// The pictures workflow (.github/workflows/pictures.yml) runs it in CI.
//
// When the home page is captured for the pull request's own build
// (PICTURE_VERSION=after), it also checks a first visit in a real browser:
// the visitor header (the navigation named "Site") stays one row with every
// control inside the screen from 320 to 1280 pixels, its text is 16 pixels or
// more and its targets 44 pixels tall; the look switch ("Switch to the dark
// look" or "Switch to the light look") changes the page; no notification
// prompt appears; the new H1 reaches its contrast;
// at 320 by 480 the open Menu's last row is on screen or reachable by
// scrolling the Menu, Escape closes it and focus returns to the Menu key; and
// the alert key on the Test Alerts page starts the alert's two generated tones
// on a running audio context, an analyser on the way to the speakers reads
// samples that are not all zero, and the page makes no request under /sounds/.
// It then walks the home page part by part (scripts/home-checks.mjs) and
// what every public page shares: the header's row, the GitHub link with its
// star count, the keys and the makers' marks
// (scripts/public-chrome-checks.mjs). Any failure fails the run. Both versions
// also capture the public header and footer on their own
// (site-header-<width>-<look>.png, site-footer-<width>-<look>.png), the open
// Menu at 390 pixels (site-menu-390-<look>.png) and, with /about/, About's
// part on who builds SafeOS (about-builders-<width>-<look>.png). The
// dashboard's link to the Security page is checked with the dashboard, below.
//
// When /setup/ is captured, both versions also capture the page setup's last
// key opens after "Watch for your lost pet" and after "Start watching"
// (setup-end-<way>-<width>-<look>.png, at 390 and 1280 px), and step 2 with
// that key before it is pressed (setup-key-<way>-<width>-<look>.png).
//
// When /dashboard/ is captured, both versions also capture the dashboard as a
// person who has finished setup sees it (dashboard-setup-<width>-<look>.png).
// The pull request's own build then checks that each of the four ways to
// watch is visible at each width and opens its page, whose own heading
// carries the row's name.
//
// When /history/ is captured, both versions also capture History holding
// alerts with kept pictures at 390 and 1280 pixels: its first screen, the
// select state with its bar, Clear history's panel and Delete alert's
// question (history-<first|select|clear|question>-<width>-<look>.png).
//
// When /monitor/ is captured, both versions also capture the watch's first
// screen on a device whose setup chose Lost & Found, with no pet saved and
// with a pet of three photos (monitor-lost-found-<none|pet>-<width>-<look>.png);
// the pull request's own build is checked to show Lost and Found checked with
// "No pet saved" or the pet's count of photos.
//
// When /setup/ is captured, both versions also capture setup with the camera
// refused (setup-camera-refused-<width>-<look>.png): the two-step setup names
// the block on its first step, the earlier six-step setup on its camera step
// after a request. The pull request's own build walks setup's two steps in
// the job Walk setup (scripts/setup-checks.mjs).
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { skipsInBase } from './base-routes.mjs';
import { waitForPaintedRuns } from './painted-runs.mjs';
import { captureWatchPages } from './watch-page-captures.mjs';

const [baseUrl, outDir, ...routes] = process.argv.slice(2);
const playbackOnly = routes.length === 1 && routes[0] === '--home-playback';
if (!baseUrl || !outDir || routes.length === 0) {
  console.error('usage: capture-pictures.mjs <base-url> <out-dir> <route> [<route> ...]');
  process.exit(2);
}

// One width for each layout: phone, tablet, desktop and wide.
const WIDTHS = [
  { width: 390, height: 844, isMobile: true },
  { width: 820, height: 800, isMobile: false },
  { width: 1280, height: 800, isMobile: false },
  { width: 1920, height: 1080, isMobile: false },
];
const LOOKS = ['light', 'dark'];

// A window opened here keeps nothing on disk, and a headless browser reads
// notifications as blocked; the dashboard says each of the two to a person.
// A picture stands for a person's own window, so the page is told that its
// storage is kept and that notifications are allowed.
const OWN_WINDOW = () => {
  try { sessionStorage.setItem('safeos-window-storage', 'kept'); } catch (e) { /* storage refused */ }
  try {
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
  } catch (e) { /* this browser has no notifications */ }
};

function slug(route) {
  const s = route.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9]+/g, '-');
  return s || 'home';
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let failures = 0;
try {
  const homeChecks = process.env.PICTURE_VERSION === 'after' && (routes.includes('/') || playbackOnly)
    ? await import('./home-checks.mjs')
    : null;
  let runs;
  if (homeChecks) {
    const response = await fetch(new URL('/home/runs/runs.json', baseUrl));
    if (!response.ok) throw Error('Missing exported home recordings');
    ({ runs } = await response.json());
  }
  if (homeChecks && !playbackOnly) {
    const { checkHeaders } = await import('./header-checks.mjs');
    failures += await checkHeaders(browser, baseUrl);
  }
  if (routes.includes('/') || playbackOnly) {
    failures += await captureHomeFirst(browser, baseUrl, outDir, homeChecks, runs);
  }
  if (playbackOnly) {
    await browser.close();
    process.exit(failures > 0 ? 1 : 0);
  }
  failures += await captureWatchPages(browser, baseUrl, outDir, routes, finishedSetupContext);
  if (homeChecks) {
    failures += await homeChecks.checkHomePage(browser, baseUrl, outDir);
    const { checkHomeRuns, checkRunPolicies } = await import('./home-run-checks.mjs');
    failures += await checkHomeRuns(browser, baseUrl, runs);
    failures += await checkRunPolicies(browser, baseUrl, runs);
  }
  for (const route of routes) {
    for (const size of WIDTHS) {
      for (const look of LOOKS) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          isMobile: size.isMobile,
          hasTouch: size.isMobile,
          colorScheme: look,
          deviceScaleFactor: 1,
        });
        await context.addInitScript(OWN_WINDOW);
        if (route === '/export/') {
          // Render the signed-in server export screen in both base and head builds.
          await context.addInitScript(() => {
            localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'https://pictures.example.test' }));
            localStorage.setItem('safeos-auth', JSON.stringify({ state: {
              isInitialized: true, isAuthenticated: true, sessionToken: 'picture-session',
            }, version: 0 }));
          });
          await context.route('https://pictures.example.test/**', request => request.fulfill({
            contentType: 'application/json', body: JSON.stringify({ status: 'ok', data: {
              sessionId: 'picture-session', token: 'picture-token', isGuest: false,
              expiresAt: '2099-01-01T00:00:00Z', profile: {
                id: 'picture-person', displayName: 'Picture person', preferences: {}, notificationSettings: {},
              },
            } }),
          }));
          await context.route('https://pictures.example.test/api/export/**', request => request.fulfill({
            contentType: 'application/json',
            headers: {
              'Content-Disposition': 'attachment; filename="safeos-profile.json"',
              'Access-Control-Expose-Headers': 'Content-Disposition',
            },
            body: JSON.stringify({ success: true, data: {
              monitoringSettingsOmitted: 2,
              notificationSettingsOmitted: 1,
              profile: { notification_settings: null },
              monitoringProfiles: [
                { id: 'picture-profile-one', settings: null },
                { id: 'picture-profile-two', settings: null },
              ],
            } }),
          }));
        }
        const page = await context.newPage();
        const url = new URL(route, baseUrl).toString();
        const file = path.join(outDir, `${slug(route)}-${size.width}-${look}.png`);
        try {
          const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
          if (!response || !response.ok()) {
            // The base build of a pull request that adds a page has no such
            // page: it is noted and skipped, not failed. A page the base
            // commit holds fails (scripts/base-routes.mjs).
            if (response && skipsInBase({ route, status: response.status(), version: process.env.PICTURE_VERSION, appDir: process.cwd() })) {
              console.log(`not in the base build: ${route}`);
              continue;
            }
            throw new Error(`HTTP ${response ? response.status() : 'no response'}`);
          }
          if (route === '/export/') {
            await page.getByRole('button', { name: 'Download Export' }).waitFor();
            const exportContent = page.locator('#main-content > div').filter({
              has: page.getByRole('heading', { name: 'Export Data', exact: true }),
            });
            await exportContent.screenshot({ path: file, style: 'nav { visibility: hidden !important; }' });
            await page.getByRole('button', { name: /Profile & Settings/ }).click();
            await Promise.all([
              page.waitForEvent('download'),
              page.getByRole('button', { name: 'Download Export' }).click(),
            ]);
            await page.getByText(/Downloaded safeos-profile.json/).waitFor();
            const noticeFile = path.join(outDir, `export-notice-${size.width}-${look}.png`);
            await exportContent.screenshot({ path: noticeFile, style: 'nav { visibility: hidden !important; }' });
            console.log(`captured ${noticeFile}`);
          } else if (route === '/privacy/') {
            await page.locator('#main-content').screenshot({ path: file, style: 'nav { visibility: hidden !important; }' });
          } else {
            const shot = { path: file, fullPage: true };
            // A use page's run is captured once it shows a painted picture, never an empty frame.
            await waitForPaintedRuns(page);
            if (route === '/' && homeChecks) {
              await homeChecks.loadHomeQr(page);
              await homeChecks.screenshotWithHomeQr(page, shot);
            } else {
              await page.screenshot(shot);
            }
          }
          console.log(`captured ${file}`);
          // The public header, the footer and the open Menu on their own, and
          // About's part on who builds SafeOS, so the two versions read side
          // by side. The footer's pictures load when it comes into view. The
          // bars fixed to the screen would cover a part taller than it, so
          // they are left out of the pictures of a part.
          const noBars = 'nav[aria-label="Site"], nav[aria-label="Mobile navigation"] { visibility: hidden !important; }';
          if (route === '/') {
            await page.locator('nav[aria-label="Site"]').screenshot({ path: path.join(outDir, `site-header-${size.width}-${look}.png`) });
            const footer = page.locator('footer.site-footer');
            await footer.scrollIntoViewIfNeeded();
            await page.waitForFunction(() => [...document.querySelectorAll('footer.site-footer img')]
              .filter((image) => getComputedStyle(image).display !== 'none').every((image) => image.complete), null, { timeout: 15_000 });
            await footer.screenshot({ path: path.join(outDir, `site-footer-${size.width}-${look}.png`), style: noBars });
            if (size.width < 768) {
              await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
              await page.locator('nav[aria-label="Site"] button.site-header__menu-key').click();
              const menu = page.locator('#site-menu');
              await menu.waitFor({ timeout: 5_000 });
              await menu.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)).then(() => true));
              await page.screenshot({ path: path.join(outDir, `site-menu-${size.width}-${look}.png`) });
            }
          }
          if (route === '/about/') {
            const builders = page.locator('section').filter({ has: page.getByRole('heading', { name: /Who builds SafeOS|Built by Frame\.dev/ }) }).first();
            await builders.scrollIntoViewIfNeeded();
            await page.waitForFunction((section) => [...section.querySelectorAll('img')]
              .filter((image) => getComputedStyle(image).display !== 'none').every((image) => image.complete), await builders.elementHandle(), { timeout: 15_000 });
            await builders.screenshot({ path: path.join(outDir, `about-builders-${size.width}-${look}.png`), style: noBars });
          }
          // The Guides page's People in View part, opened, so its steps and tips read side by side.
          if (route === '/tutorials/') {
            const people = page.locator('#security-mode');
            await people.getByRole('button').first().click();
            await people.getByText('Reviewing Saved Pictures', { exact: true }).waitFor({ timeout: 5_000 });
            await people.evaluate((part) => Promise.all(part.getAnimations({ subtree: true }).map((animation) => animation.finished)));
            await people.screenshot({ path: path.join(outDir, `tutorials-people-${size.width}-${look}.png`), style: noBars });
          }
          // A use page's first screen before anything plays (reduced motion), down to its run's
          // caption: the run's first picture, which on the nap, pet and elderly parent pages is
          // Watching's alert still (uses-<use>-still-<width>-<look>.png).
          if (/^\/uses\/[a-z-]+\/$/.test(route) && await page.locator('section[data-run]').count()) {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.reload({ waitUntil: 'networkidle', timeout: 60_000 });
            const shown = await waitForPaintedRuns(page);
            for (const { run, shows, src } of shown) {
              if (shows !== 'still') throw new Error(`${route}: the run ${run} played under reduced motion`);
              if (process.env.PICTURE_VERSION === 'after' && run === 'watching' && !/-alert\.webp$/.test(src)) {
                throw new Error(`${route}: the Watching run's first picture is ${src}, not its alert still`);
              }
            }
            const bottom = await page.locator('section[data-run]').first().evaluate((section) => Math.ceil(section.getBoundingClientRect().bottom + scrollY) + 16);
            const still = path.join(outDir, `${slug(route)}-still-${size.width}-${look}.png`);
            await page.screenshot({ path: still, fullPage: true, clip: { x: 0, y: 0, width: size.width, height: bottom } });
            console.log(`captured ${still}`);
          }
        } catch (err) {
          failures += 1;
          console.error(`failed ${url} at ${size.width} ${look}: ${err.message}`);
        } finally {
          await context.close();
        }
      }
    }
  }
  if (homeChecks) {
    failures += await checkFirstVisit(browser, baseUrl, outDir);
    failures += await checkHomeUseSetup(browser, baseUrl);
  }
  // The app's own pages, for the pull request's own build. The base build
  // has no such file, so it is loaded only here.
  if (process.env.PICTURE_VERSION === 'after') {
    const { checkApp } = await import('./app-checks.mjs');
    failures += await checkApp(browser, baseUrl, outDir);
  }
  if (routes.includes('/history/')) {
    failures += await captureHistoryStates(browser, baseUrl, outDir);
  }
  if (routes.includes('/dashboard/')) {
    failures += await captureDashboardAfterSetup(browser, baseUrl, outDir);
    if (process.env.PICTURE_VERSION === 'after') failures += await checkModeLinks(browser, baseUrl, outDir);
  }
  // Setup with the camera refused, in both versions; the pull request's own build walks setup in scripts/app-checks.mjs.
  if (routes.includes('/setup/')) {
    failures += await captureCameraStepRefused(browser, baseUrl, outDir);
    failures += await captureSetupEnd(browser, baseUrl, outDir);
  }
  // Exercise the real database lifecycle in fresh contexts. The base build has
  // no notice, so its pictures show the same screen while the upgrade waits.
  if (routes.includes('/monitor/')) {
    for (const scenario of ['updated', 'blocked', 'failed']) {
      for (const size of WIDTHS) {
        for (const look of LOOKS) {
          const context = await browser.newContext({
            viewport: { width: size.width, height: size.height },
            isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look,
          });
          const page = await context.newPage();
          try {
            if (scenario === 'blocked') {
              await page.addInitScript(() => {
                const request = indexedDB.open('safeos-guardian', 4);
                request.onsuccess = () => { window.pictureOldDatabase = request.result; };
              });
            }
            if (scenario === 'failed') {
              // A version 4 history with one alert, whose upgrade cannot rewrite it.
              await page.addInitScript(() => {
                const request = indexedDB.open('safeos-guardian', 4);
                request.onupgradeneeded = () => {
                  const alerts = request.result.createObjectStore('alert_cache', { keyPath: 'id' });
                  alerts.createIndex('by-stream', 'streamId');
                  alerts.createIndex('by-created', 'createdAt');
                  alerts.put({ id: 'picture-saved', streamId: 'camera', severity: 'low', message: 'Saved before the update',
                    monitoring: true, acknowledged: false, createdAt: '2026-10-01T00:00:00.000Z' });
                };
                request.onsuccess = () => {
                  request.result.onversionchange = () => request.result.close();
                  request.result.close();
                };
                IDBCursor.prototype.update = () => { throw new DOMException('No space left', 'QuotaExceededError'); };
              });
            }
            await page.goto(new URL('/monitor/', baseUrl).toString(), { waitUntil: 'networkidle' });
            if (scenario === 'updated') {
              await page.evaluate(() => new Promise((resolve, reject) => {
                const observer = indexedDB.open('safeos-guardian');
                observer.onerror = () => reject(observer.error);
                observer.onsuccess = () => {
                  const version = observer.result.version;
                  observer.result.close();
                  const newer = indexedDB.open('safeos-guardian', version + 1);
                  newer.onsuccess = () => { newer.result.close(); resolve(); };
                  newer.onblocked = () => resolve();
                  newer.onerror = () => reject(newer.error);
                };
              }));
            }
            if (process.env.PICTURE_VERSION === 'after') {
              await page.getByRole('button', { name: 'Reload SafeOS' }).waitFor();
              const notice = page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Reload SafeOS' }) });
              const words = scenario === 'blocked' ? 'Close other SafeOS tabs'
                : scenario === 'failed' ? 'SafeOS could not finish updating your saved history, so it is not shown in this tab.'
                  : 'updated in another tab';
              if (!(await notice.textContent()).includes('Until you reload, new alerts in this tab are shown but not saved, and acknowledging, dismissing or clearing alerts is not saved.')) throw new Error('Missing unsaved-alert disclosure');
              if (scenario !== 'failed' && !(await notice.textContent()).includes('Everything already saved comes back as it was after you reload.')) throw new Error('Missing unsaved-alert disclosure');
              if (!(await notice.textContent()).includes(words)) throw new Error('Missing database update guidance');
              const contrast = await notice.evaluate(element => {
                const luminance = color => {
                  const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
                    const channel = value / 255;
                    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
                  });
                  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
                };
                const foreground = luminance(getComputedStyle(element.querySelector('p')).color);
                const background = luminance(getComputedStyle(element).backgroundColor);
                return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
              });
              if (contrast < 4.5) throw new Error(`Database notice contrast ${contrast.toFixed(2)} is below 4.5`);
            }
            await page.locator('#main-content').screenshot({ path: path.join(outDir, `monitor-${scenario}-${size.width}-${look}.png`),
              style: 'nav { visibility: hidden !important; }' });
          } catch (err) {
            failures += 1;
            console.error(`failed monitor ${scenario} at ${size.width} ${look}: ${err.message}`);
          } finally {
            await context.close();
          }
        }
      }
    }
    failures += await captureLostAndFoundWatch(browser, baseUrl, outDir);
    failures += await captureWatchStates(browser, baseUrl, outDir);
  }
  // A profile save of a server session that the server does not take, and one of a browser-only
  // session that this browser cannot write. The base build shows its own words for the same saves;
  // in the head build CI checks the words.
  const saves = [
    ...(routes.includes('/settings/notifications/') ? [
      { name: 'notifications-server-refused', route: '/settings/notifications/', button: 'Save changes',
        browserOnly: false, localFails: false,
        words: 'The server did not take the change. Save again when you are connected.' },
      { name: 'notifications-not-saved', route: '/settings/notifications/', button: 'Save changes',
        browserOnly: true, localFails: true,
        words: 'Notification settings were not saved. Try again.' },
    ] : []),
  ];
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Session-Token',
  };
  for (const save of saves) {
    for (const size of WIDTHS) {
      for (const look of LOOKS) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look,
        });
        await context.addInitScript(({ localFails }) => {
          // With a server and its socket address saved, the dashboard starts the session.
          localStorage.setItem('safeos_backend_config', JSON.stringify({
            apiUrl: 'https://pictures.example.test', wsUrl: 'wss://pictures.example.test/ws' }));
          // A returning person, so the dashboard opens without the first-run screens.
          localStorage.setItem('safeos-onboarding', JSON.stringify({ state: {
            isComplete: true, selectedScenario: 'pet',
            acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
          }, version: 0 }));
          localStorage.setItem('guardian-onboarding-complete', 'true');
          if (localFails) {
            // This browser cannot write the profile cache, as when storage is full.
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (...args) {
              if (this.name === 'profile_cache') throw new DOMException('No space left', 'QuotaExceededError');
              return put.apply(this, args);
            };
          }
        }, { localFails: save.localFails });
        await context.route('https://pictures.example.test/**', request => {
          const method = request.request().method();
          if (method === 'OPTIONS') return request.fulfill({ status: 204, headers: cors });
          // The server refuses the profile change.
          if (method === 'PATCH') return request.fulfill({ status: 500, headers: cors,
            contentType: 'application/json', body: JSON.stringify({ success: false }) });
          // For a browser-only session the server does not make the session, so the tab makes a guest
          // session in this browser.
          if (method === 'POST' && save.browserOnly) return request.fulfill({ status: 500, headers: cors,
            contentType: 'application/json', body: '{"success":false}' });
          // The server is up and answers the session route; its other reads find nothing.
          const pathname = new URL(request.request().url()).pathname;
          if (pathname === '/health') return request.fulfill({ headers: cors, contentType: 'application/json', body: '{"status":"ok"}' });
          if (!pathname.startsWith('/api/auth/session')) {
            return request.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"success":false}' });
          }
          return request.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ status: 'ok', data: {
            sessionId: 'picture-session', token: 'picture-token', isGuest: false, expiresAt: '2099-01-01T00:00:00Z',
            profile: { id: 'picture-person', displayName: 'Picture person', avatarUrl: null,
              preferences: { defaultScenario: 'pet', motionSensitivity: 0.5, audioSensitivity: 0.5, alertVolume: 0.7, theme: 'system' },
              notificationSettings: { browserPush: true, sms: false, telegram: false, emailDigest: false,
                quietHoursStart: null, quietHoursEnd: null } },
          } }) });
        });
        const page = await context.newPage();
        // What the page asked the fixture server, reported when a capture fails.
        const asked = [];
        page.on('requestfinished', async request => {
          if (!request.url().startsWith('https://pictures.example.test/')) return;
          const response = await request.response().catch(() => null);
          asked.push(`${request.method()} ${new URL(request.url()).pathname} ${response ? response.status() : '-'}`);
        });
        page.on('pageerror', error => asked.push(`page error: ${error.message}`));
        page.on('requestfailed', request => {
          if (request.url().startsWith('https://pictures.example.test/')) {
            asked.push(`${request.method()} ${new URL(request.url()).pathname} failed: ${request.failure()?.errorText}`);
          }
        });
        const file = path.join(outDir, `${save.name}-${size.width}-${look}.png`);
        try {
          // The settings pages do not start a session themselves: the dashboard does, then the page
          // is opened inside the app, so the profile stays in memory as when a person clicks there.
          const sessionMade = page.waitForResponse(response => response.url().endsWith('/api/auth/session')
            && response.request().method() === 'POST', { timeout: 60_000 });
          await page.goto(new URL('/dashboard/', baseUrl).toString(), { waitUntil: 'load', timeout: 60_000 });
          await sessionMade;
          // The session is saved in this browser before the tab holds it.
          await page.waitForTimeout(1_000);
          await page.locator('a[href="/settings/"]:visible, a[href="/settings"]:visible').first().click();
          // Settings links to Notifications (the base build's section link, the list's row in
          // this one); the press waits until the page has mounted, with no value still loading.
          await page.locator('a[href^="/settings/notifications"]:visible').first().waitFor({ timeout: 20_000 });
          await page.waitForFunction(() => !document.querySelector('.set-row__loading'), null, { timeout: 20_000 });
          if (save.route === '/settings/notifications/') {
            await page.locator('a[href^="/settings/notifications"]:visible').first().click();
          }
          await page.getByRole('button', { name: save.button, exact: true }).click({ timeout: 20_000 });
          const message = process.env.PICTURE_VERSION === 'after'
            ? page.getByText(save.words, { exact: true })
            : page.getByText(/^(Notification settings|Saved |Settings saved|Failed to save|The server did not take)/);
          await message.first().waitFor({ timeout: 10_000 });
          // The whole page, so the message shows wherever it sits. The site's fixed bars are left out,
          // since the Settings message sits at the top right, where the top bar covers it.
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: file, fullPage: true, style: 'nav.fixed, nav[aria-label="App"], nav.phone-bar { display: none !important; }' });
          console.log(`captured ${file}`);
        } catch (err) {
          failures += 1;
          console.error(`failed ${save.name} at ${size.width} ${look}: ${err.message}`);
          console.error(`  at ${page.url()}; asked: ${JSON.stringify(asked)}`);
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}
process.exit(failures > 0 ? 1 : 0);

// -----------------------------------------------------------------------------
// First-visit checks (pull request build only)
// -----------------------------------------------------------------------------

// WCAG contrast of an element's text against the colour behind it, with
// translucent text and backgrounds composited over the layers beneath.
function contrastOf(locator) {
  return locator.evaluate((element) => {
    const parse = (value) => {
      const n = value.match(/[\d.]+/g).map(Number);
      return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
    };
    const over = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const background = parse(getComputedStyle(node).backgroundColor);
      if (background.a > 0) layers.push(background);
      if (background.a >= 1) break;
    }
    let background = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) background = over(layer, background);
    const text = over(parse(getComputedStyle(element).color), background);
    const luminance = (c) => [c.r, c.g, c.b]
      .map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; })
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const a = luminance(text);
    const b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

async function captureHomeFirst(browser, baseUrl, outDir, homeChecks, runs) {
  let failures = 0;
  for (const [width, height] of [[390, 844], [1024, 800], [1440, 900]]) {
    for (const look of LOOKS) {
      const context = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: 'no-preference',
        colorScheme: look, isMobile: width === 390, hasTouch: width === 390,
      });
      try {
        const page = await context.newPage();
        const home = new URL('/', baseUrl).href;
        const release = new Map();
        // The runs with a poster and a playing frame of their own, where the build has them.
        const pictured = ['lost-found', 'watching'].filter((id) => runs?.some((run) => run.id === id));
        if (runs) {
          for (const id of pictured) {
            const held = new Promise((resolve) => release.set(id, resolve));
            await context.route('**/home/runs/' + id + '-*.mp4', async (route) => {
              await held;
              await route.continue().catch(() => {});
            });
          }
        }
        try {
          await page.mouse.move(0, 0);
          await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 60_000 });
          await page.evaluate(() => document.fonts.ready);
          if (width >= 1024) {
            await page.locator('nav[aria-label="Site"]').screenshot({
              path: path.join(outDir, `site-header-${width}-${look}.png`), scale: 'css',
            });
          }
          if (width === 1024) continue;
          if (runs) {
            await page.waitForFunction(() => {
              const image = document.querySelector('.home-run__poster img');
              return image?.complete && image.naturalWidth > 0 && !image.closest('picture').hidden;
            }, null, { timeout: 15000 });
          } else {
            await page.waitForLoadState('networkidle');
          }
          const save = (name) => page.screenshot({
            path: path.join(outDir, name), scale: 'device', caret: 'hide',
          });
          const first = 'home-first-' + width + '-' + look + '.png';
          await save(first);
          console.log('captured ' + first);
          if (!runs) continue;

          // Each run plays in its own player; the picture is taken with that player in view.
          for (const id of pictured) {
            const player = page.locator('[data-player="' + id + '"]');
            await player.scrollIntoViewIfNeeded();
            await page.waitForFunction((id) => {
              const image = document.querySelector('[data-player="' + id + '"] .home-run__poster img');
              return image?.currentSrc.includes('/' + id + '-') && image.complete
                && image.naturalWidth > 0 && !image.closest('picture').hidden;
            }, id, { timeout: 15000 });
            await save('home-' + id + '-' + width + '-' + look + '.png');

            const run = runs.find((entry) => entry.id === id);
            const variant = run.variants.square[look];
            if (variant.pictureAt === undefined && (width !== 1440 || look !== 'dark')) continue;
            const { waitForPlaying } = await import('./home-run-checks.mjs');
            release.get(id)();
            if (id === 'watching' && variant.motionOverAt !== undefined && look === 'dark') {
              await waitForPlaying(page, id, variant.motionOverAt + 0.16, 15000);
              await save('home-watching-motion-' + width + '-' + look + '.png');
            }
            // Follow real playback so the screenshot holds a painted frame
            // after the alert picture appears.
            const at = variant.pictureAt === undefined ? (id === 'watching' ? 8.3 : 4)
              : run.seconds - 1.5;
            await waitForPlaying(page, id, at, 15000);
            await player.locator('video').evaluate((movie) => new Promise((resolve, reject) => {
              const callback = movie.requestVideoFrameCallback(() => {
                clearTimeout(timeout);
                resolve();
              });
              const timeout = setTimeout(() => {
                movie.cancelVideoFrameCallback(callback);
                reject(new Error('The video did not present a playback frame'));
              }, 5000);
            }));
            await save('home-' + id + '-playing-' + width + '-' + look + '.png');
          }
        } finally {
          for (const resume of release.values()) resume();
        }

        if (playbackOnly) continue;

        const hideBar = 'nav[aria-label="Site"] { visibility: hidden !important; }';
        const picture = async (locator, name) => {
          const file = `home-${name}-${width}-${look}.png`;
          // Use document coordinates so a section can extend below the viewport.
          const clip = await locator.evaluate((section) => {
            const rect = section.getBoundingClientRect();
            const x = Math.floor(rect.left + window.scrollX);
            const y = Math.floor(rect.top + window.scrollY);
            return {
              x, y,
              width: Math.ceil(rect.right + window.scrollX) - x,
              height: Math.ceil(rect.bottom + window.scrollY) - y,
            };
          });
          const shot = {
            path: path.join(outDir, file), clip, fullPage: true, scale: 'device',
            style: hideBar, caret: 'hide', timeout: 15_000,
          };
          if (name === 'device') await homeChecks.screenshotWithHomeQr(page, shot);
          else await page.screenshot(shot);
          console.log(`captured ${file}`);
        };
        if ((width === 390 && look === 'light') || (width === 1440 && look === 'dark')) {
          await picture(page.locator('.home-diagram'), 'how-it-works');
        }
        if (width === 1440 && look === 'dark') {
          const lostAndFound = page.locator('[data-card="lost-found"]');
          await lostAndFound.locator('summary').press('Space');
          await picture(lostAndFound, 'lost-and-found');
        }
        if (width === 390 || look === 'dark') {
          await homeChecks.loadHomeQr(page);
          await picture(page.locator('#one-device'), 'device');
        }
        if (width === 1440 && look === 'dark') {
          await picture(page.locator('#uses'), 'uses');
          await picture(page.locator('section:has(.home-closing)'), 'closing');
        }
      } catch (error) {
        failures += 1;
        console.error(`failed home pictures at ${width} px, ${look}: ${error.message}`);
      } finally {
        await context.close();
      }
    }
  }
  return failures;
}

async function checkFirstVisit(browser, baseUrl, outDir) {
  const HEADER_WIDTHS = [320, 360, 390, 430, 480, 768, 820, 1024, 1280];
  const problems = [];
  const home = new URL('/', baseUrl).toString();

  // The visitor header: one row, every control on screen, no text under
  // 16 px, targets 44 px tall (the look switch and Menu 44 px wide too).
  for (const width of HEADER_WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 800 },
      isMobile: width < 768,
      hasTouch: width < 768,
      colorScheme: 'light',
    });
    const page = await context.newPage();
    try {
      await page.goto(home, { waitUntil: 'networkidle', timeout: 60_000 });
      const header = page.locator('nav[aria-label="Site"]');
      const found = await header.evaluate((nav, phone) => {
        const out = [];
        const row = nav.firstElementChild;
        const rowBox = row.getBoundingClientRect();
        const screenWidth = document.documentElement.clientWidth;
        if (rowBox.height > 64.5) out.push(`row is ${Math.round(rowBox.height)} px tall`);
        const controls = [...row.querySelectorAll('a, button')].filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
        });
        if (phone && !controls.some((el) => el.classList.contains('look-switch'))) out.push('the look switch is missing');
        if (phone && !controls.some((el) => el.classList.contains('site-header__menu-key'))) out.push('Menu is missing');
        for (const el of controls) {
          const box = el.getBoundingClientRect();
          const name = el.getAttribute('aria-label') || el.textContent.trim() || el.tagName;
          if (box.left < -0.5 || box.right > screenWidth + 0.5) {
            out.push(`${name} runs off the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${screenWidth})`);
          }
          if (box.top < rowBox.top - 0.5 || box.bottom > rowBox.bottom + 0.5) out.push(`${name} is outside the row`);
          if (box.height < 43.5 || (el.tagName === 'BUTTON' && box.width < 43.5)) {
            out.push(`${name} is ${Math.round(box.width)} by ${Math.round(box.height)} px`);
          }
        }
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const words = walker.currentNode.textContent.trim();
          const parent = walker.currentNode.parentElement;
          if (!words || parent.getBoundingClientRect().width === 0) continue;
          const size = parseFloat(getComputedStyle(parent).fontSize);
          if (size < 16) out.push(`"${words}" is ${size} px`);
        }
        return out;
      }, width < 768);
      for (const p of found) problems.push(`header at ${width} px: ${p}`);
      console.log(`checked header at ${width} px`);
    } catch (err) {
      problems.push(`header at ${width} px: ${err.message}`);
    } finally {
      await context.close();
    }
  }

  for (const look of LOOKS) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: look,
    });
    const page = await context.newPage();
    try {
      await page.goto(home, { waitUntil: 'networkidle', timeout: 60_000 });

      // The headline: body text and headings read at 12 to 1 or more.
      const headline = page.getByRole('heading', { level: 1, name: 'Open a web page on an old phone and it watches for your lost pet', exact: true });
      const headlineRatio = await contrastOf(headline);
      if (headlineRatio < 12) problems.push(`${look}: the headline's contrast ${headlineRatio.toFixed(2)} is below 12`);

      // No notification prompt on a first visit, however long it stays.
      await page.waitForTimeout(6_000);
      if (await page.getByText('Enable notifications').count()) {
        problems.push(`${look}: the home page shows a notification prompt before setup`);
      }

      // The look switch changes the page, not only its icon.
      const other = look === 'light' ? 'dark' : 'light';
      const before = await page.evaluate(() => document.documentElement.className);
      if (!before.split(/\s+/).includes(look)) problems.push(`${look}: the page starts as "${before}"`);
      await page.getByRole('button', { name: `Switch to the ${other} look`, exact: true }).click();
      await page.waitForFunction((want) => document.documentElement.classList.contains(want), other, { timeout: 5_000 })
        .catch(() => problems.push(`${look}: the look switch left the page as "${before}"`));
      await page.screenshot({ path: path.join(outDir, `home-after-theme-button-390-${look}.png`) });
      console.log(`checked first visit in the ${look} look`);
    } catch (err) {
      problems.push(`first visit in the ${look} look: ${err.message}`);
    } finally {
      await context.close();
    }
  }

  // The Menu on a short phone screen: its last row is on screen or reachable
  // by scrolling the Menu itself (a fixed header cannot be reached by
  // scrolling the page); Escape closes it; focus goes back to the Menu key
  // whenever it closes.
  {
    const context = await browser.newContext({
      viewport: { width: 320, height: 480 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'light',
    });
    const page = await context.newPage();
    try {
      await page.goto(home, { waitUntil: 'networkidle', timeout: 60_000 });
      const toggle = page.locator('nav[aria-label="Site"] button[aria-controls="site-menu"]');
      const menu = page.locator('#site-menu');
      await toggle.click();
      await menu.waitFor({ timeout: 5_000 });
      // The picture shows the Menu as a visitor reads it, after its fade.
      await menu.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)).then(() => true));
      const drawn = await menu.evaluate((element) => ({
        opacity: getComputedStyle(element).opacity,
        fading: element.getAnimations().filter((animation) => animation.playState === 'running').length,
      }));
      if (drawn.opacity !== '1' || drawn.fading !== 0) {
        problems.push(`menu at 320 by 480: the open Menu is pictured while its panel fades in (opacity ${drawn.opacity})`);
      }
      await page.screenshot({ path: path.join(outDir, 'menu-open-320x480-light.png') });
      const last = await menu.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
        const controls = [...element.querySelectorAll('a, button')];
        const box = controls[controls.length - 1].getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, height: window.innerHeight, name: controls[controls.length - 1].textContent.trim() };
      });
      if (last.bottom > last.height + 0.5 || last.top < 0) {
        problems.push(`menu at 320 by 480: "${last.name}" sits at ${Math.round(last.top)} to ${Math.round(last.bottom)} px of ${last.height} and the menu does not scroll to it`);
      }
      await page.screenshot({ path: path.join(outDir, 'menu-scrolled-320x480-light.png') });
      await menu.locator('a, button').last().focus();
      await page.keyboard.press('Escape');
      if (await menu.isVisible()) problems.push('menu at 320 by 480: Escape leaves the menu open');
      else if (!(await toggle.evaluate((element) => element === document.activeElement))) {
        problems.push('menu at 320 by 480: after Escape, focus is not on the Menu key');
      }
      if ((await toggle.getAttribute('aria-expanded')) !== 'false') problems.push('menu at 320 by 480: the closed Menu key is still marked as open');
      console.log('checked the Menu at 320 by 480');
    } catch (err) {
      problems.push(`menu at 320 by 480: ${err.message}`);
    } finally {
      await context.close();
    }
  }

  // The Test Alerts page's alert key plays the generated alert: its two tones
  // start on a running audio context, signal reaches the speakers, and the
  // page asks for no sound file.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    await context.addInitScript(() => {
      // peak: the largest sample that reached the context's destination;
      // gainPeak: the largest value of a gain connected to the destination.
      const heard = { started: 0, contexts: new Set(), peak: 0, gainPeak: 0 };
      window.pictureAudio = heard;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        heard.started += 1;
        heard.contexts.add(this.context);
        return start.apply(this, args);
      };

      // Everything the page connects to a context's destination goes through
      // one bus per context instead; the bus feeds the destination and an
      // analyser. A node that is disconnected, or a gain held at zero, gives
      // the analyser nothing but zeros.
      const connect = AudioNode.prototype.connect;
      const buses = new Map();
      const toDestination = new Set();
      const busFor = (audio) => {
        if (!buses.has(audio)) {
          const bus = audio.createGain();
          const analyser = audio.createAnalyser();
          const sink = audio.createGain();
          sink.gain.value = 0;
          connect.call(bus, audio.destination);
          connect.call(bus, analyser);
          // The analyser feeds a silent sink, so the graph pulls it.
          connect.call(analyser, sink);
          connect.call(sink, audio.destination);
          const samples = new Float32Array(analyser.fftSize);
          setInterval(() => {
            analyser.getFloatTimeDomainData(samples);
            for (const sample of samples) heard.peak = Math.max(heard.peak, Math.abs(sample));
            for (const node of toDestination) {
              if (node instanceof GainNode) heard.gainPeak = Math.max(heard.gainPeak, node.gain.value);
            }
          }, 10);
          buses.set(audio, bus);
        }
        return buses.get(audio);
      };
      AudioNode.prototype.connect = function (target, ...rest) {
        if (target instanceof AudioDestinationNode) {
          toDestination.add(this);
          return connect.call(this, busFor(this.context), ...rest);
        }
        return connect.call(this, target, ...rest);
      };
      const disconnect = AudioNode.prototype.disconnect;
      AudioNode.prototype.disconnect = function (...args) {
        if (args.length === 0 || args[0] instanceof AudioDestinationNode) toDestination.delete(this);
        if (args[0] instanceof AudioDestinationNode) return disconnect.call(this, busFor(this.context), ...args.slice(1));
        return disconnect.apply(this, args);
      };
    });
    const soundFiles = [];
    context.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/sounds/')) soundFiles.push(new URL(request.url()).pathname);
    });
    const page = await context.newPage();
    try {
      await page.goto(new URL('/settings/test-alerts/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
      const soundTests = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Sound Tests', exact: true }) });
      await soundTests.getByRole('button', { name: /^alert$/i }).click();
      await page.waitForFunction(() => window.pictureAudio.started >= 2, null, { timeout: 5_000 }).catch(() => {});
      // Give a file request that the press starts time to show.
      await page.waitForTimeout(1_000);
      const heard = await page.evaluate(() => ({
        started: window.pictureAudio.started,
        states: [...window.pictureAudio.contexts].map((audio) => audio.state),
        peak: window.pictureAudio.peak,
        gainPeak: window.pictureAudio.gainPeak,
      }));
      const states = heard.states.join(', ') || 'none';
      if (heard.started < 2) problems.push(`alert sound: ${heard.started} tones started, the alert has 2`);
      if (heard.states.length === 0 || heard.states.some((state) => state !== 'running')) {
        problems.push(`alert sound: audio context state is ${states}, not running`);
      }
      if (!(heard.peak > 0)) {
        problems.push(`alert sound: every sample that reached the speakers was zero (largest connected gain ${heard.gainPeak})`);
      }
      if (soundFiles.length) problems.push(`alert sound: the page asked for ${soundFiles.join(', ')}`);
      console.log(`checked the alert sound: ${heard.started} tones started, audio context ${states}, largest sample ${heard.peak.toFixed(3)}, largest connected gain ${heard.gainPeak}, ${soundFiles.length} sound files asked for`);
    } catch (err) {
      problems.push(`alert sound: ${err.message}`);
    } finally {
      await context.close();
    }
  }

  for (const p of problems) console.error(`failed first-visit check: ${p}`);
  return problems.length;
}

// -----------------------------------------------------------------------------
// The watch with Lost and Found chosen
// -----------------------------------------------------------------------------

// Saves Miso, a pet with three photos, into this browser's database as the
// Lost & Found page saves one. The page must have opened the database first.
async function savePicturePet(page) {
  for (let tries = 0; tries < 60; tries += 1) {
    const ready = await page.evaluate(async () => {
      const known = await indexedDB.databases();
      if (!known.some((database) => database.name === 'safeos-guardian')) return false;
      return new Promise((resolve) => {
        const opening = indexedDB.open('safeos-guardian');
        opening.onerror = () => resolve(false);
        opening.onsuccess = () => {
          const has = opening.result.objectStoreNames.contains('subject_profile');
          opening.result.close();
          resolve(has);
        };
      });
    });
    if (ready) break;
    await page.waitForTimeout(500);
  }
  await page.evaluate(async () => {
    // A stand-in photo: a light floor with a brown and white dog's shape.
    const photo = (shift) => {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 240;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#d9c3a0';
      ctx.fillRect(0, 0, 240, 240);
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath();
      ctx.ellipse(120 + shift, 150, 70, 45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(120 + shift, 80, 38, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5f1ea';
      ctx.beginPath();
      ctx.ellipse(120 + shift, 95, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      return canvas.toDataURL('image/png');
    };
    const database = await new Promise((resolve, reject) => {
      const opening = indexedDB.open('safeos-guardian');
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    const saving = database.transaction('subject_profile', 'readwrite');
    saving.objectStore('subject_profile').put({
      id: 'picture-miso', name: 'Miso', type: 'pet', description: '',
      fingerprint: { id: 'picture-miso-fingerprint', name: 'Miso', colorHistogram: [], dominantColors: [],
        averageColor: { r: 138, g: 90, b: 43 }, colorVariance: 0, estimatedSizeRatio: 0.3, edgeSignature: [],
        referenceImages: [], createdAt: '2026-11-02T10:00:00.000Z' },
      referenceImages: [photo(0), photo(-20), photo(20)],
      createdAt: '2026-11-02T10:00:00.000Z', lastActiveAt: null, matchCount: 0,
    });
    await new Promise((resolve, reject) => {
      saving.oncomplete = resolve;
      saving.onerror = () => reject(saving.error);
    });
    database.close();
  });
}

// The watch's first screen with Lost and Found chosen, with no pet saved
// (monitor-lost-found-none-<width>-<look>.png) and with Miso
// (monitor-lost-found-pet-<width>-<look>.png), on a device whose setup chose
// Lost & Found. The base build has no Watch for, so its pictures show its
// watch for the same device; the pull request's own build is checked first:
// Lost and Found checked, and "No pet saved" or Miso's count of photos shown.
async function captureLostAndFoundWatch(browser, baseUrl, outDir) {
  let failed = 0;
  for (const pets of ['none', 'pet']) {
    for (const size of WIDTHS) {
      for (const look of LOOKS) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look,
        });
        await context.addInitScript(() => {
          if (localStorage.getItem('safeos-onboarding') !== null) return;
          localStorage.setItem('safeos-onboarding', JSON.stringify({ state: {
            isComplete: true, selectedScenario: 'pet', lostFoundChosen: true,
            acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
          }, version: 0 }));
          localStorage.setItem('guardian-onboarding-complete', 'true');
          localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
          localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
        });
        const page = await context.newPage();
        const file = path.join(outDir, `monitor-lost-found-${pets}-${size.width}-${look}.png`);
        try {
          await page.goto(new URL('/monitor/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
          if (pets === 'pet') {
            await savePicturePet(page);
            await page.reload({ waitUntil: 'networkidle', timeout: 60_000 });
          }
          if (process.env.PICTURE_VERSION === 'after') {
            const lostAndFound = page.getByRole('radiogroup', { name: 'Watch for' }).getByRole('radio', { name: 'Lost and Found' });
            await lostAndFound.waitFor({ state: 'attached', timeout: 20_000 });
            if (!(await lostAndFound.isChecked())) throw new Error('Lost and Found is not checked');
            const shown = pets === 'pet' ? page.getByText('3 photos', { exact: true }) : page.getByText('No pet saved', { exact: true });
            await shown.filter({ visible: true }).waitFor({ timeout: 20_000 });
          }
          await page.screenshot({ path: file });
          console.log(`captured ${file}`);
        } catch (err) {
          failed += 1;
          console.error(`failed monitor Lost and Found ${pets} at ${size.width} ${look}: ${err.message}`);
        } finally {
          await context.close();
        }
      }
    }
  }
  return failed;
}

// -----------------------------------------------------------------------------
// The dashboard after setup, and the ways to watch it links
// -----------------------------------------------------------------------------

// A person who has finished setup, so /dashboard/ opens the dashboard, not Setup.
// Both versions: the watch at 390 and 1280 px in both looks while its camera
// starts, with a blocked camera, while watching, and with its settings open
// (monitor-watch-<state>-<width>-<look>.png). A base build with a watch frame
// or settings fold uses the same controls as the proposed build. Older
// builds have always-visible settings. Each picture waits for its state, and
// a state that does not show fails that picture alone. A canvas stands in for the camera.
async function captureWatchStates(browser, baseUrl, outDir) {
  let failed = 0;
  const after = process.env.PICTURE_VERSION === 'after';
  const startKey = (page) => page.getByRole('button', { name: /^(Start watching|Start Monitoring)$/ }).first();
  const stopKey = (page) => page.getByRole('button', { name: /^(Stop watching|Stop Monitoring)$/ }).first();
  const shownFor = (page, state, hasSettingsFold) => (state === 'starting'
    ? page.getByRole('button', { name: hasSettingsFold ? 'Starting the camera…' : 'Cancel Starting', exact: true })
    : hasSettingsFold
      ? page.getByRole('button', { name: 'Try again', exact: true })
      : page.getByText('Camera Error', { exact: true })).first();
  for (const state of ['starting', 'blocked', 'watching', 'settings']) {
    for (const size of WIDTHS.filter((each) => each.width === 390 || each.width === 1280)) {
      for (const look of LOOKS) {
        const file = path.join(outDir, `monitor-watch-${state}-${size.width}-${look}.png`);
        let context = null;
        let failedHere = false;
        try {
          context = await finishedSetupContext(browser, {
            viewport: { width: size.width, height: size.height },
            isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look,
          });
          await context.addInitScript((answer) => {
            localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
            localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
            const media = navigator.mediaDevices;
            if (!media) return;
            media.getUserMedia = async (constraints) => {
              if (answer === 'held') return new Promise(() => {});
              if (answer === 'blocked') throw new DOMException('Permission denied', 'NotAllowedError');
              const canvas = document.createElement('canvas');
              canvas.width = 640;
              canvas.height = 360;
              const pen = canvas.getContext('2d');
              let tick = 0;
              setInterval(() => {
                tick += 1;
                pen.fillStyle = '#3b4a57';
                pen.fillRect(0, 0, 640, 360);
                pen.fillStyle = '#c9b48a';
                pen.fillRect(120 + ((tick * 12) % 360), 140, 140, 120);
              }, 150);
              const stream = canvas.captureStream(10);
              if (constraints && constraints.audio) {
                const audio = new AudioContext();
                const out = audio.createMediaStreamDestination();
                audio.createOscillator().connect(out);
                out.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
              }
              return stream;
            };
          }, state === 'starting' ? 'held' : state === 'blocked' ? 'blocked' : 'ok');
          const page = await context.newPage();
          await page.goto(new URL('/monitor/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
          const hasSettingsFold = after || (await page.locator('.watch-frame, .watch-fold').count()) > 0;
          if (state === 'settings') {
            if (hasSettingsFold) {
              await page.getByRole('button', { name: 'Show settings', exact: true }).click({ timeout: 30_000 });
              await page.getByRole('button', { name: 'Hide settings', exact: true }).waitFor({ timeout: 10_000 });
              await page.locator('.watch-fold').scrollIntoViewIfNeeded();
            } else {
              await page.getByRole('heading', { name: 'Mode Selection', exact: true }).scrollIntoViewIfNeeded({ timeout: 30_000 });
            }
          } else {
            await startKey(page).click({ timeout: 30_000 });
            if (state === 'watching') {
              await stopKey(page).waitFor({ timeout: 30_000 });
              await page.waitForTimeout(2_000);
              // Stop watching shows while paused too; the picture is taken live.
              if (hasSettingsFold) await page.locator('.watch-frame[data-phase="live"]').waitFor({ timeout: 10_000 });
            } else {
              await shownFor(page, state, hasSettingsFold).waitFor({ timeout: 30_000 });
            }
            await page.evaluate(() => window.scrollTo(0, 0));
          }
          await page.waitForTimeout(400);
          await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
          console.log(`captured ${file}`);
        } catch (err) {
          failed += 1;
          failedHere = true;
          console.error(`failed monitor ${state} at ${size.width} ${look}: ${err.message}`);
        } finally {
          // A context that will not close fails its picture, once, and the
          // pictures after it are still taken.
          await context?.close().catch((err) => {
            if (!failedHere) failed += 1;
            console.error(`failed monitor ${state} at ${size.width} ${look}: the browser context did not close: ${err.message}`);
          });
        }
      }
    }
  }
  return failed;
}

async function finishedSetupContext(browser, options) {
  const context = await browser.newContext(options);
  await context.addInitScript(OWN_WINDOW);
  await context.addInitScript(() => {
    localStorage.setItem('safeos-onboarding', JSON.stringify({ state: {
      isComplete: true, selectedScenario: 'pet',
      acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
    }, version: 0 }));
    localStorage.setItem('guardian-onboarding-complete', 'true');
    if (!localStorage.getItem('safeos-alert-pictures')) {
      localStorage.setItem('safeos-alert-pictures', JSON.stringify({ state: {
        keep: true, deleteAfterDays: 3, noticeAnswered: true, inNotifications: false,
      }, version: 0 }));
    }
  });
  return context;
}

// The dashboard a finished setup opens. It is the redesigned screen, whose
// first heading says the watching state, or the earlier screen with its Quick
// Actions panel, so the base commit's build is pictured with the same script.
async function openDashboard(page, baseUrl) {
  await page.goto(new URL('/dashboard/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
  const state = page.getByRole('heading', { level: 1, name: /^(Not watching|Watching in another tab)$/ });
  const quickActions = page.locator('.panel')
    .filter({ has: page.getByRole('heading', { name: 'Quick Actions', exact: true }) });
  // When neither shows, the error names why each wait ended.
  await Promise.any([state.waitFor({ timeout: 20_000 }), quickActions.waitFor({ timeout: 20_000 })]).catch((err) => {
    const reasons = (err.errors || [err]).map((reason) => reason.message.split('\n')[0]);
    throw new Error(`the dashboard showed neither its watching state nor Quick Actions: ${reasons.join('; ')}`);
  });
  return { redesigned: (await state.count()) > 0, quickActions };
}

// Both versions: the dashboard after setup at each of the four widths in both
// looks, so the pull request has before and after.
async function captureDashboardAfterSetup(browser, baseUrl, outDir) {
  let failed = 0;
  for (const size of WIDTHS) {
    for (const look of LOOKS) {
      const context = await finishedSetupContext(browser, {
        viewport: { width: size.width, height: size.height },
        isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look, deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      try {
        await openDashboard(page, baseUrl);
        const file = path.join(outDir, `dashboard-setup-${size.width}-${look}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`captured ${file}`);
      } catch (err) {
        failed += 1;
        console.error(`failed dashboard after setup at ${size.width} ${look}: ${err.message}`);
      } finally {
        await context.close();
      }
    }
  }
  return failed;
}

// Both versions: History holding alerts with kept pictures, at 390 and 1280
// px in both looks, as history-<state>-<width>-<look>.png. Each state is the
// window as a person sees it:
//
//   first     the first screen: the kept line with Delete all alert pictures,
//             Show, the search, Select, Clear history and the first rows
//   select    the select state, two rows ticked, with its bar at the foot
//   clear     Clear history's panel open, with its choices and counts
//   question  the question that Delete alert on the first row asks
//
// Four Motion alerts, each with a picture drawn from the home page's pet
// photos, and one People frame are written into the app's own stores. A
// build whose History has no such key (the base build of the pull request
// that adds it) is noted and its state skipped; it pictures the first screen.
async function captureHistoryStates(browser, baseUrl, outDir) {
  const SIZES = [{ width: 390, height: 844, isMobile: true }, { width: 1280, height: 800, isMobile: false }];
  const MINUTE = 60_000;
  const before = process.env.PICTURE_VERSION === 'before';
  let failed = 0;
  for (const size of SIZES) {
    for (const look of LOOKS) {
      const context = await finishedSetupContext(browser, {
        viewport: { width: size.width, height: size.height },
        isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look, deviceScaleFactor: 1,
      });
      await context.addInitScript(() => {
        localStorage.setItem('safeos-notification-prompt-dismissed', String(Date.now()));
        localStorage.setItem('safeos-pwa-prompt-dismissed', String(Date.now()));
      });
      const page = await context.newPage();
      // No step waits longer than this: a state that does not come is named and the next one tried.
      page.setDefaultTimeout(20_000);
      const shot = async (state) => {
        const file = path.join(outDir, `history-${state}-${size.width}-${look}.png`);
        await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
        console.log(`captured ${file}`);
      };
      const has = async (locator, state) => {
        if (await locator.count() > 0) return true;
        console.log(`not in this build: History's ${state} at ${size.width} ${look}`);
        return false;
      };
      try {
        await page.goto(new URL('/history/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
        await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'safeos-guardian'), null, { timeout: 15_000 });
        const late = (what) => new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} took over 30 s`)), 30_000));
        await Promise.race([late('writing the alerts'), page.evaluate(async ({ ages, minute }) => {
          const photo = (n) => new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error(`photo ${n} did not load`));
            image.src = `/home/lost-found/photo-${n}-600.jpg`;
          });
          const draw = (image, width, height, crop) => {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (crop) {
              ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
            } else {
              const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
              const w = image.naturalWidth * scale;
              const h = image.naturalHeight * scale;
              ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
            }
            return canvas;
          };
          const blob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no JPEG'))), 'image/jpeg', 0.85));
          const frames = await Promise.all([1, 2, 3].map(photo));
          const now = Date.now();
          const box = { x: 200, y: 110, width: 240, height: 220 };
          const alerts = [];
          const pictures = [];
          for (const [i, age] of ages.entries()) {
            const at = now - age * minute;
            const iso = new Date(at).toISOString();
            const id = `motion-${at}-history${i}`;
            const pictureId = `picture-${at}-history${i}`;
            const frame = draw(frames[i % frames.length], 640, 480);
            alerts.push({
              id, monitoring: true, producer: 'monitoring', savedBeforeUpgrade: false, retentionClass: 'new',
              acknowledgementOrder: i === 0 ? 1 : 0, streamId: 'local', severity: 'low',
              message: 'Motion detected: 30% (threshold: 20% · zone: Full Screen)', acknowledged: i !== 0,
              createdAt: iso, timestamp: iso, syncedAt: iso, kind: 'motion', pictureId,
            });
            pictures.push({
              id: pictureId, state: 'kept', kind: 'motion', takenAt: at,
              frame: await blob(frame), frameWidth: 640, frameHeight: 480, box, sourceWidth: 640, sourceHeight: 480,
              closeUp: await blob(draw(frame, 240, 220, box)), closeUpWidth: 240, closeUpHeight: 220, dark: false,
            });
          }
          const people = draw(frames[1], 320, 240).toDataURL('image/jpeg', 0.85);
          const db = await new Promise((resolve, reject) => {
            const opening = indexedDB.open('safeos-guardian');
            opening.onsuccess = () => resolve(opening.result);
            opening.onerror = () => reject(opening.error);
          });
          db.onversionchange = () => db.close();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(['alert_cache', 'alert_picture', 'intrusion_frame'], 'readwrite');
            for (const alert of alerts) tx.objectStore('alert_cache').put(alert);
            for (const picture of pictures) tx.objectStore('alert_picture').put(picture);
            tx.objectStore('intrusion_frame').put({
              id: 'history-people', frameData: people, thumbnailData: people, timestamp: now - 90 * minute,
              personCount: 2, allowedCount: 1, detections: [], acknowledged: true, notes: '', exported: false,
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          db.close();
        }, { ages: [4, 35, 180, 26 * 60], minute: MINUTE })]);
        await page.reload({ waitUntil: 'networkidle', timeout: 60_000 });
        const rows = page.locator('[data-history-row]');
        await rows.first().waitFor({ timeout: 30_000 });
        await page.waitForFunction(() => document.querySelectorAll('[data-history-row] .alert-picture[data-status="shown"] img').length >= 2, null, { timeout: 30_000 });
        // The pictures in the window have loaded; a lazy picture below it never loads, so it is not waited for.
        await Promise.race([late('the pictures'), page.evaluate(() => Promise.race([
          Promise.all([...document.images]
            .filter((image) => !image.complete && image.getBoundingClientRect().top < window.innerHeight)
            .map((image) => new Promise((resolve) => { image.onload = image.onerror = resolve; }))),
          new Promise((resolve) => setTimeout(resolve, 10_000)),
        ]))]);
        await shot('first');

        const select = page.getByRole('button', { name: 'Select', exact: true });
        if (await has(select, 'select state')) {
          await select.click();
          await rows.nth(0).click();
          await rows.nth(1).click();
          await page.locator('[data-select-bar]').getByRole('button', { name: 'Delete 2 alerts', exact: true }).waitFor({ timeout: 10_000 });
          await shot('select');
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await select.waitFor({ timeout: 10_000 });
        }

        const clear = page.getByRole('button', { name: 'Clear history', exact: true });
        if (await has(clear, 'Clear history panel')) {
          await clear.click();
          const panel = page.getByRole('group', { name: 'Clear history' });
          await panel.getByRole('radio', { name: /^Everything in History/ }).waitFor({ timeout: 10_000 });
          await panel.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await shot('clear');
          await page.keyboard.press('Escape');
          await panel.waitFor({ state: 'detached', timeout: 10_000 });
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        }

        const remove = rows.first().getByRole('button', { name: /^Delete alert: / });
        if (await has(remove, 'delete question')) {
          await remove.scrollIntoViewIfNeeded();
          await remove.click();
          await page.getByRole('alertdialog').waitFor({ timeout: 10_000 });
          await shot('question');
          await page.keyboard.press('Escape');
        }
      } catch (err) {
        console.error(`failed History's states at ${size.width} ${look}: ${err.message}`);
        if (!before) failed += 1;
      } finally {
        await context.close();
      }
    }
  }
  return failed;
}

// Pull request build only: the dashboard's four ways to watch are visible at
// each width and each opens its page, whose own heading carries the row's name.
async function checkModeLinks(browser, baseUrl, outDir) {
  const WAYS = [
    { name: 'Motion and sound', path: '/monitor' },
    { name: 'Lost and Found', path: '/lost-found' },
    { name: 'People', path: '/security' },
    { name: 'Wildlife', path: '/wildlife' },
  ];
  const problems = [];
  const bare = (href) => (href || '').replace(/\/$/, '');
  for (const size of WIDTHS) {
    const context = await finishedSetupContext(browser, {
      viewport: { width: size.width, height: size.height },
      isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: 'light',
    });
    const page = await context.newPage();
    try {
      for (const way of WAYS) {
        try {
          await openDashboard(page, baseUrl);
          const row = page.getByRole('link', { name: new RegExp(`^${way.name}:`) });
          if (!(await row.isVisible())) {
            problems.push(`dashboard at ${size.width} px: the ${way.name} row is not visible`);
            continue;
          }
          await Promise.all([
            page.waitForURL((url) => bare(url.pathname) === way.path, { timeout: 15_000 }),
            row.click(),
          ]);
          await page.getByRole('heading', { level: 1, name: way.name, exact: true }).waitFor({ timeout: 20_000 });
          console.log(`checked the ${way.name} row at ${size.width} px: it opens ${new URL(page.url()).pathname}`);
        } catch (err) {
          problems.push(`dashboard at ${size.width} px, ${way.name} row: ${err.message.split('\n')[0]}`);
        }
      }
    } finally {
      await context.close();
    }
  }
  for (const p of problems) console.error(`failed mode-link check: ${p}`);
  return problems.length;
}

// -----------------------------------------------------------------------------
// Setup when the camera request fails
// -----------------------------------------------------------------------------

// The headless browser has no prompt to answer and the runner has no camera,
// so for the named cases the page's camera request is answered here the way a
// browser answers it: NotAllowedError when the request is refused,
// NotFoundError (and an empty device list) when the device has no camera.
// With no answer given, the request goes to the runner's own browser.
async function cameraContext(browser, options, answer) {
  const context = await browser.newContext(options);
  if (answer) {
    await context.addInitScript((name) => {
      const media = navigator.mediaDevices;
      if (!media) return;
      media.getUserMedia = () => Promise.reject(new DOMException(
        name === 'NotAllowedError' ? 'Permission denied' : 'Requested device not found', name));
      // The two-step setup reads the camera's permission before any press: a
      // refused camera reads as blocked for the site, a camera that is not
      // there as not asked.
      if (navigator.permissions && navigator.permissions.query) {
        const query = navigator.permissions.query.bind(navigator.permissions);
        const state = name === 'NotAllowedError' ? 'denied' : 'prompt';
        navigator.permissions.query = (asked) => (asked && asked.name === 'camera'
          ? Promise.resolve({ state, onchange: null, addEventListener() {}, removeEventListener() {} })
          : query(asked));
      }
      if (name === 'NotFoundError') media.enumerateDevices = () => Promise.resolve([]);
    }, answer);
  }
  return context;
}

// The step in view: setup's own <main>, inside the layout's wrapper.
function setupStep(page) {
  return page.locator('main#main-content');
}

// A first visit, through the welcome, the notice and the Pet Monitoring
// choice, to the camera step.
async function openCameraStep(page, baseUrl) {
  await page.goto(new URL('/setup/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
  await reachCameraStep(page);
}

async function reachCameraStep(page) {
  const step = setupStep(page);
  await step.getByRole('button', { name: /Begin Setup/ }).click();
  await step.getByRole('checkbox').check();
  await step.getByRole('button', { name: /Accept & Continue/ }).click();
  await step.getByRole('button', { name: /Pet Monitoring/ }).click();
  await step.getByRole('heading', { name: /Device Access/ }).waitFor({ timeout: 10_000 });
}

async function checkHomeUseSetup(browser, baseUrl) {
  let failures = 0;
  // From each use's key on the home page to the dashboard, whose start line
  // names the use's way. On this new device with no camera, its Start
  // watching says what setup says and offers Open setup with the way named;
  // setup's two steps with the camera left off end on the dashboard, and its
  // Start watching opens that way's page. Lost and Found's setup shows A lost
  // pet chosen with no press; wildlife's is answered A pet.
  const asks = 'Your browser will ask you to allow the camera and microphone.';
  for (const [start, line, way, choose] of [
    ['Set it up for a lost pet', 'Start watching uses Lost and Found. Add your pet’s photos first.', 'lost-found', null],
    ['Set it up for wildlife', 'Start watching uses Wildlife.', 'wildlife', 'A pet'],
  ]) {
    const context = await cameraContext(browser, {
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light',
    }, 'NotFoundError');
    try {
      const page = await context.newPage();
      await page.goto(new URL('/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
      const key = page.locator('#uses').getByRole('link', { name: start, exact: true });
      if (!(await key.isVisible())) throw new Error(`${start} missing`);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/dashboard/', { timeout: 10_000 }),
        key.click(),
      ]);
      const first = page.locator('#dash-line');
      await first.filter({ hasText: `${line} ${asks}` }).waitFor({ timeout: 10_000 });
      await page.locator('.dash-key-place').getByRole('button', { name: 'Start watching', exact: true }).click({ timeout: 10_000 });
      await page.getByText('No camera was found on this device. Connect one, then press Try again.', { exact: true }).waitFor({ timeout: 10_000 });
      const open = page.locator('main.dash').getByRole('link', { name: 'Open setup', exact: true });
      const href = await open.getAttribute('href', { timeout: 5_000 });
      if (href !== `/setup/?next=${way}`) throw new Error(`Open setup leads to ${href}, not /setup/?next=${way}`);
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/setup/' && url.searchParams.get('next') === way, { timeout: 10_000 }),
        open.click(),
      ]);
      const step = page.locator('#main-content main');
      await step.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).waitFor({ timeout: 20_000 });
      await step.getByRole('button', { name: 'Continue without the camera', exact: true }).click();
      await step.getByRole('heading', { level: 1, name: 'What is it watching?', exact: true }).waitFor({ timeout: 10_000 });
      if (choose) {
        await step.getByRole('radio', { name: choose, exact: true }).check();
      } else if (!(await step.getByRole('radio', { name: 'A lost pet', exact: true }).isChecked())) {
        throw new Error(`${start} opened setup with A lost pet not chosen`);
      }
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/dashboard/', { timeout: 20_000 }),
        step.getByRole('button', { name: 'Open the dashboard', exact: true }).click({ timeout: 10_000 }),
      ]);
      const said = page.locator('#dash-line');
      await said.filter({ hasText: line }).waitFor({ timeout: 10_000 });
      await Promise.all([
        page.waitForURL((url) => url.pathname === `/${way}/`, { timeout: 20_000 }),
        page.locator('.dash-key-place').getByRole('button', { name: 'Start watching', exact: true }).click({ timeout: 10_000 }),
      ]);
      console.log(`checked home start: ${start} led to the dashboard ("${line}"), with no camera to Open setup, and from setup's end its Start watching to /${way}/`);
    } catch (err) {
      failures += 1;
      console.error(`failed home setup: ${err.message}`);
    } finally {
      await context.close();
    }
  }
  return failures;
}

// Both versions: the page setup's last key opens after the home page's "Watch
// for your lost pet" (/setup/?next=lost-found, A lost pet chosen with no press)
// and "Start watching" (/setup/?next=monitor, A pet chosen), at 390 and 1280
// px in both looks, as setup-end-<way>-<width>-<look>.png. The two-step setup
// is walked with the camera left off; step 2 is captured with its answer and
// its last key (setup-key-<way>-<width>-<look>.png), and the key is pressed,
// whatever it reads; the picture is the page it opens, once that page's first
// heading shows, and on the dashboard once its start line is read.
async function captureSetupEnd(browser, baseUrl, outDir) {
  let failed = 0;
  for (const [way, choose] of [['lost-found', null], ['monitor', 'A pet']]) {
    for (const size of WIDTHS.filter((one) => one.width === 390 || one.width === 1280)) {
      for (const look of LOOKS) {
        const context = await cameraContext(browser, {
          viewport: { width: size.width, height: size.height },
          isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look, deviceScaleFactor: 1,
        }, 'NotFoundError');
        try {
          const page = await context.newPage();
          await page.goto(new URL(`/setup/?next=${way}`, baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
          const step = page.locator('#main-content main');
          await step.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true }).waitFor({ timeout: 20_000 });
          await step.getByRole('button', { name: 'Continue without the camera', exact: true }).click();
          await step.getByRole('heading', { level: 1, name: 'What is it watching?', exact: true }).waitFor({ timeout: 10_000 });
          if (choose) await step.getByRole('radio', { name: choose, exact: true }).check();
          await settleForPicture(page);
          const keyFile = path.join(outDir, `setup-key-${way}-${size.width}-${look}.png`);
          await page.screenshot({ path: keyFile, fullPage: true });
          console.log(`captured ${keyFile}: the last key reads "${(await step.locator('.setup-last-key').innerText()).trim()}"`);
          await Promise.all([
            page.waitForURL((url) => url.pathname !== '/setup/', { timeout: 20_000 }),
            step.locator('.setup-last-key').click({ timeout: 10_000 }),
          ]);
          await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20_000 });
          if (new URL(page.url()).pathname === '/dashboard/') {
            await page.locator('#dash-line').filter({ hasText: 'Start watching uses' }).waitFor({ timeout: 10_000 });
          }
          await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
          await settleForPicture(page);
          const file = path.join(outDir, `setup-end-${way}-${size.width}-${look}.png`);
          await page.screenshot({ path: file, fullPage: true });
          console.log(`captured ${file} at ${new URL(page.url()).pathname}`);
        } catch (err) {
          failed += 1;
          console.error(`failed setup's end from ${way} at ${size.width} ${look}: ${err.message}`);
        } finally {
          await context.close();
        }
      }
    }
  }
  return failed;
}

// A full-page picture is taken from the top of the page (the fixed header is
// drawn where the screen is), once the progress bar has finished moving.
async function settleForPicture(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

// Setup with the camera refused, on either setup this script may meet: the
// two-step setup names the block on its first step before any press; the
// earlier six-step setup is walked to its camera step and asked.
async function openSetupCameraRefused(page, baseUrl) {
  await page.goto(new URL('/setup/', baseUrl).toString(), { waitUntil: 'networkidle', timeout: 60_000 });
  const twoSteps = page.getByRole('heading', { level: 1, name: 'Use this device to watch a place', exact: true });
  const sixSteps = page.getByRole('button', { name: /Begin Setup/ });
  await Promise.any([twoSteps.waitFor({ timeout: 20_000 }), sixSteps.waitFor({ timeout: 20_000 })]);
  if (await twoSteps.count()) {
    await page.getByText(/^The camera is blocked for safeos\.sh in this browser\./).waitFor({ timeout: 10_000 });
    return;
  }
  await openCameraStep(page, baseUrl);
  await setupStep(page).getByRole('button', { name: 'Grant Permissions', exact: true }).click();
  await setupStep(page).getByText(/^(Permission denied\.|The browser blocked the camera for this site\.)/).waitFor({ timeout: 10_000 });
}

// Both versions: the camera step after a refused request, at each of the four
// widths in both looks, so the pull request has before and after.
async function captureCameraStepRefused(browser, baseUrl, outDir) {
  let failed = 0;
  for (const size of WIDTHS) {
    for (const look of LOOKS) {
      const context = await cameraContext(browser, {
        viewport: { width: size.width, height: size.height },
        isMobile: size.isMobile, hasTouch: size.isMobile, colorScheme: look, deviceScaleFactor: 1,
      }, 'NotAllowedError');
      const page = await context.newPage();
      try {
        await openSetupCameraRefused(page, baseUrl);
        const file = path.join(outDir, `setup-camera-refused-${size.width}-${look}.png`);
        await settleForPicture(page);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`captured ${file}`);
      } catch (err) {
        failed += 1;
        console.error(`failed setup camera step after a refused request at ${size.width} ${look}: ${err.message}`);
      } finally {
        await context.close();
      }
    }
  }
  return failed;
}
