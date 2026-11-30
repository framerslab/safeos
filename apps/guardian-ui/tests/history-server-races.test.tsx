/** @jest-environment jsdom */
/**
 * History's server tabs when answers come late, fail or overlap
 *
 * A list read that began before a delete answered never brings the deleted
 * row back. A read for a tab the person has left never puts its error or its
 * rows over the tab they are on. One delete at a time: while one is on its
 * way, every other Delete key is inactive. A delete the server refuses gives
 * focus back to the key that asked, and an analysis result's words name the
 * result's own keys. The tabs take one Tab stop, the arrow keys move between
 * them, and each names the panel it shows. A delete that answers just before
 * the saved server address changes moves no focus on the new server's tab.
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const ALERTS = [
  { id: 'one', message: 'The first alert on the server', at: '2026-11-28T10:00:00Z' },
  { id: 'two', message: 'The second alert on the server', at: '2026-11-28T09:00:00Z' },
  { id: 'three', message: 'The third alert on the server', at: '2026-11-28T08:00:00Z' },
].map(({ id, message, at }) => ({
  id, stream_id: 'camera', alert_type: 'motion', severity: 'high', message, acknowledged: true, acknowledged_at: at, created_at: at,
}));

const RESULTS = [
  { id: 'result-one', description: 'The first result on the server', at: '2026-11-28T10:00:00Z' },
  { id: 'result-two', description: 'The second result on the server', at: '2026-11-28T09:00:00Z' },
].map(({ id, description, at }) => ({ id, stream_id: 'camera', concern_level: 'low', description, created_at: at }));

/** A fetch answer with the parts History reads. */
const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

interface Held { url: string; method: string; resolve: (value: unknown) => void; reject: (error: unknown) => void }

/** A server whose every answer waits until the test gives it. */
function heldServer() {
  const held: Held[] = [];
  global.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => new Promise((resolve, reject) => {
    held.push({ url: String(input), method: init?.method ?? 'GET', resolve, reject });
  })) as jest.Mock;
  /** The first waiting request that `match` picks, taken off the list. */
  const take = async (match: (request: Held) => boolean): Promise<Held> => {
    await waitFor(() => expect(held.some(match)).toBe(true));
    return held.splice(held.findIndex(match), 1)[0];
  };
  return { held, take };
}

/** A server that answers at once: its alerts and results, and DELETE by `refused` (200 when an id has none). */
function server(refused: Record<string, number> = {}) {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && /\/api\/alerts\?/.test(url)) return answer(200, { alerts: ALERTS });
    if (method === 'GET' && /\/api\/analysis\?/.test(url)) return answer(200, { results: RESULTS });
    const asked = /\/api\/(?:alerts|analysis)\/([^/?]+)$/.exec(url);
    if (method === 'DELETE' && asked) {
      const status = refused[decodeURIComponent(asked[1])] ?? 200;
      return answer(status, status < 300 ? { deleted: asked[1] } : { error: 'refused' });
    }
    throw new TypeError('Offline');
  }) as jest.Mock;
}

const isAlerts = (request: Held) => request.method === 'GET' && /\/api\/alerts\?/.test(request.url);
const isResults = (request: Held) => request.method === 'GET' && /\/api\/analysis\?/.test(request.url);
const row = (words: string) => screen.getByText(words).closest('li') as HTMLElement;

beforeEach(() => {
  global.indexedDB = new IDBFactory();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
});

async function openHistory(view: 'alerts' | 'analysis') {
  window.history.pushState({}, '', `/history/?view=${view}`);
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);
  const name = view === 'alerts' ? 'Server alerts' : 'Server analysis';
  expect((await screen.findByRole('tab', { name })).getAttribute('aria-selected')).toBe('true');
}

it('a list read that began before a delete answered does not bring the deleted alert back', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');

  // The person goes to Server analysis and back while the delete is on its way: Server alerts is read again.
  fireEvent.click(screen.getByRole('tab', { name: 'Server analysis' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Server alerts' }));
  const reading = await take(isAlerts);

  await act(async () => { deleting.resolve(answer(200, { deleted: 'one' })); });
  expect(await screen.findByText('Deleted 1 alert.')).toBeTruthy();
  // The read the server answered before the delete still holds the alert.
  await act(async () => { reading.resolve(answer(200, { alerts: ALERTS })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(screen.queryByText(ALERTS[0].message)).toBeNull();
  expect(screen.queryByText('Reading History…')).toBeNull();
});

it('a read for the tab the person left does not put its error over the tab they are on', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  const alerts = await take(isAlerts);
  fireEvent.click(screen.getByRole('tab', { name: 'Server analysis' }));
  await act(async () => { (await take(isResults)).resolve(answer(200, { results: RESULTS })); });
  expect(await screen.findByText(RESULTS[0].description)).toBeTruthy();

  await act(async () => { alerts.reject(new TypeError('Failed to fetch')); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(screen.queryByText('The server’s alerts could not be read.')).toBeNull();
  expect(screen.getByText(RESULTS[0].description)).toBeTruthy();
  expect(screen.getByText(RESULTS[1].description)).toBeTruthy();
});

it('while one delete is on its way every other Delete key is inactive and asks nothing', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[1].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');

  const other = within(row(ALERTS[1].message)).getByRole('button', { name: /^Delete alert: Motion, / });
  expect(other.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(other);
  expect(screen.queryByRole('alertdialog')).toBeNull();

  await act(async () => { deleting.resolve(answer(200, { deleted: 'one' })); });
  await waitFor(() => expect(other.getAttribute('aria-disabled')).toBeNull());
});

it('a delete the server refuses gives focus back to the row\'s Delete key', async () => {
  server({ two: 500 });
  await openHistory('alerts');
  expect(await screen.findByText(ALERTS[1].message)).toBeTruthy();
  const key = within(row(ALERTS[1].message)).getByRole('button', { name: /^Delete alert: Motion, / });
  fireEvent.click(key);
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  expect(await within(row(ALERTS[1].message)).findByText('This alert could not be deleted on the server. Press Delete alert to try again.')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(key));
});

it('an analysis result the server refuses names Delete result, and a refused selection names Delete 1 result', async () => {
  server({ 'result-one': 500, 'result-two': 500 });
  await openHistory('analysis');
  expect(await screen.findByText(RESULTS[0].description)).toBeTruthy();

  fireEvent.click(within(row(RESULTS[0].description)).getByRole('button', { name: /^Delete result: Analysis, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete result' }));
  expect(await within(row(RESULTS[0].description)).findByText('This analysis result could not be deleted on the server. Press Delete result to try again.')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(within(row(RESULTS[1].description)).getByRole('checkbox', { name: /^Select: Analysis, / }));
  fireEvent.click(within(document.querySelector('[data-select-bar]') as HTMLElement).getByRole('button', { name: 'Delete 1 result' }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete 1 result' }));
  expect(await screen.findByText('1 analysis result could not be deleted on the server. It stays ticked. Press Delete 1 result to try again.')).toBeTruthy();
  expect(within(document.querySelector('[data-select-bar]') as HTMLElement).getByRole('button', { name: 'Delete 1 result' })).toBeTruthy();
});

it('the tabs take one Tab stop, the arrow keys, Home and End move between them, and each names its panel', async () => {
  server();
  await openHistory('alerts');
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();
  const tabs = screen.getAllByRole('tab');
  expect(tabs.map((tab) => tab.textContent)).toEqual(['On this device', 'Server alerts', 'Server analysis']);
  expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);

  const panel = screen.getByRole('tabpanel');
  expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1].id);
  for (const tab of tabs) expect(tab.getAttribute('aria-controls')).toBe(panel.id);
  expect(within(panel).getByText(ALERTS[0].message)).toBeTruthy();

  tabs[1].focus();
  fireEvent.keyDown(tabs[1], { key: 'ArrowRight' });
  expect(document.activeElement).toBe(tabs[2]);
  // Moving focus does not change the tab: Enter or Space does, as on any key.
  expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  fireEvent.keyDown(tabs[2], { key: 'ArrowRight' });
  expect(document.activeElement).toBe(tabs[0]);
  fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(tabs[2]);
  fireEvent.keyDown(tabs[2], { key: 'Home' });
  expect(document.activeElement).toBe(tabs[0]);
  fireEvent.keyDown(tabs[0], { key: 'End' });
  expect(document.activeElement).toBe(tabs[2]);

  fireEvent.click(tabs[2]);
  expect(await screen.findByText(RESULTS[0].description)).toBeTruthy();
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, -1, 0]);
  expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tabs[2].id);
});

it('keeps an analysis read that finishes after a server alert delete', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');
  fireEvent.click(screen.getByRole('tab', { name: 'Server analysis' }));
  const reading = await take(isResults);

  await act(async () => { deleting.resolve(answer(200, { deleted: 'one' })); });
  await act(async () => { reading.resolve(answer(200, { results: RESULTS })); });
  expect(screen.queryByText('Reading History…')).toBeNull();
  expect(screen.getByText(RESULTS[0].description)).toBeTruthy();
});

it('a server alert delete that answers after the person moved to Server analysis leaves focus and words on that tab', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');
  const analysis = screen.getByRole('tab', { name: 'Server analysis' });
  analysis.focus();
  fireEvent.click(analysis);
  await act(async () => { (await take(isResults)).resolve(answer(200, { results: RESULTS })); });
  expect(await screen.findByText(RESULTS[0].description)).toBeTruthy();

  await act(async () => { deleting.resolve(answer(200, { deleted: 'one' })); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(document.activeElement).toBe(analysis);
  expect(screen.queryByText('Deleted 1 alert.')).toBeNull();
  expect(screen.getByText(RESULTS[0].description)).toBeTruthy();
});

it('a server alert delete that answers just before the person moves to Server analysis moves no focus there', async () => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');
  const analysis = screen.getByRole('tab', { name: 'Server analysis' });
  // The delete answers; before the next frame the person moves to Server analysis.
  await act(async () => { deleting.resolve(answer(200, { deleted: 'one' })); });
  analysis.focus();
  fireEvent.click(analysis);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(document.activeElement).toBe(analysis);
});

it.each([
  ['answers deleted', 200],
  ['is refused', 500],
])('a server alert delete that %s just before the saved address changes in another tab moves no focus', async (_case, status) => {
  const { take } = heldServer();
  await openHistory('alerts');
  await act(async () => { (await take(isAlerts)).resolve(answer(200, { alerts: ALERTS })); });
  expect(await screen.findByText(ALERTS[0].message)).toBeTruthy();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  const deleting = await take((request) => request.method === 'DELETE');
  // The delete answers; before the next frame another tab saves a new server address.
  await act(async () => { deleting.resolve(answer(status, status < 300 ? { deleted: 'one' } : { error: 'refused' })); });
  const key = 'safeos_backend_config';
  const newValue = JSON.stringify({ apiUrl: 'https://next.example' });
  localStorage.setItem(key, newValue);
  fireEvent(window, new StorageEvent('storage', { key, newValue }));
  const before = document.activeElement;
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(screen.queryByText(ALERTS[1].message)).toBeNull();
  expect(document.activeElement).toBe(before);
});
