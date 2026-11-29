/** @jest-environment jsdom */
/**
 * History opens on this device's alerts
 *
 * "On this device" is History's first tab and the one it opens on, also on a
 * device that uses a server; a sighting's Open in History link names it. A
 * link that names the server's alerts opens that tab, which asks the server
 * for its alerts and never for analysis results.
 */

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';

require('fake-indexeddb/auto');
jest.setTimeout(30000);
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});
jest.mock('next/navigation', () => ({
  usePathname: () => '/history/',
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ back: () => undefined, push: () => undefined, replace: () => undefined }),
}));

beforeEach(() => {
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Offline'));
});
afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
});

async function openHistory() {
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);
}

it('opens on "On this device" when the link names it, with no new alert on the device', async () => {
  window.history.pushState({}, '', '/history/?view=local');
  await openHistory();
  expect(await screen.findByText('History is empty', undefined, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'On this device' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('link', { name: 'Ways to watch' }).getAttribute('href')).toMatch(/^\/dashboard\/?$/);
});

it('opens on "On this device" by itself, and on the server\'s alerts from their own link', async () => {
  window.history.pushState({}, '', '/history/');
  await openHistory();
  expect(await screen.findByText('History is empty', undefined, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'On this device' }).getAttribute('aria-selected')).toBe('true');
  cleanup();

  window.history.pushState({}, '', '/history/?view=alerts');
  await openHistory();
  expect((await screen.findByRole('tab', { name: 'Server alerts' })).getAttribute('aria-selected')).toBe('true');
  // The server's alerts are asked for, never its analysis results.
  const asked = () => (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url));
  await waitFor(() => expect(asked().some((url) => url.includes('/api/alerts?'))).toBe(true));
  expect(asked().some((url) => url.includes('/api/analysis?'))).toBe(false);
});
