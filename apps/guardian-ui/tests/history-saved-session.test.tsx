/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://safeos.sh/history/?view=alerts"}
 */
/**
 * History with a session saved before its server was kept
 *
 * The previous release saved a session with no server address. Set-up binds
 * it to the server that takes its token, so History lists that server's
 * alerts with it, and the person keeps their server identity.
 */

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { oldTab, session, sessionAnswer } from './helpers/saved-history';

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
const ALERT = {
  id: 'one', stream_id: 'camera', alert_type: 'motion', severity: 'high', message: 'The alert kept on the server',
  acknowledged: false, acknowledged_at: null, created_at: '2026-11-28T10:00:00Z',
};
const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: SERVER }));
});
afterEach(() => cleanup());

it('lists the server’s alerts with a session saved before its server was kept', async () => {
  (await oldTab({ alerts: [], sessions: [session] })).close();
  const asked: Array<string | undefined> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const token = ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'];
    if (method === 'GET' && url === `${SERVER}/api/auth/session`) {
      return token === session.token ? sessionAnswer(session.token) : answer(401, {});
    }
    if (method === 'GET' && url === `${SERVER}/api/alerts?limit=100`) {
      asked.push(token);
      return token === session.token ? answer(200, { alerts: [ALERT] }) : answer(401, { error: 'Sign in' });
    }
    throw new TypeError('Offline');
  }) as jest.Mock;

  const { useAuthStore } = await import('@/stores/auth-store');
  await useAuthStore.getState().initialize();
  expect(useAuthStore.getState().sessionToken).toBe(session.token);
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(<Providers><History /></Providers>);

  expect(await screen.findByText(ALERT.message, undefined, { timeout: 5000 })).toBeTruthy();
  expect(screen.queryByText('Sign in to the server to see its alerts.')).toBeNull();
  expect(asked.every((token) => token === session.token)).toBe(true);
});
