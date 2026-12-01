/** @jest-environment jsdom */
/**
 * A server session belongs to the server that issued it
 *
 * The auth store sends a server session's token only to the server that
 * issued it. A session saved before the store kept its server is bound to
 * the server that accepts its token. When the saved address changes, the old
 * server's token goes to no other address: set-up, a refresh, a profile
 * change and a sign-out each keep it from the new address, and a sign-out
 * ends the session at the server that issued it. A new server that cannot be
 * reached leaves the old session in place, so going back to the old server
 * finds it again. The same server written with other letter case or with its
 * default port is the same server. A session saved before the store kept its
 * server stays with the address saved when no server answered for it, held in
 * memory or restored from its row, also on a later load.
 */
import { waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { API, holdToken, oldTab, profile, server, session, sessionAnswer, stored, unreachable } from './helpers/saved-history';
require('fake-indexeddb/auto');
jest.setTimeout(60000);
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});

/** One tab: a fresh set of modules over the shared database and local storage. */
async function tab() {
  jest.resetModules();
  const { useAuthStore: auth } = await import('@/stores/auth-store');
  return { auth };
}
const tookIt = () => ({ ok: true, status: 200, json: async () => ({ success: true }) });
const OTHER = 'https://other.example.test';
const elsewhere = { id: 'elsewhere-person', displayName: 'Person at the other server' };
/** Saves the server address, as Backend settings does. */
const saveAddress = (apiUrl: string) => localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl }));
type Calls = ReturnType<typeof server>['calls'];
/** A second server at OTHER: it makes sessions with 'other-token' and takes only that token. */
function otherServer(calls: Calls) {
  const first = global.fetch;
  global.fetch = jest.fn(async (input: unknown, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const url = String(input);
    if (!url.startsWith(OTHER)) return first(input as RequestInfo, init as RequestInit);
    const method = init.method || 'GET';
    const token = init.headers?.['X-Session-Token'];
    calls.push({ url, method, token, body: init.body });
    if (url === `${OTHER}/api/auth/session` && method === 'POST') return sessionAnswer('other-token', elsewhere, 'other-session');
    if (url === `${OTHER}/api/auth/session` && method === 'GET') {
      return token === 'other-token' ? sessionAnswer('other-token', elsewhere, 'other-session') : { ok: false, status: 401 };
    }
    if (method === 'PATCH' || method === 'DELETE') return tookIt();
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
}
/** The requests to OTHER that carried the token the first server issued. */
const leaked = (calls: Calls) => calls.filter((call) => call.url.startsWith(OTHER) && call.token === 'saved-token');

beforeEach(() => {
  jest.resetModules();
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
});
afterEach(() => { jest.restoreAllMocks(); });

it('binds a session saved before its server was kept to the server that takes its token, and sends that token to no other address', async () => {
  // The previous release saved the row with no server address.
  (await oldTab({ alerts: [], sessions: [session] })).close();
  const { calls } = server({ profile: () => tookIt(), end: () => tookIt() });
  const first = await tab();
  await first.auth.getState().initialize();
  expect(first.auth.getState()).toMatchObject({ sessionToken: 'saved-token', sessionServerUrl: API });
  await waitFor(async () => expect((await stored('local_session')).find((row) => row.id === 'saved-session')?.serverUrl).toBe(API));

  saveAddress(OTHER);
  await first.auth.getState().refreshSession();
  await first.auth.getState().updateProfile({ displayName: 'Changed name' }).catch(() => undefined);
  const second = await tab();
  await second.auth.getState().initialize();
  await second.auth.getState().refreshSession();
  expect(leaked(calls)).toEqual([]);
});

it('keeps the session of the server used before when the newly saved server cannot be reached, and uses it again back at that server', async () => {
  (await oldTab({ alerts: [], sessions: [{ ...session, serverUrl: API }] })).close();
  const { calls } = server();
  const first = await tab();
  await first.auth.getState().initialize();
  expect(first.auth.getState()).toMatchObject({ sessionId: 'saved-token-session', sessionServerUrl: API });

  // The new address does not answer.
  saveAddress(OTHER);
  const away = await tab();
  await away.auth.getState().initialize();
  expect(away.auth.getState()).toMatchObject({ sessionToken: 'saved-token', sessionServerUrl: API, mode: 'local-only' });
  expect((await stored('local_session')).map((row) => row.id)).toEqual(['saved-session']);

  saveAddress(API);
  const back = await tab();
  await back.auth.getState().initialize();
  expect(back.auth.getState()).toMatchObject({ sessionToken: 'saved-token', sessionServerUrl: API, mode: 'full' });
  expect(calls.filter((call) => call.method === 'POST' && call.url.startsWith(API))).toEqual([]);
  expect(leaked(calls)).toEqual([]);
});

it('after the address changes, a refresh, a profile change and a sign-out send the old token to no other address, and the sign-out ends it at its own server', async () => {
  (await oldTab({ alerts: [], sessions: [{ ...session, serverUrl: API }] })).close();
  const { calls } = server({ profile: () => tookIt(), end: () => tookIt() });
  otherServer(calls);
  const first = await tab();
  await first.auth.getState().initialize();
  expect(first.auth.getState()).toMatchObject({ sessionToken: 'saved-token', sessionServerUrl: API });

  // The next load at the new address makes a session there, bound to it.
  saveAddress(OTHER);
  const next = await tab();
  await next.auth.getState().initialize();
  expect(next.auth.getState()).toMatchObject({ sessionToken: 'other-token', sessionServerUrl: OTHER });
  expect(leaked(calls)).toEqual([]);

  // The tab that holds the first session has not reloaded.
  await first.auth.getState().refreshSession();
  await expect(first.auth.getState().updateProfile({ displayName: 'Changed name' }))
    .rejects.toThrow('This session belongs to another server; the profile change was not saved.');
  await first.auth.getState().logout();
  expect(leaked(calls)).toEqual([]);
  expect(calls.filter((call) => call.method === 'DELETE').map(({ url, token }) => ({ url, token })))
    .toEqual([{ url: `${API}/api/auth/session`, token: 'saved-token' }]);
});

it('keeps a session when the saved address names its server with other letter case and its default port', async () => {
  (await oldTab({ alerts: [], sessions: [{ ...session, serverUrl: API, profile }] })).close();
  const { calls } = server();
  // Requests reach the server whatever the case of its name.
  const first = global.fetch;
  global.fetch = ((input: unknown, init?: RequestInit) => first(new URL(String(input)).href, init)) as typeof fetch;
  saveAddress('https://Monitor.Example.test:443');
  const { auth } = await tab();
  await auth.getState().initialize();
  expect(auth.getState()).toMatchObject({ sessionToken: 'saved-token', mode: 'full' });
  expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
});

it('saves no new session when the read for a session of the saved server fails, as when the first read fails', async () => {
  (await oldTab({ alerts: [], sessions: [{ ...session, serverUrl: OTHER }] })).close();
  server({ create: () => sessionAnswer('new-token', elsewhere, 'new-session') });
  jest.resetModules();
  // The read of the sessions of the saved server fails; the first read answers.
  jest.doMock('@/lib/client-db', () => {
    const actual = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db');
    return { ...actual, readLocalSession: async (id: string | null, usable?: unknown) => {
      if (usable) throw new DOMException('The session store cannot be read', 'UnknownError');
      return actual.readLocalSession(id);
    } };
  });
  let auth!: (typeof import('@/stores/auth-store'))['useAuthStore'];
  try {
    auth = (await import('@/stores/auth-store')).useAuthStore;
  } finally {
    jest.dontMock('@/lib/client-db');
  }
  await auth.getState().initialize();
  expect(auth.getState().sessionToken).toBe('new-token');
  expect((await stored('local_session')).map((row) => row.id)).toEqual(['saved-session']);
});

it('a session saved before its server was kept, restored while its server does not answer, goes to no other address', async () => {
  (await oldTab({ alerts: [], sessions: [session] })).close();
  // The server does not answer the check: set-up restores the saved session.
  server({ check: () => { throw new TypeError('Failed to fetch'); } });
  const { auth } = await tab();
  await auth.getState().initialize();
  expect(auth.getState()).toMatchObject({ sessionToken: 'saved-token', mode: 'local-only' });
  const { sessionTokenFor } = await import('@/lib/session-address');
  expect(sessionTokenFor(auth.getState(), API)).toBe('saved-token');
  saveAddress(OTHER);
  expect(sessionTokenFor(auth.getState(), OTHER)).toBeNull();
});

it('a session saved before its server was kept, held while the session store cannot be read and its server does not answer, goes to no other address', async () => {
  (await oldTab()).close();
  // The earlier release kept the token with no server address.
  holdToken('saved-token');
  server({ check: unreachable });
  jest.resetModules();
  jest.doMock('@/lib/client-db', () => {
    const actual = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db');
    return { ...actual, readLocalSession: async () => { throw new DOMException('The session store cannot be read', 'UnknownError'); } };
  });
  let auth!: (typeof import('@/stores/auth-store'))['useAuthStore'];
  try {
    auth = (await import('@/stores/auth-store')).useAuthStore;
  } finally {
    jest.dontMock('@/lib/client-db');
  }
  await auth.getState().initialize();
  expect(auth.getState().sessionToken).toBe('saved-token');
  const { sessionTokenFor } = await import('@/lib/session-address');
  expect(sessionTokenFor(auth.getState(), API)).toBe('saved-token');
  saveAddress(OTHER);
  expect(sessionTokenFor(auth.getState(), OTHER)).toBeNull();
});

it('a session saved before its server was kept, restored while its server did not answer, is not asked about at an address saved before the next load', async () => {
  (await oldTab({ alerts: [], sessions: [session] })).close();
  // Load 1: the server at the address saved then does not answer, and set-up restores the saved session.
  const { calls } = server({ check: unreachable });
  const first = await tab();
  await first.auth.getState().initialize();
  expect(first.auth.getState()).toMatchObject({ sessionToken: 'saved-token', sessionServerUrl: API });

  // The person saves another server and loads again.
  otherServer(calls);
  saveAddress(OTHER);
  const second = await tab();
  await second.auth.getState().initialize();
  expect(leaked(calls)).toEqual([]);
  expect(second.auth.getState().sessionToken).not.toBe('saved-token');
});

it.each(['held in memory while the session store cannot be read', 'restored from its row'])(
  'a session saved before its server was kept, %s, goes to no address saved while its check waits, before or after set-up ends',
  async (path) => {
    if (path === 'restored from its row') (await oldTab({ alerts: [], sessions: [session] })).close();
    else {
      (await oldTab()).close();
      holdToken('saved-token');
    }
    let fail!: (error: Error) => void;
    const { checks } = server({ check: () => new Promise((_answer, failed) => { fail = failed; }) });
    jest.resetModules();
    if (path !== 'restored from its row') {
      jest.doMock('@/lib/client-db', () => {
        const actual = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db');
        return { ...actual, readLocalSession: async () => { throw new DOMException('The session store cannot be read', 'UnknownError'); } };
      });
    }
    let auth!: (typeof import('@/stores/auth-store'))['useAuthStore'];
    try {
      auth = (await import('@/stores/auth-store')).useAuthStore;
    } finally {
      jest.dontMock('@/lib/client-db');
    }
    const { sessionTokenFor } = await import('@/lib/session-address');
    const setUp = auth.getState().initialize();
    await waitFor(() => expect(checks()).toHaveLength(1));
    // Another tab saves another server's address while the check waits.
    saveAddress(OTHER);
    expect(sessionTokenFor(auth.getState(), OTHER)).toBeNull();
    fail(new TypeError('Failed to fetch'));
    await setUp;
    expect(auth.getState().sessionToken).toBe('saved-token');
    expect(sessionTokenFor(auth.getState(), OTHER)).toBeNull();
    expect(sessionTokenFor(auth.getState(), API)).toBe('saved-token');
  },
);

it('a session saved before its server was kept, restored while no server address is saved, goes to no address saved later, on that load or the next', async () => {
  (await oldTab({ alerts: [], sessions: [session] })).close();
  // No server address is saved: set-up cannot ask about the session, and restores it.
  const first = await tab();
  await first.auth.getState().initialize();
  expect(first.auth.getState().sessionToken).toBe('saved-token');

  const calls: Calls = [];
  otherServer(calls);
  saveAddress(OTHER);
  const { sessionTokenFor } = await import('@/lib/session-address');
  expect(sessionTokenFor(first.auth.getState(), OTHER)).toBeNull();
  await first.auth.getState().refreshSession();
  const second = await tab();
  await second.auth.getState().initialize();
  expect(leaked(calls)).toEqual([]);
});

it('a session saved before its server was kept, in its row only, is asked about at the address saved as set-up starts, not one saved while the row is read', async () => {
  (await oldTab({ alerts: [], sessions: [session] })).close();
  const { calls } = server({ check: unreachable });
  otherServer(calls);
  jest.resetModules();
  let release!: () => void;
  const reading = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const readStarted = new Promise<void>((resolve) => { started = resolve; });
  jest.doMock('@/lib/client-db', () => {
    const actual = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db');
    return { ...actual, readLocalSession: async (...args: Parameters<typeof actual.readLocalSession>) => {
      started();
      await reading;
      return actual.readLocalSession(...args);
    } };
  });
  let auth!: (typeof import('@/stores/auth-store'))['useAuthStore'];
  try {
    auth = (await import('@/stores/auth-store')).useAuthStore;
  } finally {
    jest.dontMock('@/lib/client-db');
  }
  const setUp = auth.getState().initialize();
  await readStarted;
  // Another tab saves another server's address while set-up reads the saved session.
  saveAddress(OTHER);
  release();
  await setUp;
  expect(leaked(calls)).toEqual([]);
  const { sessionTokenFor } = await import('@/lib/session-address');
  expect(sessionTokenFor(auth.getState(), OTHER)).toBeNull();
});

it('a session saved before its server was kept, on a page that starts no set-up, goes only to the address saved at that load, also after a reload', async () => {
  // History, Webhooks, Export and Admin read the session the browser kept; none of them starts set-up.
  holdToken('saved-token');
  server();
  const page = await tab();
  const { sessionTokenFor } = await import('@/lib/session-address');
  expect(sessionTokenFor(page.auth.getState(), API)).toBe('saved-token');
  saveAddress(OTHER);
  expect(sessionTokenFor(page.auth.getState(), OTHER)).toBeNull();
  const reloaded = await tab();
  const { sessionTokenFor: afterReload } = await import('@/lib/session-address');
  expect(afterReload(reloaded.auth.getState(), OTHER)).toBeNull();
});
