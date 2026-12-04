/**
 * Each use in the footer and on the home page opens a page of its own
 *
 * The footer's Uses links, on every page, and the home page's use cards each
 * open a page under /uses/ that the static export holds, with the use's own
 * h1, never a place on the home page. The sitemap lists /uses/ and the five
 * use pages. Run against the served export, as the browser tests in CI are.
 *
 * @module e2e/use-pages.spec
 */

import { test, expect, type Locator, type Page } from '@playwright/test';

// The six uses as a visitor reads them: the name in the footer and on the
// home card, the page it opens and that page's h1.
const USES = [
  { name: 'A baby’s nap', path: '/uses/baby-nap/', h1: 'Use an old phone or laptop as a baby monitor for naps' },
  { name: 'A pet while you are out', path: '/uses/pet-out/', h1: 'Leave an old phone watching your pet while you are out' },
  { name: 'An elderly parent', path: '/uses/elderly-parent/', h1: 'Use an old phone as a camera for an elderly parent' },
  { name: 'A lost pet near home', path: '/uses/lost-pet/', h1: 'Watch the door for your lost cat or dog with an old phone' },
  { name: 'Strays at a food bowl', path: '/uses/feeding-station/', h1: 'Use an old phone as a feeding station camera for stray cats' },
  { name: 'Backyard wildlife', path: '/uses/wildlife/', h1: 'Use an old phone as a backyard wildlife camera' },
];

const text = (value: string | null) => (value || '').replace(/\s+/g, ' ').trim();

/** Each link's words and where it points. */
async function linksOf(links: Locator) {
  return links.evaluateAll((anchors) =>
    anchors.map((link) => {
      const url = new URL((link as HTMLAnchorElement).href);
      return { name: (link.textContent || '').replace(/\s+/g, ' ').trim(), origin: url.origin, path: url.pathname, hash: url.hash };
    }));
}

/** The links of the footer's group "Uses". */
const footerUses = (page: Page) =>
  page.locator('footer nav[aria-label="Site links"] > div').filter({ has: page.locator('h2', { hasText: /^Uses$/ }) }).locator('a');
/** The link in each home use card's heading. */
const cardLinks = (page: Page) => page.locator('#uses .home-use').locator('h2 a, h3 a');

test.use({ viewport: { width: 1280, height: 900 } });

test('the footer\'s Uses links open the use pages, not places on the home page', async ({ page, baseURL }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const links = await linksOf(footerUses(page));
  expect(links.map(({ name }) => name)).toEqual(USES.map(({ name }) => name));
  for (const [index, link] of links.entries()) {
    expect({ name: link.name, path: link.path, hash: link.hash }).toEqual({ name: USES[index].name, path: USES[index].path, hash: '' });
    expect(link.origin).toBe(new URL(baseURL || page.url()).origin);
  }

  // A press on each opens its page, with the use's h1.
  for (const use of USES) {
    await page.goto('/about/', { waitUntil: 'domcontentloaded' });
    await Promise.all([
      page.waitForURL((url) => url.pathname === use.path),
      footerUses(page).getByText(use.name, { exact: true }).click(),
    ]);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(text(await page.locator('h1').textContent())).toBe(use.h1);
  }
});

test('each home use card opens its use page, which the export holds', async ({ page, request }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const links = await linksOf(cardLinks(page));
  expect(links.map(({ name, path, hash }) => ({ name, path, hash }))).toEqual(USES.map(({ name, path }) => ({ name, path, hash: '' })));

  for (const use of USES) {
    // The export holds the page itself: a missing page answers 404.
    const answer = await request.get(use.path);
    expect({ path: use.path, status: answer.status() }).toEqual({ path: use.path, status: 200 });
    await page.goto(use.path, { waitUntil: 'domcontentloaded' });
    expect(text(await page.locator('h1').textContent())).toBe(use.h1);
  }
});

test('the sitemap lists the uses page and each use page', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((entry) => new URL(entry[1].trim()).pathname);
  for (const wanted of ['/uses/', ...USES.map(({ path }) => path)]) {
    expect({ wanted, listed: listed.includes(wanted) }).toEqual({ wanted, listed: true });
  }
});

test('each use page\'s closing heading stands one row gap above its line, at 390 and 1280 px', async ({ page }) => {
  // The heading carries no margin of its own inside the closing block: the
  // block's row gap alone parts it from the line under it.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const use of USES) {
      await page.goto(use.path, { waitUntil: 'domcontentloaded' });
      const seen = await page.locator('.home-closing__words').evaluate((words) => {
        const heading = words.querySelector('h2')!.getBoundingClientRect();
        const line = words.querySelector('h2 + p')!.getBoundingClientRect();
        return { gap: Math.round(line.top - heading.bottom), rowGap: Math.round(parseFloat(getComputedStyle(words).rowGap)) };
      });
      expect({ path: use.path, width, gap: seen.gap }).toEqual({ path: use.path, width, gap: seen.rowGap });
    }
  }
});
