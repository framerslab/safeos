/** @jest-environment jsdom */
/**
 * A start call opens the dashboard
 *
 * Every start call on the public pages opens /dashboard/?way=<way>. The
 * dashboard reads the way, remembers it as the way Start watching uses (a
 * refused write throws nothing), takes the query out of the address without
 * a reload, and its line names that way on every device, set up or not. On a
 * device whose setup is not done the key reads Start watching and does
 * setup's camera step in place: it asks for the camera and the microphone
 * with setup's own request, records setup with the answer that fits the way,
 * then starts the way as Start watching does on a set-up device. A refusal
 * says what setup says then and offers Open setup with the way named. The
 * camera, the browser's answers, the other tabs and the start itself are
 * stand-ins.
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Dashboard } from '@/components/dashboard/Dashboard';
import { cameraAskNow } from '@/lib/browser-asks';
import { getAllSubjectProfiles, type SubjectProfileDB } from '@/lib/client-db';
import { useDeviceAlerts, type DeviceAlerts } from '@/lib/device-alerts';
import { startWatch } from '@/lib/start-watch';
import { forgetVisit } from '@/lib/visit-store';
import { readLastWay, rememberWay } from '@/lib/watch-session';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useSettingsStore } from '@/stores/settings-store';
import { BABY_STATEMENT } from '@/components/setup/UseChoice';

const words = (element: Element | null | undefined) =>
  (element?.textContent || '').replace(/’/g, "'").replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const bare = (address: string | null | undefined) => (address || '').replace(/(?<=[^/])\/(?=$|[?#])/, '');

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/dashboard/',
}));

jest.mock('@/lib/client-db', () => ({
  ...jest.requireActual('@/lib/client-db'),
  getAllSubjectProfiles: jest.fn(),
}));

jest.mock('@/lib/device-alerts', () => ({
  useDeviceAlerts: jest.fn(),
}));

jest.mock('@/lib/browser-asks', () => ({
  useCameraAsk: () => 'not-asked',
  useMicrophoneAsk: () => 'not-asked',
  useNotificationAsk: () => ({ ask: 'granted', request: async () => undefined }),
  cameraAskNow: jest.fn(),
}));

jest.mock('@/lib/short-lived-storage', () => ({
  ...jest.requireActual('@/lib/short-lived-storage'),
  useStorageEnds: () => false,
}));

jest.mock('@/lib/model-on-device', () => ({
  ...jest.requireActual('@/lib/model-on-device'),
  useModelOnDevice: () => true,
}));

jest.mock('@/lib/tab-channel', () => ({
  ...jest.requireActual('@/lib/tab-channel'),
  useOtherTabWatch: () => false,
  askOtherTabs: jest.fn(async () => ({ watching: false })),
  releaseStart: jest.fn(),
}));

// The server this device has saved: none unless a test names one.
let mockApiUrl = '';
jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({ status: { api: 'disconnected', ollama: 'disconnected' }, config: { apiUrl: mockApiUrl, wsUrl: '' } }),
}));

jest.mock('@/lib/websocket', () => ({
  useWebSocket: jest.fn(() => ({ isConnected: false, sendMessage: jest.fn() })),
}));

// The start a set-up device's Start watching makes: it opens the way's page.
jest.mock('@/lib/start-watch', () => {
  const actual = jest.requireActual('@/lib/start-watch');
  return {
    ...actual,
    startWatch: jest.fn(async (choice: { way: string; pet?: unknown }, go: (address: string) => void) => {
      go(actual.startAddress(choice));
      return 'opened';
    }),
  };
});

const savedSubjects = jest.mocked(getAllSubjectProfiles);
const deviceAlerts = jest.mocked(useDeviceAlerts);
const askNow = jest.mocked(cameraAskNow);
const started = jest.mocked(startWatch);

const LOST_FOUND = "Start watching uses Lost and Found. Add your pet's photos first.";
const MOTION = 'Start watching uses Motion and sound.';
const PEOPLE = 'Start watching uses People.';
const WILDLIFE = 'Start watching uses Animals.';
const STAYS = 'The picture stays on this device.';
const SENT = 'This device sends the picture to your own server while it watches.';
const CORD = 'Keep this device and its cord at least 3 feet (1 metre) from the crib.';
const ASK = 'Ask before you watch or listen to another adult. Laws on recording sound differ by place.';
const BLOCKED = "The camera is blocked for safeos.sh in this browser. Allow it in the site's settings, then press Try again.";

const LINES: ReadonlyArray<[string, string]> = [
  ['lost-found', LOST_FOUND],
  ['monitor', MOTION],
  ['security', PEOPLE],
  ['wildlife', WILDLIFE],
];

function alertsRead(): DeviceAlerts {
  return {
    status: 'ready',
    newAlerts: [],
    storageFull: false,
    markAllSeen: jest.fn(async (): Promise<void> => undefined),
    readAgain: jest.fn(),
  } as unknown as DeviceAlerts;
}

function setUpDevice() {
  useOnboardingStore.setState({
    isComplete: true,
    selectedScenario: 'pet',
    acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
  });
}

/** A camera stream whose tracks can be stopped. */
function stream() {
  const video = { kind: 'video', readyState: 'live', stop: jest.fn() };
  const audio = { kind: 'audio', readyState: 'live', stop: jest.fn() };
  return {
    tracks: [video, audio],
    value: {
      getTracks: () => [video, audio],
      getVideoTracks: () => [video],
      getAudioTracks: () => [audio],
    } as unknown as MediaStream,
  };
}

let getUserMedia: jest.Mock;

function opened(address: string) {
  window.history.replaceState(null, '', address);
}

async function shown() {
  const view = render(<Dashboard />);
  await act(async () => {});
  await act(async () => {});
  return view;
}

async function press(element: HTMLElement) {
  fireEvent.click(element);
  for (let n = 0; n < 5; n += 1) await act(async () => {});
}

const line = () => document.getElementById('dash-line');
const state = () => document.querySelector('section.dash-state') as HTMLElement;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: false,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
  sessionStorage.clear();
  forgetVisit();
  useOnboardingStore.getState().reset();
  useSettingsStore.getState().resetToDefaults();
  mockApiUrl = '';
  mockPush.mockReset();
  mockReplace.mockReset();
  savedSubjects.mockReset().mockResolvedValue([]);
  deviceAlerts.mockReset().mockReturnValue(alertsRead());
  askNow.mockReset().mockResolvedValue('not-asked');
  started.mockClear();
  getUserMedia = jest.fn();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  opened('/dashboard/');
});

afterEach(cleanup);

describe('the way a start call names', () => {
  it.each(LINES)('on a new device, ?way=%s names the way, is remembered and leaves the address', async (way, said) => {
    opened(`/dashboard/?way=${way}`);
    await shown();
    expect(words(line())).toBe(said);
    expect(readLastWay()).toEqual({ way });
    expect(window.location.pathname).toBe('/dashboard/');
    expect(window.location.search).toBe('');
    // No reload and no second page: the address changed in place.
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(LINES)('on a set-up device, ?way=%s names the way over the way last watched', async (way, said) => {
    setUpDevice();
    rememberWay(way === 'wildlife' ? 'security' : 'wildlife');
    opened(`/dashboard/?way=${way}`);
    await shown();
    expect(words(line())).toBe(said);
    expect(readLastWay()).toEqual({ way });
    expect(window.location.search).toBe('');
    expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
    // Setup said where the picture goes; a set-up device's dashboard does not repeat it.
    expect(state().querySelector('p.dash-picture-line')).toBeNull();
  });

  it("on a set-up device, a use page's call shows no setup notice", async () => {
    setUpDevice();
    opened('/dashboard/?way=monitor&use=baby');
    await shown();
    expect(window.location.search).toBe('');
    expect(state().querySelector('.dash-use-notice')).toBeNull();
  });

  it('keeps the pet Lost and Found last watched when its call opens the dashboard', async () => {
    setUpDevice();
    const mittens: SubjectProfileDB = {
      id: 'pet-1',
      name: 'Mittens',
      type: 'pet',
      description: '',
      fingerprint: null,
      referenceImages: [],
      createdAt: new Date(0).toISOString(),
      lastActiveAt: null,
      matchCount: 0,
    };
    savedSubjects.mockResolvedValue([mittens]);
    rememberWay('lost-found', 'pet-1');
    opened('/dashboard/?way=lost-found');
    await shown();
    expect(words(line())).toBe('Start watching uses Lost and Found, for Mittens.');
    expect(readLastWay()).toEqual({ way: 'lost-found', pet: 'pet-1' });
  });

  it('drops a way it does not know and names the way it would have used', async () => {
    setUpDevice();
    opened('/dashboard/?way=nap');
    await shown();
    expect(words(line())).toBe(MOTION);
    expect(readLastWay()).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('keeps the page as it is when the browser refuses the write', async () => {
    const refuse = (): never => {
      throw new DOMException('denied', 'SecurityError');
    };
    const refusals = [
      jest.spyOn(window.localStorage, 'setItem').mockImplementation(refuse),
      jest.spyOn(window.localStorage, 'removeItem').mockImplementation(refuse),
    ];
    try {
      opened('/dashboard/?way=security');
      expect(() => render(<Dashboard />)).not.toThrow();
      await act(async () => {});
      await act(async () => {});
      expect(words(line())).toBe(PEOPLE);
      expect(window.location.search).toBe('');
      expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
    } finally {
      for (const refusal of refusals) refusal.mockRestore();
    }
  });
});

describe("a new device's key", () => {
  it('reads Start watching, offers no setup key, and keeps the statement under it', async () => {
    opened('/dashboard/?way=lost-found');
    await shown();
    const key = screen.getByRole('button', { name: 'Start watching' });
    expect(key.getAttribute('aria-describedby')).toBe('dash-line');
    expect(screen.queryByRole('link', { name: 'Start setup' })).toBeNull();
    expect(words(state().querySelector('p.dash-statement'))).toBe(
      'SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the camera, so stay within reach.'
    );
    // Where the picture goes, as setup's camera step says it under the statement.
    const statement = state().querySelector('p.dash-statement');
    expect(statement?.nextElementSibling?.matches('p.dash-picture-line')).toBe(true);
    expect(words(state().querySelector('p.dash-picture-line'))).toBe(STAYS);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('says the picture goes to the server saved while the setting processes there, as setup does', async () => {
    mockApiUrl = 'https://server.example';
    useSettingsStore.getState().updateGlobalSettings({ processingMode: 'hybrid' });
    opened('/dashboard/?way=monitor');
    await shown();
    expect(words(state().querySelector('p.dash-picture-line'))).toBe(SENT);
  });

  it('asks for the camera and the microphone, records A lost pet, and opens Lost and Found to add the photos', async () => {
    const camera = stream();
    getUserMedia.mockResolvedValue(camera.value);
    opened('/dashboard/?way=lost-found');
    await shown();
    await press(screen.getByRole('button', { name: 'Start watching' }));

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({ audio: true });
    const record = useOnboardingStore.getState();
    expect(record.isComplete).toBe(true);
    expect(record.selectedScenario).toBe('pet');
    expect(record.lostFoundChosen).toBe(true);
    expect(record.cameraPermissionGranted).toBe(true);
    expect(record.microphonePermissionGranted).toBe(true);
    // Setup's camera is closed. With no pet saved, Start watching opens the
    // Lost and Found page, where the photos are added, and asks for no camera.
    for (const track of camera.tracks) expect(track.stop).toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/lost-found/');
  });

  it.each([
    ['monitor', 'pet', '/monitor/'],
    ['security', 'security', '/security/'],
    ['wildlife', 'security', '/monitor/?way=animals'],
  ])('for ?way=%s records the use %s and starts the way', async (way, use, page) => {
    getUserMedia.mockResolvedValue(stream().value);
    opened(`/dashboard/?way=${way}`);
    await shown();
    await press(screen.getByRole('button', { name: 'Start watching' }));

    const record = useOnboardingStore.getState();
    expect(record.isComplete).toBe(true);
    expect(record.selectedScenario).toBe(use);
    expect(record.lostFoundChosen).toBe(false);
    expect(started.mock.calls[0][0]).toEqual({ way });
    expect(mockPush).toHaveBeenCalledWith(page);
    expect(readLastWay()).toEqual({ way });
  });

  it.each([
    ['baby', 'baby'],
    ['elderly', 'elderly'],
    ['nap', 'pet'],
  ])("for a use page's call (&use=%s) records the use %s and drops the query", async (named, use) => {
    getUserMedia.mockResolvedValue(stream().value);
    opened(`/dashboard/?way=monitor&use=${named}`);
    await shown();
    expect(window.location.search).toBe('');
    expect(words(line())).toBe(MOTION);
    await press(screen.getByRole('button', { name: 'Start watching' }));

    expect(useOnboardingStore.getState().selectedScenario).toBe(use);
    expect(useOnboardingStore.getState().lostFoundChosen).toBe(false);
    expect(mockPush).toHaveBeenCalledWith('/monitor/');
  });

  it('says what setup says when the camera is refused, and offers Try again and Open setup with the way', async () => {
    getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    askNow.mockResolvedValue('blocked');
    opened('/dashboard/?way=security');
    await shown();
    await press(screen.getByRole('button', { name: 'Start watching' }));

    expect(words(state())).toContain(BLOCKED);
    const open = screen.getByRole('link', { name: 'Open setup' });
    expect(bare(open.getAttribute('href'))).toBe('/setup?next=security');
    expect(screen.getByRole('link', { name: 'How to allow the camera' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(useOnboardingStore.getState().isComplete).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('says the camera did not start when it fails, and starts nothing', async () => {
    getUserMedia.mockRejectedValue(new DOMException('busy', 'NotReadableError'));
    opened('/dashboard/?way=monitor');
    await shown();
    await press(screen.getByRole('button', { name: 'Start watching' }));

    expect(words(state())).toContain('The camera did not start. Another app or tab may be using it. Close it, then press Try again.');
    expect(bare(screen.getByRole('link', { name: 'Open setup' }).getAttribute('href'))).toBe('/setup?next=monitor');
    expect(useOnboardingStore.getState().isComplete).toBe(false);
    expect(started).not.toHaveBeenCalled();
  });

  it('a press after a refusal asks again and starts the way', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError')).mockResolvedValue(stream().value);
    opened('/dashboard/?way=monitor');
    await shown();
    await press(screen.getByRole('button', { name: 'Start watching' }));
    await press(screen.getByRole('button', { name: 'Try again' }));

    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(useOnboardingStore.getState().isComplete).toBe(true);
    expect(mockPush).toHaveBeenCalledWith('/monitor/');
  });

  it('two presses before the page shows the wait ask once, and the camera allowed then records setup and starts the way', async () => {
    let allow: (value: MediaStream) => void = () => undefined;
    getUserMedia.mockImplementation(() => new Promise<MediaStream>((resolve) => { allow = resolve; }));
    opened('/dashboard/?way=monitor');
    await shown();
    const key = screen.getByRole('button', { name: 'Start watching' });
    // Both presses reach the key before the page draws its wait.
    await act(async () => {
      key.click();
      key.click();
    });
    await act(async () => {
      allow(stream().value);
    });
    for (let n = 0; n < 5; n += 1) await act(async () => {});

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().isComplete).toBe(true);
    expect(mockPush).toHaveBeenCalledWith('/monitor/');
  });

  it.each([
    ['baby', [BABY_STATEMENT, CORD]],
    ['elderly', [ASK]],
  ])("before the press, a use page's call (&use=%s) says what setup says for that answer, under the statement", async (use, said) => {
    opened(`/dashboard/?way=monitor&use=${use}`);
    await shown();
    const notice = state().querySelector('p.dash-statement ~ .dash-use-notice');
    for (const sentence of said) expect(words(notice)).toContain(sentence);
    if (use === 'baby') {
      expect(screen.getByRole('link', { name: 'Safe-sleep guidance from the NIH, opens in a new tab' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Cord safety from the CPSC, opens in a new tab' })).toBeTruthy();
    }
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('says the baby notice for a device that holds A baby, and none for an answer that carries no notice', async () => {
    useOnboardingStore.setState({ selectedScenario: 'baby' });
    opened('/dashboard/?way=monitor');
    await shown();
    expect(words(state().querySelector('.dash-use-notice'))).toContain(BABY_STATEMENT);
    cleanup();

    useOnboardingStore.getState().reset();
    opened('/dashboard/?way=monitor');
    await shown();
    expect(state().querySelector('.dash-use-notice')).toBeNull();
    cleanup();

    opened('/dashboard/?way=lost-found');
    await shown();
    expect(state().querySelector('.dash-use-notice')).toBeNull();
  });

  it("keeps a use page's answer through a reload before the press", async () => {
    getUserMedia.mockResolvedValue(stream().value);
    opened('/dashboard/?way=monitor&use=baby');
    await shown();
    cleanup();

    // The page is loaded again from its clean address.
    opened('/dashboard/');
    await shown();
    expect(words(line())).toBe(MOTION);
    expect(words(state().querySelector('.dash-use-notice'))).toContain(BABY_STATEMENT);
    await press(screen.getByRole('button', { name: 'Start watching' }));

    expect(useOnboardingStore.getState().selectedScenario).toBe('baby');
    expect(mockPush).toHaveBeenCalledWith('/monitor/');
  });

  it('a later call that names no use replaces the answer a use page named', async () => {
    getUserMedia.mockResolvedValue(stream().value);
    opened('/dashboard/?way=monitor&use=elderly');
    await shown();
    cleanup();

    opened('/dashboard/?way=monitor');
    await shown();
    expect(state().querySelector('.dash-use-notice')).toBeNull();
    await press(screen.getByRole('button', { name: 'Start watching' }));
    expect(useOnboardingStore.getState().selectedScenario).toBe('pet');
  });
});
