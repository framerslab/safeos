/** @jest-environment node */
/**
 * The app's header as it is served
 *
 * Renders the header to the HTML a browser gets before any script runs. It is
 * a banner whose row holds the brand as a link to the website's home page, a
 * navigation named "App" with the four destinations, and "Website", a second
 * link to the home page, before GitHub. The brand is one link at every width.
 * The page being read is marked, the look switch has only its place held, and
 * History carries the count of new alerts beside the problem glyph.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppHeader } from '@/components/app/AppHeader';
import { bare, served, words } from './helpers/served-html';

let mockPath = '/monitor/';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const header = (pathname = '/monitor/', props: { newAlerts?: number } = {}) => {
  mockPath = pathname;
  return served(renderToStaticMarkup(<AppHeader {...props} />));
};

const historyLink = (props: { newAlerts?: number } = {}) =>
  Array.from(header('/monitor/', props).querySelectorAll('.app-header__bar a')).find(
    (link) => bare(link.getAttribute('href')) === '/history'
  );

it('is a banner whose row holds the brand as a link home, a navigation named "App" with the four destinations, then "Website" and GitHub, in order', () => {
  const page = header();
  expect(page.querySelectorAll('header.app-header')).toHaveLength(1);
  expect(page.querySelector('header nav')?.getAttribute('aria-label')).toBe('App');
  const row = Array.from(page.querySelectorAll('.app-header__bar a'));
  expect(row.map((item) => `${item.getAttribute('aria-label') || words(item)} ${bare(item.getAttribute('href'))}`)).toEqual([
    'SafeOS Guardian, home /',
    'Dashboard /dashboard',
    'History /history',
    'Settings /settings',
    'Help /help',
    'Website /',
    expect.stringMatching(/^SafeOS on GitHub.* https:\/\/github\.com\/framerslab\/safeos$/),
  ]);
  // "Website" stands outside the navigation named "App" and opens in the same tab.
  const site = page.querySelector('.app-header__site');
  expect(site?.closest('nav')).toBeNull();
  expect(site?.getAttribute('target')).toBeNull();
  const github = page.querySelector('.app-header__github');
  expect(github?.getAttribute('href')).toBe('https://github.com/framerslab/safeos');
  expect(github?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(page.querySelectorAll('.app-header__bar button')).toHaveLength(0);
});

it('opens GitHub in a new tab, so a watch running on the page goes on, and its name says so', () => {
  for (const pathname of ['/monitor/', '/security/', '/wildlife/', '/dashboard/']) {
    const github = header(pathname).querySelector('.app-header__github');
    expect([pathname, github?.getAttribute('target'), github?.getAttribute('rel')]).toEqual([pathname, '_blank', 'noopener noreferrer']);
    expect(github?.getAttribute('aria-label')).toMatch(/^SafeOS on GitHub(?:, [\d,]+ stars?)? \(opens in a new tab\)$/);
  }
});

it('has one brand at every width, a link home named as the public header names its brand', () => {
  for (const pathname of ['/monitor/', '/dashboard/', '/history/', '/settings/data/']) {
    const page = header(pathname);
    expect(page.querySelector('.app-header__brand--plain')).toBeNull();
    const brands = Array.from(page.querySelectorAll('.app-header__brand'));
    expect(brands).toHaveLength(1);
    const [brand] = brands;
    expect(brand.tagName).toBe('A');
    expect(bare(brand.getAttribute('href'))).toBe('/');
    expect(brand.getAttribute('aria-label')).toBe('SafeOS Guardian, home');
    expect(Array.from(brand.querySelectorAll('.wordmark span')).map(words)).toEqual(['SafeOS', 'Guardian']);
    expect(brand.querySelector('.wordmark')?.getAttribute('translate')).toBe('no');
    expect(brand.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  }
});

it('marks the destination being read', () => {
  const current = (pathname: string) =>
    Array.from(header(pathname).querySelectorAll('header [aria-current="page"]')).map(
      (item) => item.getAttribute('aria-label') || words(item)
    );
  expect(current('/history/')).toEqual(['History']);
  expect(current('/settings/detection/')).toEqual(['Settings']);
  expect(current('/dashboard')).toEqual(['Dashboard']);
  expect(current('/monitor/')).toEqual([]);
});

it('holds the look switch\'s place empty before script, so nothing moves when it arrives', () => {
  const page = header();
  const place = page.querySelector('header .look-switch-place');
  expect(place?.getAttribute('aria-hidden')).toBe('true');
  expect(page.querySelector('.look-switch')).toBeNull();
});

it('holds no bell, no keyboard key, no reading page and no way to watch', () => {
  const page = header();
  const banner = page.querySelector('header.app-header');
  expect(words(banner)).not.toMatch(/Monitor|About|FAQ|Blog|GitHub|Star|Lost|Security|Wildlife|People|Sign in/);
  expect(banner?.querySelector('[aria-label="Help"], [aria-label*="otification"]')).toBeNull();
});

it('shows History alone while nothing is new, and the count as words beside the problem glyph when alerts are new', () => {
  const alone = historyLink();
  expect(words(alone)).toBe('History');
  expect(alone?.hasAttribute('aria-label')).toBe(false);
  expect(alone?.querySelector('svg')).toBeNull();

  const three = historyLink({ newAlerts: 3 });
  expect(words(three)).toBe('History 3');
  expect(three?.getAttribute('aria-label')).toBe('History, 3 new alerts');
  const glyph = three?.querySelector('svg');
  expect(glyph).not.toBeNull();
  expect(glyph?.getAttribute('aria-hidden')).toBe('true');

  expect(historyLink({ newAlerts: 1 })?.getAttribute('aria-label')).toBe('History, 1 new alert');

  const many = historyLink({ newAlerts: 120 });
  expect(words(many)).toBe('History 99+');
  expect(many?.getAttribute('aria-label')).toBe('History, 120 new alerts');
});
