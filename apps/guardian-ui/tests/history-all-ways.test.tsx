/** @jest-environment jsdom */
/**
 * History lists the alerts of all four ways and marks them as seen
 *
 * Wildlife's sightings join Motion and sound's alerts and the frames of Lost
 * and Found and People in History's list. Opening History marks every new
 * alert as seen, once for each opening, so an alert that arrives while it is
 * open stays new. History takes what another tab saved without its loading
 * wheel, and a record whose dates do not parse is listed, last, with no time.
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { openDB } from 'idb';
import { IDBFactory } from 'fake-indexeddb';
import { stored } from './helpers/saved-history';
import { installTabChannel, type OtherTab } from './helpers/tab-channel-stand-in';
import { barredWording, homeWordingInputs } from '../scripts/home-wording.cjs';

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
const KEY = 'safeos-history-seen';
const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

let other: OtherTab;
let clock: number;
const next = () => (clock += 1000);

async function app() {
  const alerts = await import('@/lib/device-alerts');
  const groups = await import('@/lib/alert-groups');
  const db = await import('@/lib/client-db');
  const { Providers } = await import('@/components/Providers');
  const { default: History } = await import('@/app/history/page');
  const { useMonitoringStore: monitoring } = await import('@/stores/monitoring-store');
  const { useAnimalAlertStore: animals } = await import('@/stores/animal-alert-store');
  const { useSettingsStore: settings } = await import('@/stores/settings-store');
  settings.setState({ globalMute: true });

  function Probe() {
    const { status, newAlerts } = alerts.useDeviceAlerts();
    return (
      <section aria-label="probe">
        <p data-testid="status">{status}</p>
        <ul aria-label="new alerts">
          {newAlerts.map((alert) => <li key={alert.id}>{groups.alertLine(alert, () => 'T')}</li>)}
        </ul>
      </section>
    );
  }

  const save = {
    motion: async (id: string) => {
      monitoring.getState().addAlert({
        id, streamId: 'local', severity: 'low', message: 'Motion detected: 60% (threshold: 40%)',
        acknowledged: false, createdAt: new Date(next()).toISOString(),
      });
      await monitoring.getState().hydrateAlerts();
    },
    pet: (id: string, name: string) => db.saveSubjectProfile({
      id, name, type: 'pet', description: '', fingerprint: {}, referenceImages: [],
      createdAt: new Date(clock).toISOString(), lastActiveAt: null, matchCount: 0,
    }),
    frame: (id: string, pet: string) => db.saveMatchFrame({
      id, subjectId: pet, frameData: PICTURE, thumbnailData: PICTURE, confidence: 80, timestamp: next(),
      details: { colorMatch: 80, dominantMatch: 80, edgeMatch: 80, sizeMatch: 80 },
      region: null, acknowledged: false, notes: '', exported: false, alerted: true,
    }),
    person: (id: string) => db.saveIntrusionFrame(peopleFrame(id)),
    sighting: async (id: string) => {
      animals.getState().addDetections([{
        id, type: 'bird', displayName: 'Bird', sizeCategory: 'small', dangerLevel: 'none',
        confidence: 0.9, bbox: [0, 0, 10, 10], timestamp: next(), frameData: PICTURE,
      }]);
    },
  };

  /** History as the app mounts it, with a probe of the same alerts beside it; "On this device" pressed unless `press` is false. */
  const openHistory = ({ press = true }: { press?: boolean } = {}) => {
    render(
      <Providers>
        <alerts.DeviceAlertsProvider>
          <History />
          <Probe />
        </alerts.DeviceAlertsProvider>
      </Providers>,
    );
    if (press) fireEvent.click(screen.getByRole('tab', { name: 'On this device' }));
  };

  /**
   * History opened inside a provider that has already read the device's
   * alerts, as when the app was open on another page first. Returns the call
   * that opens it.
   */
  const openHistoryLater = () => {
    let open: () => void = () => undefined;
    function Later() {
      const [shown, setShown] = React.useState(false);
      open = () => setShown(true);
      return shown ? <History /> : null;
    }
    render(
      <Providers>
        <alerts.DeviceAlertsProvider>
          <Later />
          <Probe />
        </alerts.DeviceAlertsProvider>
      </Providers>,
    );
    return () => {
      act(() => { open(); });
    };
  };

  /** This code has run once on the device: what it held then is written. */
  const firstRun = async () => {
    const shown = render(<alerts.DeviceAlertsProvider><Probe /></alerts.DeviceAlertsProvider>);
    await waitFor(() => expect(localStorage.getItem(KEY)).not.toBeNull(), SLOW);
    shown.unmount();
  };

  return { alerts, groups, db, monitoring, animals, save, openHistory, openHistoryLater, firstRun };
}

function peopleFrame(id: string) {
  return {
    id, frameData: PICTURE, thumbnailData: PICTURE, timestamp: next(), personCount: 1, allowedCount: 0,
    detections: [], acknowledged: false, notes: '', exported: false,
  };
}

/** Writes records through a connection of its own, as another tab does. */
async function putOwn(store: string, rows: object[]) {
  const db = await openDB('safeos-guardian');
  try {
    for (const row of rows) await db.put(store, row);
  } finally {
    db.close();
  }
}

const probeLines = () => within(screen.getByRole('list', { name: 'new alerts' })).queryAllByRole('listitem').map((item) => item.textContent);
/** The entry in History's list that holds these words. */
const entryOf = (words: string) => screen.getByText(words).closest('li') as HTMLElement;
/** The time an entry shows, under its kind. */
const timeOf = (entry: HTMLElement) => entry.querySelector('.history-row__time')?.textContent ?? '';

/** History opened on a device that holds one new alert of each way; it marks them. */
async function openedOnFourNew(m: Awaited<ReturnType<typeof app>>) {
  await m.firstRun();
  await act(async () => {
    await m.save.motion('motion-1-a');
    await m.save.pet('mittens', 'Mittens');
    await m.save.frame('match-1', 'mittens');
    await m.save.person('intrusion-1');
    await m.save.sighting('animal-1');
  });

  m.openHistory();

  await waitFor(async () => {
    expect((await stored('alert_cache')).map((record) => record.acknowledged)).toEqual([true]);
    expect((await stored('match_frame')).map((record) => record.acknowledged)).toEqual([true]);
    expect((await stored('intrusion_frame')).map((record) => record.acknowledged)).toEqual([true]);
    expect(m.animals.getState().detectionHistory.map((entry) => entry.acknowledged)).toEqual([true]);
  }, SLOW);
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'unacknowledged' } });
  await waitFor(() => expect(screen.getByText('No unacknowledged alerts in History.')).toBeTruthy(), SLOW);
}

beforeEach(() => {
  jest.resetModules();
  // Keep the renderer's React instance while recreating document-scoped stores.
  jest.doMock('react', () => React);
  global.indexedDB = new IDBFactory();
  localStorage.clear();
  // An hour ago, so no saved time is in the future, where a save would move it to now.
  clock = Date.now() - 60 * 60 * 1000;
  other = installTabChannel().otherTab();
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Offline'));
});

afterEach(() => {
  cleanup();
  // History keeps its Show choice in the address; the next test starts with none.
  window.history.replaceState(null, '', '/');
  jest.restoreAllMocks();
  delete (globalThis as unknown as { BroadcastChannel?: unknown }).BroadcastChannel;
});

it('lists a Wildlife sighting with its picture and its time', async () => {
  const m = await app();
  await act(() => m.save.sighting('animal-1'));

  m.openHistory();

  const entry = await waitFor(() => entryOf('Looks like a bird'), SLOW);
  expect(within(entry).getByText('Animals')).toBeTruthy();
  expect(entry.querySelector('img')?.getAttribute('src')).toBe(PICTURE);
  expect(timeOf(entry)).not.toBe('');
});

it('lists an Animals visit with no level word beside its kind, and how long a visit of four minutes stayed', async () => {
  const m = await app();
  await act(() => m.save.sighting('animal-1'));
  const [visit] = m.animals.getState().detectionHistory;
  await act(async () => {
    m.animals.getState().extendVisits([{ id: visit.id, at: visit.timestamp + 4 * 60_000 }]);
  });

  m.openHistory();

  const entry = await waitFor(() => entryOf('Looks like a bird. In view about 4 minutes'), SLOW);
  expect(within(entry).getByText('Animals')).toBeTruthy();
  expect(entry.querySelector('.history-row__level')).toBeNull();
  expect(entry.textContent).not.toMatch(/\bLow\b/);
});

it('opens on "On this device" when the device holds new alerts, and marks them seen there', async () => {
  const m = await app();
  await m.firstRun();
  await act(() => m.save.sighting('animal-1'));

  // A host with its own server opens History on this device's alerts too.
  m.openHistory({ press: false });

  const entry = await waitFor(() => entryOf('Looks like a bird'), SLOW);
  expect(within(entry).getByText('Animals')).toBeTruthy();
  await waitFor(() => expect(m.animals.getState().detectionHistory.map((e) => e.acknowledged)).toEqual([true]), SLOW);
  // The server's alerts stay one press away.
  expect(screen.getByRole('tab', { name: 'Server alerts' })).toBeTruthy();
});

it('says how many people were in view and that the watch allows fewer, in plain words', async () => {
  const m = await app();
  await act(() => m.save.person('intrusion-1'));
  m.openHistory();
  const entry = await waitFor(() => entryOf('1 person in view. More than this watch allows.'), SLOW);
  expect(within(entry).getByText('People')).toBeTruthy();
  expect(entry.textContent).not.toMatch(/unauthorized/i);
  for (const text of homeWordingInputs(entry)) expect(text).not.toMatch(barredWording);
});

it("lists only Wildlife's sightings under Show's Wildlife", async () => {
  const m = await app();
  await act(async () => {
    await m.save.sighting('animal-1');
    await m.save.person('intrusion-1');
  });
  m.openHistory();
  await waitFor(() => entryOf('Looks like a bird'), SLOW);
  const type = screen.getAllByRole('combobox')[0];
  expect(within(type).getByRole('option', { name: 'Animals' })).toBeTruthy();

  fireEvent.change(type, { target: { value: 'wildlife' } });

  expect(entryOf('Looks like a bird')).toBeTruthy();
  expect(screen.queryByText('1 person in view. More than this watch allows.')).toBeNull();
});

/** Presses Download the file and reads the file it hands the browser. */
async function downloaded(): Promise<any> {
  const button = await screen.findByRole('button', { name: 'Download the file' }, SLOW);
  let bundle: Blob | undefined;
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn((blob: Blob) => { bundle = blob; return 'blob:bundle'; }) });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(button);
  await waitFor(() => expect(bundle).toBeDefined(), SLOW);
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(bundle!);
  });
  // The button returns when the bundle's export marks have been saved.
  await screen.findByRole('button', { name: 'Download the file' }, SLOW);
  return JSON.parse(text);
}

it("puts Wildlife's sightings in the downloaded bundle, with the bundle's picture and incremental choices", async () => {
  const m = await app();
  await act(() => m.save.sighting('animal-1'));
  m.openHistory();
  await waitFor(() => entryOf('Looks like a bird'), SLOW);

  const first = await downloaded();
  expect(first.wildlife.sightings.map((s: { id: string }) => s.id)).toEqual(['animal-1']);
  expect(first.wildlife.sightings[0].frameData).toBeUndefined();

  // Marked as exported by the first download: an incremental bundle leaves it out.
  const second = await downloaded();
  expect(second.wildlife.sightings).toEqual([]);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Only saved pictures and sightings not downloaded before' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Include full-size pictures/ }));
  const third = await downloaded();
  expect(third.wildlife.sightings.map((s: { id: string; frameData?: string }) => [s.id, s.frameData])).toEqual([['animal-1', PICTURE]]);
});

it('waits for the previous bundle’s export marks before downloading again', async () => {
  let releaseMarks!: () => void;
  let startedMarking!: () => void;
  const held = new Promise<void>((resolve) => { releaseMarks = resolve; });
  const marking = new Promise<void>((resolve) => { startedMarking = resolve; });
  jest.doMock('@/lib/client-db', () => {
    const actual = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db');
    return {
      ...actual,
      markIntrusionFramesExported: async (ids: string[]) => {
        startedMarking();
        await held;
        await actual.markIntrusionFramesExported(ids);
      },
    };
  });

  try {
    const m = await app();
    await act(() => m.save.person('intrusion-1'));
    m.openHistory();
    await waitFor(() => entryOf('1 person in view. More than this watch allows.'), SLOW);

    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:bundle') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Download the file' }));
    await marking;
    expect(screen.getByRole('button', { name: 'Making the file…' })).toHaveProperty('disabled', true);

    const second = expect(downloaded()).resolves.toMatchObject({ security: { intrusionFrames: [] } });
    releaseMarks();
    await second;
  } finally {
    releaseMarks();
    jest.dontMock('@/lib/client-db');
  }
});

it('marks every new alert as seen when it opens', async () => {
  await openedOnFourNew(await app());
  await waitFor(() => expect(probeLines()).toEqual([]), SLOW);
});

it('does not mark an alert that arrives while it is open', async () => {
  const m = await app();
  await openedOnFourNew(m);

  // A minute later, so the frame starts an alert of its own and joins no run that was marked.
  clock += 60_000;
  await act(() => m.save.person('intrusion-late'));

  const entry = await waitFor(() => entryOf('1 person in view. More than this watch allows.'), SLOW);
  expect(within(entry).getByText('Unacknowledged')).toBeTruthy();
  await waitFor(() => expect(probeLines()).toEqual(['1 person in view at T']), SLOW);
  const late = (await stored('intrusion_frame')).find((record) => record.id === 'intrusion-late');
  expect(late?.acknowledged).toBe(false);
});

it('takes an alert another tab saved without its loading wheel', async () => {
  const m = await app();
  await m.firstRun();
  m.openHistory();
  await waitFor(() => expect(screen.getByText('History is empty')).toBeTruthy(), SLOW);

  // Whether the loading wheel shows at any moment between the word and the entry.
  let wheel = false;
  const watch = new MutationObserver(() => {
    if (document.querySelector('.animate-spin')) wheel = true;
  });
  watch.observe(document.body, { childList: true, subtree: true });
  await act(() => putOwn('intrusion_frame', [peopleFrame('intrusion-other')]));
  act(() => other.say({ type: 'alerts-changed' }));

  await waitFor(() => expect(entryOf('1 person in view. More than this watch allows.')).toBeTruthy(), SLOW);
  watch.disconnect();
  expect(wheel).toBe(false);
  expect(document.querySelector('.animate-spin')).toBeNull();
});

it("a press on a sighting's key marks it as seen and tells the other tabs", async () => {
  const m = await app();
  // Saved before this code first ran, so History does not mark it when it opens.
  await act(() => m.save.sighting('animal-1'));
  m.openHistory();
  const entry = await waitFor(() => entryOf('Looks like a bird'), SLOW);
  await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'), SLOW);
  other.heard.length = 0;

  fireEvent.click(within(entry).getByRole('button', { name: 'Acknowledge' }));

  await waitFor(() => expect(m.animals.getState().detectionHistory.find((sighting) => sighting.id === 'animal-1')?.acknowledged).toBe(true), SLOW);
  await waitFor(() => expect(other.heard).toContainEqual({ type: 'alerts-changed' }), SLOW);
});

it('lists an alert whose dates do not parse, with no error', async () => {
  const m = await app();
  // The database is made as the app makes it; the records are put in as an older version or a server left them.
  await m.db.getAllMatchFrames();
  const record = {
    monitoring: true, producer: 'monitoring', savedBeforeUpgrade: false, retentionClass: 'new', acknowledgementOrder: 1,
    streamId: 'local', severity: 'low', acknowledged: false, syncedAt: new Date().toISOString(),
  };
  await putOwn('alert_cache', [
    { ...record, id: 'motion-1731600000000-abc', message: 'Dated by its id', createdAt: 'not a date' },
    { ...record, id: 'server-x-y', message: 'With no date', createdAt: 'nor this', timestamp: 'nor this' },
  ]);
  await act(() => m.monitoring.getState().hydrateAlerts());

  m.openHistory();

  // A watch alert is listed by its kind, at the time its id carries; a record with no time shows none.
  const { dateAtTime } = await import('@/lib/alert-pictures/words');
  const dated = await waitFor(() => {
    const row = document.querySelector<HTMLElement>('[data-history-row]');
    expect(row).not.toBeNull();
    return row!;
  }, SLOW);
  expect(dated.textContent).toContain('Motion');
  expect(dated.textContent).toContain(dateAtTime(1731600000000));
  const undated = entryOf('With no date');
  expect(timeOf(undated)).toBe('');
  expect(dated.compareDocumentPosition(undated) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(undated.nextElementSibling).toBeNull();
});

describe('when its list is read late, or cannot be read', () => {
  type ClientDb = typeof import('@/lib/client-db');
  let release: () => void = () => undefined;
  afterEach(() => {
    release();
    jest.dontMock('@/lib/client-db');
  });

  it('marks only the alerts it opened on when one arrives while its list is still being read', async () => {
    const held = new Promise<void>((resolve) => { release = resolve; });
    jest.doMock('@/lib/client-db', () => {
      const actual = jest.requireActual<ClientDb>('@/lib/client-db');
      return {
        ...actual,
        readNewestIntrusionFrames: async (limit: number) => {
          await held;
          return actual.readNewestIntrusionFrames(limit);
        },
      };
    });
    const m = await app();
    await m.firstRun();
    await act(() => m.save.sighting('animal-1'));

    // The app has read the device's alerts on another page; then History opens.
    const show = m.openHistoryLater();
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'), SLOW);
    await waitFor(() => expect(probeLines()).toHaveLength(1), SLOW);
    show();
    fireEvent.click(await screen.findByRole('tab', { name: 'On this device' }));

    // Another tab saves an alert while History still reads its list.
    await act(() => putOwn('intrusion_frame', [peopleFrame('intrusion-late')]));
    act(() => other.say({ type: 'alerts-changed' }));
    await waitFor(() => expect(probeLines()).toHaveLength(2), SLOW);

    await act(async () => { release(); });
    await waitFor(() => expect(m.animals.getState().detectionHistory.map((e) => e.acknowledged)).toEqual([true]), SLOW);
    await waitFor(() => expect(probeLines()).toEqual(['1 person in view at T']), SLOW);
    const late = (await stored('intrusion_frame')).find((record) => record.id === 'intrusion-late');
    expect(late?.acknowledged).toBe(false);
  });

  it('marks nothing when its alerts are first read after another tab changed them', async () => {
    let holdNext = false;
    const held = new Promise<void>((resolve) => { release = resolve; });
    jest.doMock('@/lib/client-db', () => {
      const actual = jest.requireActual<ClientDb>('@/lib/client-db');
      return {
        ...actual,
        // The device's alerts are read through this: once armed, the next read waits.
        readAllIntrusionFrames: async () => {
          if (holdNext) {
            holdNext = false;
            await held;
          }
          return actual.readAllIntrusionFrames();
        },
      };
    });
    const m = await app();
    await m.firstRun();
    await act(() => m.save.sighting('animal-1'));

    // History opens while the device's alerts are still being read.
    holdNext = true;
    m.openHistory();
    expect(screen.getByTestId('status').textContent).toBe('reading');

    // Another tab saves an alert before that read ends; the read its word starts holds both.
    await act(() => putOwn('intrusion_frame', [peopleFrame('intrusion-late')]));
    act(() => other.say({ type: 'alerts-changed' }));
    await waitFor(() => expect(probeLines()).toHaveLength(2), SLOW);
    await waitFor(() => expect(entryOf('1 person in view. More than this watch allows.')).toBeTruthy(), SLOW);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });

    const late = (await stored('intrusion_frame')).find((record) => record.id === 'intrusion-late');
    expect(late?.acknowledged).toBe(false);
    expect(probeLines()).toHaveLength(2);
  });

  it('marks nothing when its list cannot be read', async () => {
    jest.doMock('@/lib/client-db', () => ({
      ...jest.requireActual<ClientDb>('@/lib/client-db'),
      readNewestIntrusionFrames: async () => {
        throw new Error('The browser will not read the saved frames.');
      },
    }));
    const m = await app();
    await m.firstRun();
    await act(() => m.save.sighting('animal-1'));

    m.openHistory();

    await waitFor(() => expect(screen.getByText('History could not be read on this device.')).toBeTruthy(), SLOW);
    await waitFor(() => expect(probeLines()).toHaveLength(1), SLOW);
    expect(m.animals.getState().detectionHistory.map((e) => e.acknowledged)).toEqual([false]);
  });
});
