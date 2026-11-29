/** @jest-environment jsdom */
/**
 * Deleting on the server, from History
 *
 * On a device with a server of its own, History's Server alerts tab deletes
 * an alert from its row and several from the select state. Each sends
 * DELETE /api/alerts/{id}; a row leaves only when the server answers 2xx. A
 * refused delete keeps the row and says so, and the select state keeps the
 * refused rows ticked.
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** A fetch answer with the parts History reads. */
const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

/** The server: its alerts, and DELETE answered by `answers` (200 when an id has none). */
function server(answers: Record<string, number>) {
  const deletes: string[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if ((init?.method ?? 'GET') === 'GET' && url.startsWith('/api/alerts?')) {
      return answer(200, { alerts: ALERTS });
    }
    const asked = /^\/api\/alerts\/([^/?]+)$/.exec(url);
    if (init?.method === 'DELETE' && asked) {
      deletes.push(decodeURIComponent(asked[1]));
      const status = answers[asked[1]] ?? 200;
      return answer(status, status < 300 ? { success: true } : { error: 'refused' });
    }
    throw new TypeError('Offline');
  }) as jest.Mock;
  return deletes;
}

const row = (words: string) => screen.getByText(words).closest('li') as HTMLElement;
const rowCount = () => document.querySelectorAll('[data-history-list] > [role="listitem"]').length;

beforeEach(() => {
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  window.history.pushState({}, '', '/history/?view=alerts');
});
afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
});

async function openServerAlerts() {
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);
  expect((await screen.findByRole('tab', { name: 'Server alerts' })).getAttribute('aria-selected')).toBe('true');
  for (const alert of ALERTS) expect(await screen.findByText(alert.message, undefined, { timeout: 5000 })).toBeTruthy();
}

it('Delete alert sends DELETE /api/alerts/{id} and drops the row on 2xx, and keeps it with the words on 500', async () => {
  const deletes = server({ two: 500 });
  await openServerAlerts();

  fireEvent.click(within(row(ALERTS[0].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  const question = await screen.findByRole('alertdialog', { name: 'Delete this alert from the server? This cannot be undone.' });
  // Nothing is sent before the question is answered.
  expect(deletes).toEqual([]);
  fireEvent.click(within(question).getByRole('button', { name: 'Delete alert' }));
  await waitFor(() => expect(screen.queryByText(ALERTS[0].message)).toBeNull());
  expect(deletes).toEqual(['one']);
  expect(rowCount()).toBe(2);
  expect(await screen.findByText('Deleted 1 alert.')).toBeTruthy();

  fireEvent.click(within(row(ALERTS[1].message)).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  await waitFor(() => expect(deletes).toEqual(['one', 'two']));
  const kept = row(ALERTS[1].message);
  expect(await within(kept).findByText('This alert could not be deleted on the server. Press Delete alert to try again.')).toBeTruthy();
  expect(rowCount()).toBe(2);
});

it('Select deletes the ticked alerts on the server, drops those it deleted and keeps a refused one ticked', async () => {
  const deletes = server({ two: 500 });
  await openServerAlerts();

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(within(row(ALERTS[1].message)).getByRole('checkbox', { name: /^Select: Motion, / }));
  fireEvent.click(within(row(ALERTS[2].message)).getByRole('checkbox', { name: /^Select: Motion, / }));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Delete 2 alerts' }));
  const question = await screen.findByRole('alertdialog', { name: 'Delete 2 alerts from the server? This cannot be undone.' });
  expect(deletes).toEqual([]);
  fireEvent.click(within(question).getByRole('button', { name: 'Delete 2 alerts' }));

  await waitFor(() => expect(screen.queryByText(ALERTS[2].message)).toBeNull());
  expect([...deletes].sort()).toEqual(['three', 'two']);
  // The refused alert stays, ticked, and the bar says so.
  expect(screen.getByText(ALERTS[1].message)).toBeTruthy();
  expect(screen.getByText(ALERTS[0].message)).toBeTruthy();
  expect(rowCount()).toBe(2);
  expect(await screen.findByText('1 alert could not be deleted on the server. It stays ticked. Press Delete 1 alert to try again.')).toBeTruthy();
  expect((within(row(ALERTS[1].message)).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
  expect(screen.getByText('Deleted 1 alert.')).toBeTruthy();
});
