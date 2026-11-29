/** @jest-environment jsdom */
/**
 * Clear history counts what the device holds, and deletes what it counted
 *
 * The panel's counts come from a full read of the device's stores at the
 * opening: a read the browser refuses offers no count it could not make, a
 * read for a panel that was closed is set aside, and a picture another tab
 * deleted is not counted. The age choices count at one time, and Delete
 * deletes those. A Show choice changed while the panel is open keeps the
 * chosen scope in view, and a Show choice that lists none leaves Clear
 * history on screen. A delete question open when the reload notice comes
 * deletes nothing.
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

// The full read of the People pictures that Clear history makes: refused, or held until the test lets it go.
const mockReads: { refuse: boolean; holding: boolean; gates: Array<() => void> } = { refuse: false, holding: false, gates: [] };
jest.mock('@/lib/client-db', () => {
  const actual = jest.requireActual('@/lib/client-db');
  return {
    ...actual,
    readAllIntrusionFrames: async () => {
      if (mockReads.holding) await new Promise<void>((resolve) => { mockReads.gates.push(resolve); });
      if (mockReads.refuse) throw new Error('The browser refused the read');
      return actual.readAllIntrusionFrames();
    },
  };
});

const SLOW = { timeout: 5000 };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

beforeEach(() => {
  jest.resetModules();
  jest.doMock('react', () => React);
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  mockReads.refuse = false;
  mockReads.holding = false;
  mockReads.gates = [];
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

const rows = () => Array.from(document.querySelectorAll('[data-history-list] > [role="listitem"]'));
const panel = async () => within(await screen.findByRole('group', { name: 'Clear history' }));

/** Motion alerts made at `times`, saved through the watch's store. */
async function seedMotion(times: number[]) {
  const { useMonitoringStore: monitoring } = await import('@/stores/monitoring-store');
  const { useSettingsStore: settings } = await import('@/stores/settings-store');
  settings.setState({ globalMute: true });
  await act(async () => {
    for (const [i, at] of times.entries()) {
      monitoring.getState().addAlert({
        id: `motion-${i + 1}-seed`, streamId: 'local', severity: 'low', message: 'Motion detected: 60% (threshold: 40%)',
        acknowledged: false, createdAt: new Date(at).toISOString(),
      });
    }
    await monitoring.getState().hydrateAlerts();
  });
  return monitoring;
}

/** A People picture saved in the device's store. */
async function seedPeople(id: string, at: number) {
  const { saveIntrusionFrame } = await import('@/lib/client-db');
  await saveIntrusionFrame({
    id, frameData: '', thumbnailData: '', timestamp: at, personCount: 2, allowedCount: 1,
    detections: [], acknowledged: false, notes: '', exported: false,
  } as any);
}

/** A record deleted straight from the device's store, as another tab's delete is: this tab hears nothing. */
const deleteUnheard = (store: string, id: string) => new Promise<void>((resolve, reject) => {
  const opening = indexedDB.open('safeos-guardian');
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result;
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  };
});

async function openHistory(count: number) {
  const alerts = await import('@/lib/device-alerts');
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  render(
    <Providers>
      <alerts.DeviceAlertsProvider>
        <History />
      </alerts.DeviceAlertsProvider>
    </Providers>,
  );
  const tab = screen.queryByRole('tab', { name: 'On this device' });
  if (tab) fireEvent.click(tab);
  await waitFor(() => expect(rows()).toHaveLength(count), SLOW);
}

it('a full count the browser refuses offers no choice it could not count, and Try again counts again', async () => {
  await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await openHistory(2);
  mockReads.refuse = true;
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  const clear = await panel();
  expect(await clear.findByText('History could not be counted on this device.', undefined, SLOW)).toBeTruthy();
  expect(clear.queryByRole('radio')).toBeNull();
  expect(clear.queryByRole('button', { name: /^Delete/ })).toBeNull();

  mockReads.refuse = false;
  fireEvent.click(clear.getByRole('button', { name: 'Try again' }));
  expect(await clear.findByRole('radio', { name: 'Everything in History (2)' }, SLOW)).toBeTruthy();
});

it('a count read for a Clear history panel that was closed is set aside', async () => {
  await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await openHistory(2);
  // The device's other readers (the dashboard's list of alerts) read the same store: each press's
  // read is the one it makes at once.
  mockReads.holding = true;
  const first = mockReads.gates.length;
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  expect(mockReads.gates).toHaveLength(first + 1);
  const closedPanel = mockReads.gates[first];
  fireEvent.keyDown(screen.getByRole('group', { name: 'Clear history' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Clear history' })).toBeNull());

  // A Wildlife sighting comes while the panel is closed.
  const { useAnimalAlertStore } = await import('@/stores/animal-alert-store');
  act(() => {
    useAnimalAlertStore.getState().addDetection({
      id: 'deer-1', type: 'deer', displayName: 'Deer', sizeCategory: 'large', dangerLevel: 'low', confidence: 0.9,
      bbox: [0, 0, 10, 10], timestamp: Date.now() - 3 * HOUR,
    } as any);
  });
  await waitFor(() => expect(rows()).toHaveLength(3), SLOW);

  const second = mockReads.gates.length;
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  expect(mockReads.gates).toHaveLength(second + 1);
  const openPanel = mockReads.gates[second];
  // The closed panel's read answers first, without the sighting.
  await act(async () => { closedPanel(); await new Promise((resolve) => setTimeout(resolve, 50)); });
  const clear = await panel();
  expect(clear.getByText('Counting the alerts…')).toBeTruthy();
  expect(clear.queryByRole('radio')).toBeNull();

  await act(async () => { openPanel(); });
  expect(await clear.findByRole('radio', { name: 'Everything in History (3)' }, SLOW)).toBeTruthy();
  mockReads.holding = false;
  for (const gate of mockReads.gates) gate();
});

it('Clear history counts the People pictures the store holds, not one another tab deleted after the list was read', async () => {
  await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await seedPeople('people-1', Date.now() - 3 * HOUR);
  await openHistory(3);
  await deleteUnheard('intrusion_frame', 'people-1');
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  const clear = await panel();
  expect(await clear.findByRole('radio', { name: 'Everything in History (2)' }, SLOW)).toBeTruthy();
});

it('Older than a day deletes what it counted: an alert that turns a day old after the count stays', async () => {
  const start = Date.now();
  let clock = start;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  // One alert over a day old, and one that turns a day old two seconds after the count.
  await seedMotion([start - DAY - 10 * 60 * 1000, start - DAY + 2000]);
  await openHistory(2);
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  const clear = await panel();
  fireEvent.click(await clear.findByRole('radio', { name: 'Older than a day (1)' }, SLOW));
  const key = clear.getByRole('button', { name: 'Delete 1 alert' });
  clock = start + 5000;
  fireEvent.click(key);
  expect(await screen.findByText('Deleted 1 alert.', undefined, SLOW)).toBeTruthy();
  await waitFor(() => expect(rows()).toHaveLength(1), SLOW);
});

it('a Show choice changed while Clear history is open keeps the chosen scope in view, with its count', async () => {
  await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await seedPeople('people-1', Date.now() - 3 * HOUR);
  await openHistory(3);
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'motion' } });
  await waitFor(() => expect(rows()).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  const clear = await panel();
  expect(((await clear.findByRole('radio', { name: 'The 2 alerts this list shows' }, SLOW)) as HTMLInputElement).checked).toBe(true);

  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'all' } });
  await waitFor(() => expect(rows()).toHaveLength(3));
  const chosen = clear.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked);
  expect(chosen.map((radio) => radio.getAttribute('value'))).toEqual(['list']);
  expect(clear.getByRole('radio', { name: 'The 3 alerts this list shows' })).toBeTruthy();
  expect(clear.getByRole('button', { name: 'Delete 3 alerts' })).toBeTruthy();
});

it('a Show choice that lists none leaves Clear history on screen, without the empty list as a choice', async () => {
  await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await openHistory(2);
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'people' } });
  expect(await screen.findByText('No People alerts in History.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
  const clear = await panel();
  expect(((await clear.findByRole('radio', { name: 'Everything in History (2)' }, SLOW)) as HTMLInputElement).checked).toBe(true);
  expect(clear.queryByRole('radio', { name: /this list shows/ })).toBeNull();
});

it('a row\'s delete question open when the reload notice comes deletes nothing', async () => {
  const monitoring = await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await openHistory(2);
  const asked = jest.fn();
  monitoring.setState({ deleteSaved: async (records) => { asked(records); return { result: 'deleted' as const, pictureIds: [] }; } });

  fireEvent.click(within(rows()[0] as HTMLElement).getByRole('button', { name: /^Delete alert: Motion, / }));
  await screen.findByRole('alertdialog');
  act(() => { window.dispatchEvent(new CustomEvent('safeos:database-status', { detail: 'Reload this page.' })); });
  expect((await screen.findAllByText('Reload this page before deleting.')).length).toBeGreaterThan(0);
  const question = screen.queryByRole('alertdialog');
  if (question) fireEvent.click(within(question).getByRole('button', { name: 'Delete alert' }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(asked).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(2);
});

it('the select bar\'s delete question open when the reload notice comes deletes nothing', async () => {
  const monitoring = await seedMotion([Date.now() - HOUR, Date.now() - 2 * HOUR]);
  await openHistory(2);
  const asked = jest.fn();
  monitoring.setState({ deleteSaved: async (records) => { asked(records); return { result: 'deleted' as const, pictureIds: [] }; } });

  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  for (const box of await screen.findAllByRole('checkbox', { name: /^Select: Motion, / })) fireEvent.click(box);
  fireEvent.click(within(document.querySelector('[data-select-bar]') as HTMLElement).getByRole('button', { name: 'Delete 2 alerts' }));
  await screen.findByRole('alertdialog');
  act(() => { window.dispatchEvent(new CustomEvent('safeos:database-status', { detail: 'Reload this page.' })); });
  expect((await screen.findAllByText('Reload this page before deleting.')).length).toBeGreaterThan(0);
  const question = screen.queryByRole('alertdialog');
  if (question) fireEvent.click(within(question).getByRole('button', { name: 'Delete 2 alerts' }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(asked).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(2);
});
