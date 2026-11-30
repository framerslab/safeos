/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://safeos.sh/history/?view=alerts"}
 */
/**
 * History on safeos.sh with a server the visitor saved
 *
 * The hosted site holds no server of its own. A visitor who saved the
 * address of their own server in Settings, Server sees History's server tabs
 * there, and each of History's server requests (the list, Acknowledge and
 * Delete alert) goes to that address with the session token the visitor
 * signed in with.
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

const SERVER = 'https://home.example:8474';
const TOKEN = 'session-token-of-the-owner';
const ALERTS = [
  { id: 'one', message: 'The first alert on the server', at: '2026-11-28T10:00:00Z', acknowledged: true },
  { id: 'two', message: 'The second alert on the server', at: '2026-11-28T09:00:00Z', acknowledged: false },
].map(({ id, message, at, acknowledged }) => ({
  id, stream_id: 'camera', alert_type: 'motion', severity: 'high', message, acknowledged, acknowledged_at: acknowledged ? at : null, created_at: at,
}));

const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: SERVER }));
});
afterEach(async () => {
  cleanup();
  const { useAuthStore } = await import('@/stores/auth-store');
  useAuthStore.setState({ sessionToken: null, sessionServerUrl: null });
});

it('shows the server tabs and sends the list, Acknowledge and Delete alert to the saved server with the session token', async () => {
  expect(window.location.hostname).toBe('safeos.sh');
  const { useAuthStore } = await import('@/stores/auth-store');
  const asked: Array<{ url: string; method: string; token: string | undefined }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (method === 'POST' && url === `${SERVER}/api/auth/session`) {
      return answer(200, { data: {
        token: TOKEN, sessionId: 'owner-session', isGuest: true, profile: null,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      } });
    }
    if (url.includes('/api/alerts')) asked.push({ url, method, token: headers['X-Session-Token'] });
    if (method === 'GET' && url === `${SERVER}/api/alerts?limit=100`) return answer(200, { alerts: ALERTS });
    if (method === 'POST' && url === `${SERVER}/api/alerts/two/acknowledge`) return answer(200, { success: true });
    if (method === 'DELETE' && url === `${SERVER}/api/alerts/one`) return answer(200, { deleted: 'one' });
    throw new TypeError('Offline');
  }) as jest.Mock;

  await useAuthStore.getState().createSession();
  expect(useAuthStore.getState().sessionServerUrl).toBe(SERVER);
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);

  expect((await screen.findByRole('tab', { name: 'Server alerts' })).getAttribute('aria-selected')).toBe('true');
  expect(await screen.findByText(ALERTS[0].message, undefined, { timeout: 5000 })).toBeTruthy();

  const second = screen.getByText(ALERTS[1].message).closest('li') as HTMLElement;
  fireEvent.click(within(second).getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(within(second).queryByRole('button', { name: 'Acknowledge' })).toBeNull());

  const first = screen.getByText(ALERTS[0].message).closest('li') as HTMLElement;
  fireEvent.click(within(first).getByRole('button', { name: /^Delete alert: Motion, / }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete alert' }));
  await waitFor(() => expect(screen.queryByText(ALERTS[0].message)).toBeNull());

  expect(asked).toEqual([
    { url: `${SERVER}/api/alerts?limit=100`, method: 'GET', token: TOKEN },
    { url: `${SERVER}/api/alerts/two/acknowledge`, method: 'POST', token: TOKEN },
    { url: `${SERVER}/api/alerts/one`, method: 'DELETE', token: TOKEN },
  ]);
});

it('drops the old server rows and their open delete question when the saved address changes', async () => {
  const { useAuthStore } = await import('@/stores/auth-store');
  useAuthStore.setState({ sessionToken: TOKEN, sessionServerUrl: SERVER });
  const nextServer = 'https://next.example';
  const newReads: RequestInit[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === `${SERVER}/api/alerts?limit=100`) return answer(200, { alerts: ALERTS });
    if (String(input) === `${nextServer}/api/alerts?limit=100`) newReads.push(init ?? {});
    return answer(401, {});
  }) as jest.Mock;
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);

  const first = (await screen.findByText(ALERTS[0].message)).closest('li') as HTMLElement;
  fireEvent.click(within(first).getByRole('button', { name: /^Delete alert: Motion, / }));
  expect(await screen.findByRole('alertdialog')).toBeTruthy();

  const key = 'safeos_backend_config';
  const newValue = JSON.stringify({ apiUrl: nextServer });
  localStorage.setItem(key, newValue);
  fireEvent(window, new StorageEvent('storage', { key, newValue }));

  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.queryByText(ALERTS[0].message)).toBeNull();
  expect(screen.queryByText(ALERTS[1].message)).toBeNull();
  expect(await screen.findByText('Sign in to the server to see its alerts.')).toBeTruthy();
  expect(newReads).toHaveLength(1);
  expect(new Headers(newReads[0].headers).has('X-Session-Token')).toBe(false);
});

it('sends the session token when the saved address names the issuing server with other letter case and its default port', async () => {
  const { useAuthStore } = await import('@/stores/auth-store');
  useAuthStore.setState({ isInitialized: true, sessionToken: TOKEN, sessionServerUrl: 'https://home.example' });
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'https://Home.Example:443' }));
  const tokens: Array<string | undefined> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input)).href;
    const token = ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'];
    if (url === 'https://home.example/api/alerts?limit=100') {
      tokens.push(token);
      return token === TOKEN ? answer(200, { alerts: ALERTS }) : answer(401, {});
    }
    throw new TypeError('Offline');
  }) as jest.Mock;
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);

  expect(await screen.findByText(ALERTS[0].message, undefined, { timeout: 5000 })).toBeTruthy();
  expect(tokens[0]).toBe(TOKEN);
});
