/** @jest-environment jsdom */
/**
 * A page sends a server session's token only to the server that issued it
 *
 * After the saved server address changes, a page that has not reloaded asks
 * the new address without the old server's token.
 */
import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import WebhooksPage from '@/app/webhooks/page';
import { useAuthStore } from '@/stores/auth-store';

afterEach(() => {
  cleanup();
  useAuthStore.setState({ sessionToken: null, sessionServerUrl: null, isAuthenticated: false });
});

it('Webhooks asks a newly saved address without the token another server issued', async () => {
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'https://next.example' }));
  useAuthStore.setState({
    isInitialized: true, isAuthenticated: true, sessionToken: 'issued-by-home', sessionServerUrl: 'https://home.example',
  });
  const sent: Array<{ url: string; token: string | undefined }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), token: ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'] });
    return { ok: false, status: 401, json: async () => ({}) } as Response;
  }) as jest.Mock;
  render(<WebhooksPage />);
  await waitFor(() => expect(sent.some((call) => call.url === 'https://next.example/api/webhooks')).toBe(true));
  expect(sent.filter((call) => call.token === 'issued-by-home')).toEqual([]);
});

it('Webhooks sends the token to the server that issued it', async () => {
  localStorage.setItem('safeos_backend_config', JSON.stringify({ apiUrl: 'https://home.example' }));
  useAuthStore.setState({
    isInitialized: true, isAuthenticated: true, sessionToken: 'issued-by-home', sessionServerUrl: 'https://home.example',
  });
  const sent: Array<{ url: string; token: string | undefined }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), token: ((init?.headers ?? {}) as Record<string, string>)['X-Session-Token'] });
    return { ok: true, status: 200, json: async () => ({ data: [] }) } as Response;
  }) as jest.Mock;
  render(<WebhooksPage />);
  await waitFor(() => expect(sent).toContainEqual({ url: 'https://home.example/api/webhooks', token: 'issued-by-home' }));
});
