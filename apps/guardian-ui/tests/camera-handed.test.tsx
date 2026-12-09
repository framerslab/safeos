/** @jest-environment jsdom */
/**
 * The camera opened elsewhere and taken by the way's page
 *
 * The dashboard's key opens the camera and holds it, with the watch it was
 * opened for, until the way's page takes it: the page starts that watch with
 * no second press and its feed uses the open camera with no second request
 * to the browser. A page opened any other way starts nothing, a camera no
 * page took is closed, and each way's own start key, and Resume nap, asks
 * first while another tab watches.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import MonitorPage from '@/app/monitor/page';
import LostFoundPage from '@/app/lost-found/page';
import SecurityPage from '@/app/security/page';
import { dropStart, holdStart } from '@/lib/camera-handoff';
import { cameraConstraints } from '@/lib/camera-constraints';
import { getSubjectProfile, saveSubjectProfile, type SubjectProfileDB } from '@/lib/client-db';
import { getPersonDetector } from '@/lib/person-detection';
import { getAnimalDetector } from '@/lib/animal-detection';
import { announceWatch, askOtherTabs, takeOverWatch, useOtherTabAnswer, useOtherTabWatch } from '@/lib/tab-channel';
import { readLastWay } from '@/lib/watch-session';
import {
  calculateAverageColor,
  estimateSizeRatio,
  extractColorHistogram,
  extractDominantColors,
  extractEdgeSignature,
} from '@/lib/visual-fingerprint';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { useLostFoundStore } from '@/stores/lost-found-store';
import { DEFAULT_SECURITY_SETTINGS, useSecurityStore } from '@/stores/security-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useCameraStore } from '@/stores/camera-store';
import { installCameraBrowser, startMonitoring } from './helpers/camera-browser';

require('fake-indexeddb/auto');
// The test browser has no structuredClone, which the database needs to keep a record.
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: mockPush, replace: () => {} }),
}));
const mockBackendConfig = { wsUrl: 'wss://monitor.example.test' };
jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({ config: mockBackendConfig }),
}));
const mockModel = { status: 'ready', setupComplete: true };
jest.mock('@/lib/detection-model', () => ({
  ...jest.requireActual('@/lib/detection-model'),
  useDetectionModel: () => mockModel,
}));
jest.mock('@/components/ModelDownloadProgress', () => ({ ModelDownloadProgress: () => null }));
jest.mock('@/lib/person-detection', () => {
  const detector = {
    initialize: async () => {},
    dispose() {},
    updateConfig() {},
    processFrame: jest.fn(),
    forceDetection: jest.fn(),
  };
  return { ...jest.requireActual('@/lib/person-detection'), getPersonDetector: () => detector };
});
jest.mock('@/lib/animal-detection', () => {
  const detector = {
    initialize: async () => {},
    dispose() {},
    updateConfig() {},
    processFrame: jest.fn(),
    forceDetection: jest.fn(),
  };
  return { ...jest.requireActual('@/lib/animal-detection'), getAnimalDetector: () => detector };
});
jest.mock('@/lib/tts-alerts', () => {
  const manager = { initialize: async () => {}, setCustomMessages() {}, speak: jest.fn(), stop: jest.fn() };
  return {
    ...jest.requireActual('@/lib/tts-alerts'),
    getTTSManager: () => manager,
    startSecurityAlert: jest.fn(),
    stopSecurityAlert: jest.fn(),
  };
});
jest.mock('@/lib/tab-channel', () => {
  const actual = jest.requireActual('@/lib/tab-channel');
  return {
    ...actual,
    askOtherTabs: jest.fn(),
    takeOverWatch: jest.fn(),
    // Kept as it is, so a test can call the stop another tab's takeover calls.
    announceWatch: jest.fn(actual.announceWatch),
    useOtherTabWatch: jest.fn(() => false),
    useOtherTabAnswer: jest.fn(() => false),
  };
});
// The pet's read, so a test can hold it while the page's keys are pressed.
jest.mock('@/lib/client-db', () => {
  const actual = jest.requireActual('@/lib/client-db');
  return { ...actual, getSubjectProfile: jest.fn(actual.getSubjectProfile) };
});
const readPet = jest.requireActual<typeof import('@/lib/client-db')>('@/lib/client-db').getSubjectProfile;

/** Holds the pet's read until `found` is called with what the read gives. */
function holdPetRead(): (found: SubjectProfileDB | null) => void {
  let found!: (value: SubjectProfileDB | null) => void;
  const read = new Promise<SubjectProfileDB | null>((resolve) => { found = resolve; });
  jest.mocked(getSubjectProfile).mockImplementation(() => read);
  return found;
}

const QUESTION = 'Watch here instead? The other tab stops.';
type Detector = { processFrame: jest.Mock; forceDetection: jest.Mock };

function pet(id: string): SubjectProfileDB {
  const pixels = new ImageData(new Uint8ClampedArray(8 * 8 * 4).fill(200), 8, 8);
  const createdAt = new Date().toISOString();
  return {
    id,
    name: 'Mittens',
    type: 'pet',
    description: '',
    fingerprint: {
      id,
      name: 'Mittens',
      colorHistogram: extractColorHistogram(pixels, 16),
      dominantColors: extractDominantColors(pixels, 3),
      averageColor: calculateAverageColor(pixels),
      colorVariance: 0,
      estimatedSizeRatio: estimateSizeRatio(pixels),
      edgeSignature: extractEdgeSignature(pixels, 4),
      referenceImages: [],
      createdAt,
    },
    referenceImages: [],
    createdAt,
    lastActiveAt: null,
    matchCount: 0,
  };
}

/** Lets the page's start, its database read and its feed run to the watch. */
async function watchRuns() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy());
}

let browser: ReturnType<typeof installCameraBrowser>;

beforeEach(() => {
  dropStart();
  jest.useFakeTimers();
  localStorage.clear();
  mockPush.mockReset();
  mockModel.status = 'ready';
  mockModel.setupComplete = true;
  mockBackendConfig.wsUrl = 'wss://monitor.example.test';
  for (const detector of [getPersonDetector() as unknown as Detector, getAnimalDetector() as unknown as Detector]) {
    detector.processFrame.mockReset().mockResolvedValue(null);
    detector.forceDetection.mockReset().mockResolvedValue(null);
  }
  jest.mocked(askOtherTabs).mockReset().mockResolvedValue({ watching: false });
  jest.mocked(takeOverWatch).mockReset().mockResolvedValue(true);
  jest.mocked(getSubjectProfile).mockReset().mockImplementation(readPet);
  useMonitoringStore.getState().reset();
  useSettingsStore.setState({ globalMute: true });
  useSettingsStore.getState().updateGlobalSettings({ processingMode: 'local', analysisInterval: 1 });
  useSettingsStore.setState({ scenarioOverrides: {} });
  // Setup turned the camera on.
  useOnboardingStore.setState({ selectedScenario: null, cameraPermissionGranted: true });
  jest.mocked(useOtherTabWatch).mockReset().mockReturnValue(false);
  jest.mocked(useOtherTabAnswer).mockReset().mockReturnValue(false);
  useSecurityStore.setState({
    armingState: 'disarmed',
    armingTimeRemaining: 0,
    currentPersonCount: 0,
    lastTriggerTime: null,
    intrusionFrames: [],
    settings: DEFAULT_SECURITY_SETTINGS,
  });
  useAnimalAlertStore.setState({
    isMonitoring: false,
    currentDetections: [],
    detectionHistory: [],
    settings: DEFAULT_ANIMAL_SETTINGS,
  });
  useLostFoundStore.setState({ isWatching: false, activeSubject: null });
  browser = installCameraBrowser();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  cleanup();
  useCameraStore.setState({ deviceId: '' });
  jest.useRealTimers();
  jest.restoreAllMocks();
  window.history.replaceState(null, '');
});

it("Motion and sound's page takes the open camera and starts with no press and no second request", async () => {
  holdStart({ way: 'monitor' }, browser.stream);
  render(<MonitorPage />);
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(useMonitoringStore.getState().isStreaming).toBe(true);
});

it('a Lost and Found start chooses the pet and runs its check', async () => {
  await saveSubjectProfile(pet('pet-1'));
  holdStart({ way: 'lost-found', pet: 'pet-1' }, browser.stream);
  render(<MonitorPage />);
  await watchRuns();
  expect(useLostFoundStore.getState().activeSubject?.id).toBe('pet-1');
  expect(useLostFoundStore.getState().isWatching).toBe(true);
  expect(readLastWay()).toEqual({ way: 'lost-found', pet: 'pet-1' });
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('a takeover while the page reads the pet starts no watch and asks the browser for no camera', async () => {
  await saveSubjectProfile(pet('pet-1'));
  const release = jest.fn();
  holdStart({ way: 'lost-found', pet: 'pet-1' }, browser.stream, release);
  render(<MonitorPage />);
  // Another tab takes over while the pet is read: the claim's stop drops the held start.
  dropStart();
  expect(release).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(200);
    });
  }
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(useMonitoringStore.getState().isStreaming).toBe(false);
  expect(useLostFoundStore.getState().isWatching).toBe(false);
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
});

it('a pet read that ends after Start watching, before the feed takes the open camera, runs one Lost and Found watch on that camera', async () => {
  await saveSubjectProfile(pet('pet-1'));
  const found = holdPetRead();
  holdStart({ way: 'lost-found', pet: 'pet-1' }, browser.stream);
  render(<MonitorPage />);
  await act(async () => {});

  // The press's start runs before the read ends, and the feed takes the camera after both.
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
    found(pet('pet-1'));
  });

  await watchRuns();
  expect(useLostFoundStore.getState().activeSubject?.id).toBe('pet-1');
  expect(useLostFoundStore.getState().isWatching).toBe(true);
  expect(useMonitoringStore.getState().isStreaming).toBe(true);
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('a pet read that ends after Start watching and Stop watching starts no watch again', async () => {
  await saveSubjectProfile(pet('pet-1'));
  const found = holdPetRead();
  holdStart({ way: 'lost-found', pet: 'pet-1' }, browser.stream);
  render(<MonitorPage />);
  await act(async () => {});

  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  await watchRuns();
  fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();

  await act(async () => { found(pet('pet-1')); });
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(200);
    });
  }
  expect(useMonitoringStore.getState().isStreaming).toBe(false);
  expect(useLostFoundStore.getState().isWatching).toBe(false);
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('a Lost and Found start whose pet is gone watches with Motion and sound', async () => {
  holdStart({ way: 'lost-found', pet: 'pet-gone' }, browser.stream);
  render(<MonitorPage />);
  await watchRuns();
  expect(useLostFoundStore.getState().isWatching).toBe(false);
  expect(useMonitoringStore.getState().isStreaming).toBe(true);
  expect(readLastWay()).toEqual({ way: 'monitor' });
});

it('a reload starts nothing', async () => {
  render(<MonitorPage />);
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('the feed asks the browser itself when nothing is held', async () => {
  render(<MonitorPage />);
  await act(async () => {});
  await startMonitoring();
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  expect(browser.getUserMedia).toHaveBeenCalledWith(cameraConstraints('', true));
});

it('a page left before its feed took the camera closes it', async () => {
  mockModel.status = 'loading';
  holdStart({ way: 'security' }, browser.stream);
  const view = render(<SecurityPage />);
  await act(async () => {});
  expect(browser.video.stop).not.toHaveBeenCalled();
  view.unmount();
  expect(browser.video.stop).toHaveBeenCalled();
});

it('People starts its wait from a start and its feed takes the held camera as the wait starts', async () => {
  holdStart({ way: 'security' }, browser.stream);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('arming');
  await act(async () => {});
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  // People's feed listens to nothing: the camera's sound track is closed and dropped.
  expect(browser.audio.stop).toHaveBeenCalledTimes(1);
  expect(browser.stream.getAudioTracks()).toEqual([]);
});

it('Wildlife starts from a start with the held camera', async () => {
  holdStart({ way: 'wildlife' }, browser.stream);
  window.history.replaceState(null, '', '/monitor/?way=animals');
  render(<MonitorPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useAnimalAlertStore.getState().isMonitoring).toBe(true);
  expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('People stopped during its wait keeps its live picture on the held camera, and leaving the page closes it', async () => {
  holdStart({ way: 'security' }, browser.stream);
  const view = render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('arming');
  act(() => useSecurityStore.getState().disarm());
  await act(async () => {});
  expect(browser.video.stop).not.toHaveBeenCalled();
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  view.unmount();
  expect(browser.video.stop).toHaveBeenCalled();
});

it('People opened with a start while its model is not downloaded shows the held camera and starts nothing', async () => {
  mockModel.status = 'idle';
  holdStart({ way: 'security' }, browser.stream);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(screen.getByText('The person model must download before watching can start.')).toBeTruthy();
});

it('People opened after setup shows its live picture before the watch starts', async () => {
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
});

it('People after a setup that went on without the camera asks for no camera until its start key is pressed', async () => {
  useOnboardingStore.setState({ cameraPermissionGranted: false });
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(screen.queryByText('LIVE')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('arming');
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
});

it('People asks for no camera for its live picture while another tab watches', async () => {
  jest.mocked(useOtherTabWatch).mockReturnValue(true);
  jest.mocked(useOtherTabAnswer).mockReturnValue(true);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(screen.queryByText('LIVE')).toBeNull();
});

it('People asks for no camera for its live picture before the other tabs have answered', async () => {
  jest.mocked(useOtherTabAnswer).mockReturnValue(null);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(screen.queryByText('LIVE')).toBeNull();
});

it('People keeps its live picture at Stop when the camera was allowed during the watch', async () => {
  useOnboardingStore.setState({ cameraPermissionGranted: false });
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  await act(async () => {});
  await act(async () => {});
  expect(screen.getByText('LIVE')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^Starting in/ }));
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(browser.video.stop).not.toHaveBeenCalled();
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
});

it('People before setup is done closes the camera the dashboard held for it', async () => {
  mockModel.setupComplete = false;
  mockModel.status = 'idle';
  const release = jest.fn();
  holdStart({ way: 'security' }, browser.stream, release);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(release).toHaveBeenCalledTimes(1);
  expect(browser.video.stop).toHaveBeenCalled();
  expect(screen.queryByText('LIVE')).toBeNull();
});

it("People whose running watch another tab took over closes its camera and keeps it closed", async () => {
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(screen.getByText('LIVE')).toBeTruthy();
  act(() => useSecurityStore.getState().arm());
  await act(async () => {});
  const calls = jest.mocked(announceWatch).mock.calls;
  const stop = calls[calls.length - 1][1];
  // The stop another tab's takeover calls.
  act(() => stop());
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(browser.video.stop).toHaveBeenCalled();
  expect(screen.queryByText('LIVE')).toBeNull();
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
});

it('People whose model cannot load lets go of the start the dashboard claimed and keeps the held camera for its live picture', async () => {
  mockModel.status = 'error';
  const release = jest.fn();
  holdStart({ way: 'security' }, browser.stream, release);
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(release).toHaveBeenCalledTimes(1);
  expect(browser.video.stop).not.toHaveBeenCalled();
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

describe("People's live picture before the watch", () => {
  beforeEach(() => {
    jest.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    (getPersonDetector() as unknown as Detector).forceDetection.mockResolvedValue({
      personCount: 2,
      detections: [
        { bbox: [10, 20, 60, 120], confidence: 0.9, class: 'person' },
        { bbox: [180, 20, 60, 120], confidence: 0.9, class: 'person' },
      ],
      processingTimeMs: 1,
      timestamp: Date.now(),
      motionTriggered: false,
    });
  });

  it('checks the picture without keeping a frame', async () => {
    render(<SecurityPage />);
    await act(async () => {});
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1_000); });
    const detector = getPersonDetector() as unknown as Detector;
    expect(detector.forceDetection).toHaveBeenCalled();
    for (const call of detector.forceDetection.mock.calls) expect(call[1]).toEqual({ keepFrame: false });
  });

  it('shows no people in view once the camera pauses', async () => {
    render(<SecurityPage />);
    await act(async () => {});
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1_000); });
    await act(async () => {});
    expect(useSecurityStore.getState().currentPersonCount).toBe(2);
    act(() => browser.video.mute());
    await act(async () => {});
    expect(useSecurityStore.getState().currentPersonCount).toBe(0);
  });

  it('counts nothing from a check that lands after the camera paused', async () => {
    const detector = getPersonDetector() as unknown as Detector;
    let land: (value: unknown) => void = () => {};
    detector.forceDetection.mockImplementationOnce(() => new Promise((resolve) => { land = resolve; }));
    render(<SecurityPage />);
    await act(async () => {});
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1_000); });
    expect(detector.forceDetection).toHaveBeenCalledTimes(1);
    act(() => browser.video.mute());
    await act(async () => {});
    await act(async () => {
      land({
        personCount: 2,
        detections: [{ bbox: [10, 20, 60, 120], confidence: 0.9, class: 'person' }],
        processingTimeMs: 1,
        timestamp: Date.now(),
        motionTriggered: false,
      });
    });
    await act(async () => {});
    expect(useSecurityStore.getState().currentPersonCount).toBe(0);
  });

  it('counts nothing from a check that lands after the camera paused and came back', async () => {
    const detector = getPersonDetector() as unknown as Detector;
    let land: (value: unknown) => void = () => {};
    detector.forceDetection.mockImplementationOnce(() => new Promise((resolve) => { land = resolve; }));
    render(<SecurityPage />);
    await act(async () => {});
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1_000); });
    expect(detector.forceDetection).toHaveBeenCalledTimes(1);
    act(() => browser.video.mute());
    await act(async () => {});
    act(() => browser.video.unmute());
    await act(async () => {});
    await act(async () => {
      land({
        personCount: 2,
        detections: [{ bbox: [10, 20, 60, 120], confidence: 0.9, class: 'person' }],
        processingTimeMs: 1,
        timestamp: Date.now(),
        motionTriggered: false,
      });
    });
    await act(async () => {});
    expect(useSecurityStore.getState().currentPersonCount).toBe(0);
  });
});

it("each way's own start key asks first while another tab watches", async () => {
  jest.mocked(askOtherTabs).mockResolvedValue({ watching: true, way: 'monitor' });
  // The watch page's second key keeps the other tab; the other ways' keep Cancel.
  // People's live picture is on before its key is pressed: the key asks for no further camera.
  const asks = async (key: HTMLElement, keep = 'Cancel') => {
    const asked = browser.getUserMedia.mock.calls.length;
    fireEvent.click(key);
    await act(async () => {});
    const dialog = screen.getByRole('dialog', { name: QUESTION });
    expect(browser.getUserMedia).toHaveBeenCalledTimes(asked);
    const keys = within(dialog).getAllByRole('button').map((button) => button.textContent);
    expect(keys).toEqual(['Watch here', keep]);
    expect(document.activeElement?.textContent).toBe(keep);
    fireEvent.click(within(dialog).getByRole('button', { name: keep }));
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
  };

  render(<MonitorPage />);
  await act(async () => {});
  await asks(screen.getByRole('button', { name: 'Start watching' }), 'Keep the other tab');
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
  expect(document.activeElement?.textContent).toBe('Start watching');
  expect(useMonitoringStore.getState().isStreaming).toBe(false);
  cleanup();

  useLostFoundStore.setState({ activeSubject: pet('pet-1'), isWatching: false });
  render(<LostFoundPage />);
  await asks(await screen.findByRole('button', { name: 'Start Monitoring' }));
  expect(useLostFoundStore.getState().isWatching).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
  cleanup();

  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});
  await asks(screen.getByRole('button', { name: 'Start watching' }));
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  cleanup();

  window.history.replaceState(null, '', '/monitor/?way=animals');
  render(<MonitorPage />);
  await act(async () => {});
  await act(async () => {});
  await asks(screen.getByRole('button', { name: 'Start watching' }), 'Keep the other tab');
  expect(useAnimalAlertStore.getState().isMonitoring).toBe(false);
});

it('Resume nap asks first while another tab watches, and starts once that tab has stopped', async () => {
  jest.mocked(askOtherTabs).mockResolvedValue({ watching: true, way: 'monitor' });
  // A nap kept in this history entry: the page was reloaded during it.
  window.history.replaceState({ safeosNap: { startedAt: Date.now(), minutes: 30 } }, '');
  render(<MonitorPage />);
  await act(async () => {});

  fireEvent.click(screen.getByRole('button', { name: 'Resume nap' }));
  await act(async () => {});
  const asked = screen.getByRole('dialog', { name: QUESTION });
  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Stop watching' })).toBeNull();

  fireEvent.click(within(asked).getByRole('button', { name: 'Watch here' }));
  await act(async () => {});
  expect(takeOverWatch).toHaveBeenCalledTimes(1);
  await watchRuns();
});

/** An answer from the other tabs that comes when the test gives it. */
function heldAnswer() {
  let give!: (answer: { watching: boolean; way?: 'monitor' }) => void;
  jest.mocked(askOtherTabs).mockReturnValueOnce(new Promise((resolve) => { give = resolve; }));
  return (answer: { watching: boolean; way?: 'monitor' } = { watching: false }) => act(async () => { give(answer); });
}

it('a Lost and Found start whose pet was changed while the other tabs answered starts nothing', async () => {
  const answer = heldAnswer();
  useLostFoundStore.setState({ activeSubject: pet('pet-1'), isWatching: false });
  render(<LostFoundPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Monitoring' }));
  act(() => useLostFoundStore.setState({ activeSubject: { ...pet('pet-2'), name: 'Rex' } }));

  await answer();

  expect(useLostFoundStore.getState().isWatching).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
});

it('a Lost and Found start goes on when the same pet is still chosen', async () => {
  const answer = heldAnswer();
  useLostFoundStore.setState({ activeSubject: pet('pet-1'), isWatching: false });
  render(<LostFoundPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Monitoring' }));

  await answer();

  expect(useLostFoundStore.getState().isWatching).toBe(true);
  // The address names the way and the pet, so a reload opens the same watch.
  expect(mockPush).toHaveBeenCalledWith('/monitor/?way=lost-found&pet=pet-1');
});

it('End nap pressed while Resume nap waits for the other tabs starts no camera', async () => {
  const answer = heldAnswer();
  window.history.replaceState({ safeosNap: { startedAt: Date.now(), minutes: 30 } }, '');
  render(<MonitorPage />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Resume nap' }));
  fireEvent.click(screen.getByRole('button', { name: 'End nap' }));

  await answer();
  await act(async () => {});

  expect(browser.getUserMedia).not.toHaveBeenCalled();
  expect(useMonitoringStore.getState().isStreaming).toBe(false);
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
});

it('a takeover while People waits for its model arms nothing when the model is ready', async () => {
  mockModel.status = 'loading';
  holdStart({ way: 'security' }, browser.stream);
  const view = render(<SecurityPage />);
  await act(async () => {});
  // Another tab takes over: the claim's stop drops the held start.
  dropStart();

  mockModel.status = 'ready';
  view.rerender(<SecurityPage />);
  await act(async () => {});
  await act(async () => {});

  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});

it('the Animals watch keeps the camera open when its check cannot start', async () => {
  const detector = getAnimalDetector() as unknown as { initialize: () => Promise<void> };
  const working = detector.initialize;
  detector.initialize = () => Promise.reject(new Error('No graphics backend'));
  try {
    const release = jest.fn();
    holdStart({ way: 'wildlife' }, browser.stream, release);
    window.history.replaceState(null, '', '/monitor/?way=animals');
    render(<MonitorPage />);
    await act(async () => {});
    await act(async () => {});

    expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();
    expect(browser.video.stop).not.toHaveBeenCalled();
    expect(screen.getByText(/Animals could not start its check/)).toBeTruthy();
  } finally {
    detector.initialize = working;
  }
});

it('Wildlife ends its watch when the camera is lost, and its start key starts it again', async () => {
  holdStart({ way: 'wildlife' }, browser.stream);
  window.history.replaceState(null, '', '/monitor/?way=animals');
  render(<MonitorPage />);
  await act(async () => {});
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();

  act(() => browser.video.end());
  await act(async () => {});

  expect(useAnimalAlertStore.getState().isMonitoring).toBe(false);
  expect(screen.queryByText('Monitoring Active')).toBeNull();
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
});

it('a held camera that is not the camera now chosen is closed, and the chosen one is asked for', async () => {
  Object.assign(browser.video, { getSettings: () => ({ deviceId: 'built-in' }) });
  useCameraStore.setState({ deviceId: 'usb' });
  holdStart({ way: 'monitor' }, browser.stream);
  render(<MonitorPage />);
  await act(async () => {});
  await act(async () => {});

  expect(browser.video.stop).toHaveBeenCalled();
  expect(browser.getUserMedia).toHaveBeenCalledWith(cameraConstraints('usb', true));
});

it('a held camera that is the camera chosen is used with no second request', async () => {
  Object.assign(browser.video, { getSettings: () => ({ deviceId: 'usb' }) });
  useCameraStore.setState({ deviceId: 'usb' });
  holdStart({ way: 'monitor' }, browser.stream);
  render(<MonitorPage />);
  await act(async () => {});

  expect(screen.getByRole('button', { name: 'Stop watching' })).toBeTruthy();
  expect(browser.getUserMedia).not.toHaveBeenCalled();
});
