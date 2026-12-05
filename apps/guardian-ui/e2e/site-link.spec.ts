/**
 * From any app page the website is one press away
 *
 * The app's brand and the word "Website" in its header open the public home
 * page at / in the same tab, at every width; the home page sends a set-up
 * device nowhere, so its "Open dashboard" and the browser's Back are the one
 * press back. The app pages' own back links say "Dashboard" and open the
 * dashboard; History and Help, which the header and the phone bar reach, have
 * none.
 *
 * @module e2e/site-link.spec
 */

import { test, expect, type Page } from '@playwright/test';
import { setUpDevice } from './helpers/seeded-device';

const header = (page: Page) => page.locator('header.app-header');
const pathOf = (page: Page) => new URL(page.url()).pathname;

test.describe('at 1280 px', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('"Website" stands before GitHub, opens / in the same tab, and Back returns to the dashboard', async ({ page, context }) => {
    await setUpDevice(context, { use: 'pet' });
    await page.goto('/dashboard/', { waitUntil: 'networkidle' });
    const site = header(page).getByRole('link', { name: 'Website', exact: true });
    await expect(site).toBeVisible();
    // "Website" sits outside the navigation named "App", before the GitHub mark.
    expect(await site.evaluate((link) => link.closest('nav') === null)).toBe(true);
    const order = await header(page).locator('.app-header__actions a').evaluateAll((links) =>
      links.filter((link) => link.getBoundingClientRect().width > 0).map((link) => link.getAttribute('aria-label') || link.textContent?.trim()));
    expect(order[0]).toBe('Website');
    expect(order[1]).toMatch(/^SafeOS on GitHub/);
    const box = await site.boundingBox();
    expect(box && box.height >= 44 && box.width >= 64, `Website is ${box?.width} by ${box?.height} px`).toBe(true);

    const pages = context.pages().length;
    await Promise.all([page.waitForURL((url) => url.pathname === '/'), site.click()]);
    expect(context.pages().length).toBe(pages);
    await expect(page.getByRole('link', { name: 'Open dashboard' }).first()).toBeVisible();
    await expect(page.getByText('Setup is done on this device.').first()).toBeVisible();
    // The home page does not send the set-up device on.
    await page.waitForTimeout(5_000);
    expect(pathOf(page)).toBe('/');

    await page.goBack({ waitUntil: 'networkidle' });
    expect(pathOf(page)).toBe('/dashboard/');
  });

  test('the brand is a link home named "SafeOS Guardian, home" on the app and on the public pages', async ({ page, context }) => {
    await setUpDevice(context, { use: 'pet' });
    for (const route of ['/dashboard/', '/about/']) {
      await page.goto(route, { waitUntil: 'networkidle' });
      // The app's header, or the public pages' navigation named "Site".
      const brand = page.locator('header.app-header, nav[aria-label="Site"]').first().getByRole('link', { name: 'SafeOS Guardian, home', exact: true });
      await expect(brand).toBeVisible();
      expect(await brand.getAttribute('href')).toMatch(/^\/$/);
    }
  });

  test('standalone ways have Dashboard links and Animals uses the shared watch header', async ({ page, context }) => {
    await setUpDevice(context, { use: 'security' });
    for (const route of ['/security/', '/nap/', '/admin/']) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const back = page.locator('#main-content').getByRole('link', { name: 'Dashboard', exact: true }).first();
      await expect(back, `${route} has a link named Dashboard`).toBeVisible();
      const box = await back.boundingBox();
      expect(box && box.height >= 44 && box.width >= 96, `${route}'s Dashboard link is ${box?.width} by ${box?.height} px`).toBe(true);
      await Promise.all([page.waitForURL((url) => url.pathname === '/dashboard/'), back.click()]);
    }
    await page.goto('/wildlife/', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/monitor\/\?way=animals$/);
    await expect(header(page).getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();

    for (const route of ['/history/', '/help/', '/security/', '/wildlife/', '/nap/', '/admin/']) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const home = await page.locator('#main-content a[href="/"]').count();
      expect(home, `${route} has ${home} links to / in its own content`).toBe(0);
    }
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the top bar holds the brand, "Website" and GitHub on one row, and the brand opens /', async ({ page, context }) => {
    await setUpDevice(context, { use: 'pet' });
    await page.goto('/history/', { waitUntil: 'networkidle' });
    const brand = header(page).getByRole('link', { name: 'SafeOS Guardian, home', exact: true });
    const site = header(page).getByRole('link', { name: 'Website', exact: true });
    await expect(brand).toBeVisible();
    await expect(site).toBeVisible();
    const boxes = await Promise.all([brand.boundingBox(), site.boundingBox()]);
    expect(boxes.every((box) => box && box.height >= 44), 'the brand and Website are 44 px tall').toBe(true);
    expect(Math.abs(boxes[0]!.y + boxes[0]!.height / 2 - (boxes[1]!.y + boxes[1]!.height / 2)) <= 1, 'one row').toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // The phone bar keeps its three places.
    const places = await page.locator('nav.phone-bar a').evaluateAll((links) => links.map((link) => link.textContent?.trim().replace(/\d.*$/, '').trim()));
    expect(places).toEqual(['Dashboard', 'History', 'Settings']);

    await Promise.all([page.waitForURL((url) => url.pathname === '/'), brand.click()]);
    await expect(page.getByRole('link', { name: 'Open dashboard' }).first()).toBeVisible();
  });

  test('before setup "Website" opens the home page, which shows Start setup', async ({ page }) => {
    await page.goto('/monitor/', { waitUntil: 'networkidle' });
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/'),
      header(page).getByRole('link', { name: 'Website', exact: true }).click(),
    ]);
    await expect(page.getByRole('link', { name: 'Start setup' }).first()).toBeVisible();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  // At 200% text the phone's row drops the wordmark and keeps "Website"; at 300% it folds Website away too.
  test('when larger text folds "Website" out of the top bar while it holds focus, focus goes to the brand, the phone\'s link home', async ({ page, context }) => {
    await setUpDevice(context, { use: 'pet' });
    await page.goto('/history/', { waitUntil: 'networkidle' });
    const site = header(page).getByRole('link', { name: 'Website', exact: true });
    await site.focus();
    await expect(site).toBeFocused();
    await page.addStyleTag({ content: 'html { font-size: 300% !important; }' });
    await expect(header(page)).toHaveAttribute('data-fold', /^[234]$/);
    await expect(site).toBeHidden();
    await expect(header(page).getByRole('link', { name: 'SafeOS Guardian, home', exact: true })).toBeFocused();
  });
});
