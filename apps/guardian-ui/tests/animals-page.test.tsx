/** @jest-environment jsdom */
// The Animals check on the camera watch, with a stand-in camera and model.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import MonitorPage from '@/app/monitor/page';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { showBrowserNotification } from '@/lib/browser-notification';
import { getAnimalDetector, type AnimalDetection } from '@/lib/animal-detection';
import { forgetVisit } from '@/lib/visit-store';
import { VISIT_SAVE_STEP_MS } from '@/lib/animal-visits';
import { getTTSManager } from '@/lib/tts-alerts';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';
import { useSettingsStore } from '@/stores/settings-store';
import { installCameraBrowser, startMonitoring } from './helpers/camera-browser';
import { barredWording } from '../scripts/home-wording.cjs';

jest.mock('@/lib/browser-notification', () => ({ showBrowserNotification: jest.fn() }));
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));
jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({ config: { wsUrl: 'wss://monitor.example.test' } }),
}));
jest.mock('@/lib/tab-channel', () => ({
  ...jest.requireActual('@/lib/tab-channel'),
  announceWatch: jest.fn(() => () => {}),
}));
// A model that is saved, and a detector whose answers each case gives.
const mockModel = { status: 'ready', setupComplete: true };
jest.mock('@/lib/detection-model', () => ({
  ...jest.requireActual('@/lib/detection-model'),
  useDetectionModel: () => mockModel,
}));
jest.mock('@/components/ModelDownloadProgress', () => ({ ModelDownloadProgress: () => null }));
jest.mock('@/lib/animal-detection', () => {
  const detector = {
    initialize: async () => {},
    dispose() {},
    updateConfig() {},
    processFrame: jest.fn(async () => null),
    forceDetection: async () => null,
  };
  return { ...jest.requireActual('@/lib/animal-detection'), getAnimalDetector: () => detector };
});
jest.mock('@/lib/tts-alerts', () => {
  const manager = { initialize: async () => {}, setCustomMessages() {}, speak: jest.fn(), stop: jest.fn() };
  return { ...jest.requireActual('@/lib/tts-alerts'), getTTSManager: () => manager };
});

const notifications = () => jest.mocked(showBrowserNotification).mock.calls;
const check = () => jest.mocked(getAnimalDetector().processFrame);

let seen = 0;
/** A cat in view at the moment of the check, as the detector returns it. */
const cat = (): AnimalDetection => ({
  id: `cat-${(seen += 1)}`, type: 'cat', displayName: 'Cat', sizeCategory: 'small', dangerLevel: 'none',
  confidence: 0.8, bbox: [0, 0, 40, 40], timestamp: Date.now(),
});
const answer = (animals: AnimalDetection[]) => ({ animals, largeAnimals: [], smallAnimals: animals, dangerousAnimals: [], processingTimeMs: 12 });

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/monitor/?way=animals');
  useMonitoringStore.getState().reset();
  forgetVisit();
  jest.clearAllMocks();
  check().mockReset().mockResolvedValue(null);
  useSettingsStore.setState({ globalMute: true });
  useOnboardingStore.setState({ selectedScenario: null, lostFoundChosen: false });
  useAnimalAlertStore.setState({
    isMonitoring: false,
    currentDetections: [],
    detectionHistory: [],
    settings: { ...DEFAULT_ANIMAL_SETTINGS, alertMode: 'sound', flashScreen: false, browserNotifications: true },
  });
  installCameraBrowser();
  Object.defineProperty(Notification, 'permission', { configurable: true, value: 'granted' });
});
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); jest.useRealTimers(); jest.restoreAllMocks(); });

async function watching() {
  render(<MonitorPage />);
  await act(async () => {});
  await startMonitoring();
}

/** Lets the page's check run once a second for `seconds` seconds. */
async function seconds(count: number) {
  for (let i = 0; i < count; i += 1) await act(async () => { jest.advanceTimersByTime(1_000); });
}

describe('one entry a visit', () => {
  it('keeps one entry and sounds once while the cat stays, and writes its last time every ten seconds', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(5);
    let history = useAnimalAlertStore.getState().detectionHistory;
    expect(history).toHaveLength(1);
    expect(notifications()).toHaveLength(1);
    expect(notifications()[0][1]?.body).toMatch(/^Cat at /);
    // A visit that goes on writes the stored list once its saved last time is ten seconds
    // behind, not at each check.
    expect(VISIT_SAVE_STEP_MS).toBe(10_000);
    expect(history[0].lastSeen).toBeUndefined();
    await seconds(8);
    history = useAnimalAlertStore.getState().detectionHistory;
    expect(history).toHaveLength(1);
    expect(history[0].lastSeen! - history[0].timestamp).toBeGreaterThanOrEqual(VISIT_SAVE_STEP_MS);
    expect(notifications()).toHaveLength(1);
  });

  it('saves a visit\'s latest time when the watch stops, between its ten-second writes', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(15);
    const [during] = useAnimalAlertStore.getState().detectionHistory;
    expect(during.lastSeen! - during.timestamp).toBeLessThan(14_000);
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
    await act(async () => {});
    const [visit] = useAnimalAlertStore.getState().detectionHistory;
    expect(visit.lastSeen! - visit.timestamp).toBe(14_000);
  });

  it('saves a visit\'s latest time once its kind has gone unnamed for a minute, while the watch goes on', async () => {
    let inView = true;
    check().mockImplementation(async () => (inView ? answer([cat()]) : null));
    await watching();
    await seconds(15);
    inView = false;
    await seconds(62);
    expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();
    const [visit] = useAnimalAlertStore.getState().detectionHistory;
    expect(visit.lastSeen! - visit.timestamp).toBe(14_000);
  });

  it('saves an ended visit\'s latest time when the kind comes back and starts a new visit', async () => {
    let inView = true;
    check().mockImplementation(async () => (inView ? answer([cat()]) : null));
    await watching();
    await seconds(15);
    inView = false;
    await seconds(62);
    inView = true;
    await seconds(1);
    const history = useAnimalAlertStore.getState().detectionHistory;
    expect(history).toHaveLength(2);
    const first = history[history.length - 1];
    expect(first.lastSeen! - first.timestamp).toBe(14_000);
    expect(notifications()).toHaveLength(2);
  });

  it('sounds one alert naming each kind whose visit starts in the same check, in the order the check found them', async () => {
    const dog = (): AnimalDetection => ({ ...cat(), id: `dog-${(seen += 1)}`, type: 'dog', displayName: 'Dog', sizeCategory: 'medium' });
    check().mockImplementation(async () => answer([cat(), dog()]));
    useAnimalAlertStore.setState((state) => ({ settings: { ...state.settings, alertMode: 'voice' } }));
    useSettingsStore.setState({ globalMute: false });
    await watching();
    await seconds(3);
    expect(useAnimalAlertStore.getState().detectionHistory.map((entry) => entry.displayName).sort()).toEqual(['Cat', 'Dog']);
    expect(notifications()).toHaveLength(1);
    expect(notifications()[0][1]?.body).toMatch(/^Cat and dog at /);
    const spoken = jest.mocked(getTTSManager().speak).mock.calls;
    expect(spoken).toHaveLength(1);
    expect(String(spoken[0][0])).toMatch(/^Cat and dog at /);
  });

  it('gives a visit whose entry was deleted while the cat stays a new entry, with no second alert', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(2);
    const [first] = useAnimalAlertStore.getState().detectionHistory;
    act(() => useAnimalAlertStore.getState().deleteDetection(first.id));
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(0);
    await seconds(2);
    const history = useAnimalAlertStore.getState().detectionHistory;
    expect(history.map((entry) => entry.displayName)).toEqual(['Cat']);
    expect(history[0].id).not.toBe(first.id);
    expect(notifications()).toHaveLength(1);
  });

  it('keeps a visit\'s later last time when storage refuses its write', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(1);
    const write = Object.getPrototypeOf(localStorage).setItem as Storage['setItem'];
    const refuse = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'safeos-animal-alerts') throw new DOMException('The device is out of room.', 'QuotaExceededError');
      write.call(localStorage, key, value);
    });
    await seconds(11);
    const [visit] = useAnimalAlertStore.getState().detectionHistory;
    const later = visit.lastSeen!;
    expect(later - visit.timestamp).toBeGreaterThanOrEqual(VISIT_SAVE_STEP_MS);
    refuse.mockRestore();
    // Marking it seen starts from the stored list, which holds the visit's earlier time.
    act(() => useAnimalAlertStore.getState().acknowledgeDetection(visit.id));
    const [after] = useAnimalAlertStore.getState().detectionHistory;
    expect(after.acknowledged).toBe(true);
    expect(after.lastSeen).toBe(later);
  });

  it('starts a new visit, saved and sounding, a minute after the check last named the kind', async () => {
    let inView = true;
    check().mockImplementation(async () => (inView ? answer([cat()]) : null));
    await watching();
    await seconds(2);
    inView = false;
    await seconds(61);
    inView = true;
    await seconds(1);
    expect(useAnimalAlertStore.getState().detectionHistory.map((entry) => entry.displayName)).toEqual(['Cat', 'Cat']);
    expect(notifications()).toHaveLength(2);
  });

  it('counts two cats in one check as one visit of a cat: it says cat, never which cat', async () => {
    check().mockImplementation(async () => answer([cat(), cat()]));
    await watching();
    await seconds(1);
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(1);
    expect(notifications()).toHaveLength(1);
  });

  it('starts new visits when the watch starts again', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(1);
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
    await act(async () => {});
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(1);
    // The stop ended the stand-in camera's tracks: the new watch opens a camera of its own, and
    // the browser still allows notifications.
    installCameraBrowser();
    Object.defineProperty(Notification, 'permission', { configurable: true, value: 'granted' });
    await startMonitoring();
    await seconds(3);
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(2);
    expect(notifications()).toHaveLength(2);
  });

  it('lists a visit with its kind, time and duration', async () => {
    check().mockImplementation(async () => answer([cat()]));
    await watching();
    await seconds(125);
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
    const visits = within(screen.getByRole('list', { name: 'Watch entries' }));
    expect(visits.getByText(/^Came into view at /)).toBeTruthy();
    expect(visits.getByText('About 2 minutes')).toBeTruthy();
    expect(visits.getByText('Cat').parentElement?.textContent ?? '').not.toMatch(barredWording);
  });
});

it('offers ten kinds with named switches and keeps visits for kinds that are silent', async () => {
  check().mockImplementation(async () => answer([cat()]));
  render(<MonitorPage />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  const kinds = within(screen.getByRole('group', { name: 'Kinds that sound an alert' }));
  for (const name of ['Dog', 'Cat', 'Bird', 'Horse', 'Sheep', 'Cow', 'Elephant', 'Bear', 'Zebra', 'Giraffe']) {
    const control = kinds.getByRole('switch', { name });
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control.tabIndex).toBe(0);
  }
  expect(kinds.getByRole('switch', { name: 'Say the kind aloud' }).getAttribute('aria-checked')).toBe('false');
  fireEvent.click(kinds.getByRole('button', { name: 'All off' }));
  expect(screen.getByText('No kind sounds an alert. Its visits are listed.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Change' }).getAttribute('aria-expanded')).toBe('false');
  await startMonitoring();
  await seconds(2);
  expect(screen.getByRole('article', { name: /^Cat,/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Mark all as seen' }));
  expect(screen.queryByRole('article', { name: /^Cat,/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Seen (1)' }));
  expect(screen.getByRole('article', { name: /^Cat,/ })).toBeTruthy();
  expect(notifications()).toHaveLength(0);
});

it('draws the kind alone on the plate and removes it when the watch stops', async () => {
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(640);
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360);
  jest.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
  jest.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(360);
  check().mockImplementation(async () => answer([cat()]));
  await watching();
  await seconds(2);
  expect(document.querySelector('.alert-live__plate')?.textContent).toBe('Cat');
  fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
  expect(document.querySelector('.alert-live__plate')).toBeNull();
});
