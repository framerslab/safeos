/** @jest-environment jsdom */
/**
 * Queued changes carry the token of the server they go to
 *
 * A sync sends its queued changes to the address read when it starts. When
 * the saved address and session change while it runs, the rest still go to
 * that address and never carry the new server's token.
 */
import { IDBFactory } from 'fake-indexeddb';
require('fake-indexeddb/auto');
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});

const HOME = 'https://home.example';
const NEXT = 'https://next.example';
const hold = (apiUrl: string, sessionToken: string) => {
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl }));
  localStorage.setItem('safeos-auth', JSON.stringify({ state: { sessionToken, sessionServerUrl: apiUrl }, version: 0 }));
};

beforeEach(() => {
  jest.resetModules();
  global.indexedDB = new IDBFactory();
  localStorage.clear();
});

it('sends the queued changes left after an address change without the new server’s token', async () => {
  hold(HOME, 'home-token');
  const { queueAcknowledgeAlert, syncPendingActions } = await import('@/lib/sync-service');
  await queueAcknowledgeAlert('one');
  await queueAcknowledgeAlert('two');
  const sent: Array<{ url: string; token: string }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), token: ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'] });
    // The person saves another server and signs in there while the first change is on its way.
    if (sent.length === 1) hold(NEXT, 'next-token');
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as jest.Mock;
  await syncPendingActions();
  expect(sent).toHaveLength(2);
  expect(sent.every((call) => call.url.startsWith(`${HOME}/api/alerts/`))).toBe(true);
  expect(sent.map((call) => call.token)).toEqual(['home-token', '']);
});

it('sends no token the browser kept with no server, as when storage refused to keep its binding', async () => {
  // The page bound the token to the address saved as it loaded, but storage refused that write, and
  // another tab then saved another address.
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: NEXT }));
  localStorage.setItem('safeos-auth', JSON.stringify({ state: { sessionToken: 'kept-token' }, version: 0 }));
  const { queueAcknowledgeAlert, syncPendingActions } = await import('@/lib/sync-service');
  await queueAcknowledgeAlert('one');
  const sent: Array<{ url: string; token: string }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), token: ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'] });
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as jest.Mock;
  await syncPendingActions();
  expect(sent).toHaveLength(1);
  expect(sent[0].url.startsWith(`${NEXT}/api/alerts/`)).toBe(true);
  expect(sent[0].token).toBe('');
});
