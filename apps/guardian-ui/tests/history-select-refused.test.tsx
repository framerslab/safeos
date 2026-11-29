/** @jest-environment jsdom */
/**
 * A selection the device refuses to delete
 *
 * When the device's store refuses every ticked alert, the alerts stay in the
 * list and stay ticked, and the select state says how many could not be
 * deleted and names the key on screen that tries again: Delete {k} alerts,
 * never Clear history, which the select state does not show.
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';

require('fake-indexeddb/auto');
jest.setTimeout(60000);
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});
jest.mock('next/navigation', () => ({
  usePathname: () => '/history/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ back: () => undefined, push: () => undefined, replace: () => undefined }),
}));

const SLOW = { timeout: 5000 };

beforeEach(() => {
  jest.resetModules();
  // Keep the renderer's React instance while recreating document-scoped stores.
  jest.doMock('react', () => React);
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Offline'));
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  jest.restoreAllMocks();
});

it('says how many alerts the device kept and names Delete {k} alerts when it refuses every ticked alert', async () => {
  const alerts = await import('@/lib/device-alerts');
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  const { useMonitoringStore: monitoring } = await import('@/stores/monitoring-store');
  const { useSettingsStore: settings } = await import('@/stores/settings-store');
  settings.setState({ globalMute: true });

  const at = Date.now() - 60 * 60 * 1000;
  await act(async () => {
    for (const [i, id] of ['motion-1-a', 'motion-2-b'].entries()) {
      monitoring.getState().addAlert({
        id, streamId: 'local', severity: 'low', message: 'Motion detected: 60% (threshold: 40%)',
        acknowledged: false, createdAt: new Date(at + i * 1000).toISOString(),
      });
    }
    await monitoring.getState().hydrateAlerts();
  });
  // The device's store refuses the delete.
  const asked: unknown[] = [];
  monitoring.setState({ deleteSaved: async (records) => { asked.push(records); return { result: 'failed' as const }; } });

  render(
    <Providers>
      <alerts.DeviceAlertsProvider>
        <History />
      </alerts.DeviceAlertsProvider>
    </Providers>,
  );
  const tab = screen.queryByRole('tab', { name: 'On this device' });
  if (tab) fireEvent.click(tab);

  const rows = () => Array.from(document.querySelectorAll('[data-history-list] > [role="listitem"]'));
  await waitFor(() => expect(rows()).toHaveLength(2), SLOW);
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  const boxes = await screen.findAllByRole('checkbox', { name: /^Select: Motion, / });
  expect(boxes).toHaveLength(2);
  for (const box of boxes) fireEvent.click(box);
  expect(screen.getByText('2 selected')).toBeTruthy();

  fireEvent.click(within(document.querySelector('[data-select-bar]') as HTMLElement).getByRole('button', { name: 'Delete 2 alerts' }));
  const question = await screen.findByRole('alertdialog', { name: 'Delete 2 alerts and their pictures? This cannot be undone.' });
  fireEvent.click(within(question).getByRole('button', { name: 'Delete 2 alerts' }));

  expect(await screen.findByText('2 alerts could not be deleted on this device. They stay ticked. Press Delete 2 alerts to try again.', undefined, SLOW)).toBeTruthy();
  expect(asked).toHaveLength(1);
  // Clear history is not on screen in the select state, so the words do not send the person there.
  expect(screen.queryByText(/Press Clear history/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Clear history' })).toBeNull();
  // Both alerts stay, ticked, and the key the words name is on screen.
  expect(rows()).toHaveLength(2);
  for (const box of screen.getAllByRole('checkbox', { name: /^Select: Motion, / })) expect((box as HTMLInputElement).checked).toBe(true);
  expect(within(document.querySelector('[data-select-bar]') as HTMLElement).getByRole('button', { name: 'Delete 2 alerts' })).toBeTruthy();
});
