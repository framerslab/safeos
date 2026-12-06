/** @jest-environment jsdom */
/**
 * People and Wildlife follow Keep alert pictures
 *
 * With Keep alert pictures off, People's alert and Wildlife's sighting are
 * saved with their time and words and without a picture: no frame and no
 * thumbnail in the record, and none of the frame in the browser's storage.
 * With it on, the picture is saved with the alert, as before.
 */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import SecurityPage from '@/app/security/page';
import MonitorPage from '@/app/monitor/page';
import { saveIntrusionFrame } from '@/lib/client-db';
import { getPersonDetector } from '@/lib/person-detection';
import { getAnimalDetector, type AnimalDetection } from '@/lib/animal-detection';
import { forgetVisit } from '@/lib/visit-store';
import { WILDLIFE_INTERVAL_MS } from '@/lib/watch-numbers';
import { useAlertPicturesStore } from '@/stores/alert-pictures-store';
import { DEFAULT_SECURITY_SETTINGS, useSecurityStore } from '@/stores/security-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { installCameraBrowser, startMonitoring } from './helpers/camera-browser';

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
    updateConfig: jest.fn(),
    processFrame: jest.fn(async () => null),
    forceDetection: async () => null,
  };
  return { ...jest.requireActual('@/lib/person-detection'), getPersonDetector: () => detector };
});
jest.mock('@/lib/animal-detection', () => {
  const detector = {
    initialize: async () => {},
    dispose() {},
    updateConfig: jest.fn(),
    processFrame: jest.fn(async () => null),
    forceDetection: async () => null,
  };
  return { ...jest.requireActual('@/lib/animal-detection'), getAnimalDetector: () => detector };
});
// No database here: People's save is watched, and the picture store answers that it can be written.
jest.mock('@/lib/client-db', () => ({
  ...jest.requireActual('@/lib/client-db'),
  saveIntrusionFrame: jest.fn(async () => {}),
  probeAlertPictureStore: jest.fn(async () => 'usable'),
}));
jest.mock('@/lib/tts-alerts', () => {
  const manager = { initialize: async () => {}, setCustomMessages() {}, speak: jest.fn(), stop: jest.fn() };
  return {
    ...jest.requireActual('@/lib/tts-alerts'),
    getTTSManager: () => manager,
    startSecurityAlert: jest.fn(),
    stopSecurityAlert: jest.fn(),
  };
});

const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ';

/** Every value the browser's local storage holds, as one string. */
const storedWords = () => Object.keys(localStorage).map((key) => localStorage.getItem(key) ?? '').join('\n');

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  forgetVisit();
  jest.clearAllMocks();
  useMonitoringStore.getState().reset();
  useSecurityStore.getState().reset();
  useSecurityStore.setState({ intrusionFrames: [] });
  useAnimalAlertStore.setState({
    isMonitoring: false, currentDetections: [], detectionHistory: [], settings: DEFAULT_ANIMAL_SETTINGS,
  });
  installCameraBrowser();
});
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); jest.useRealTimers(); jest.restoreAllMocks(); });

function choose(keep: boolean) {
  useAlertPicturesStore.setState({ keep, noticeAnswered: true, deleteAfterDays: 3 });
}

/** People watches with one person allowed and the check sees two, with its frame. */
async function peopleAlert() {
  const at = new Date('2026-12-02T09:15:00Z').getTime();
  const settings = {
    ...DEFAULT_SECURITY_SETTINGS,
    allowedPersons: 1,
    alerts: { ...DEFAULT_SECURITY_SETTINGS.alerts, flashEnabled: false, sirenEnabled: false },
  };
  useSecurityStore.setState({ settings });
  jest.mocked(getPersonDetector().processFrame).mockReset().mockResolvedValueOnce({
    personCount: 2,
    detections: [
      { bbox: [0, 0, 40, 40], class: 'person', confidence: 0.82 },
      { bbox: [60, 0, 40, 40], class: 'person', confidence: 0.82 },
    ],
    processingTimeMs: 18,
    timestamp: at,
    motionTriggered: true,
    frameData: PICTURE,
  });
  render(<SecurityPage />);
  await act(async () => {});
  await act(async () => useSecurityStore.getState().setArmingState('armed'));
  await act(async () => { jest.advanceTimersByTime(settings.detectionInterval); });
  await act(async () => {});
  expect(useSecurityStore.getState().armingState).toBe('triggered');
  return at;
}

const fox = (): AnimalDetection => ({
  id: 'fox-1',
  type: 'cat',
  displayName: 'Cat',
  sizeCategory: 'medium',
  dangerLevel: 'low',
  confidence: 0.9,
  bbox: [0, 0, 40, 40],
  timestamp: new Date('2026-12-02T09:20:00Z').getTime(),
  frameData: PICTURE,
});

/** Wildlife watches and its check sees a fox, with its frame. */
async function wildlifeSighting() {
  const sighting = fox();
  jest.mocked(getAnimalDetector().processFrame).mockReset().mockResolvedValueOnce({
    animals: [sighting], largeAnimals: [], smallAnimals: [], dangerousAnimals: [], processingTimeMs: 12, frameData: PICTURE,
  });
  window.history.replaceState(null, '', '/monitor/?way=animals');
  render(<MonitorPage />);
  await act(async () => {});
  await startMonitoring();
  await act(async () => { jest.advanceTimersByTime(WILDLIFE_INTERVAL_MS); });
  await act(async () => {});
  return sighting;
}

describe('with Keep alert pictures off', () => {
  beforeEach(() => choose(false));

  it("People saves its alert with its time and count and without a picture", async () => {
    const at = await peopleAlert();
    expect(saveIntrusionFrame).toHaveBeenCalledTimes(1);
    expect(jest.mocked(saveIntrusionFrame).mock.calls[0][0]).toMatchObject({
      timestamp: at, personCount: 2, allowedCount: 1, frameData: '', thumbnailData: '',
    });
    expect(useSecurityStore.getState().intrusionFrames).toHaveLength(1);
    expect(useSecurityStore.getState().intrusionFrames[0]).toMatchObject({ timestamp: at, frameData: '', thumbnailData: '' });
    expect(storedWords()).not.toContain('data:image');
  });

  it('Wildlife saves its sighting with its time and animal and without a picture', async () => {
    const sighting = await wildlifeSighting();
    const history = useAnimalAlertStore.getState().detectionHistory;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: sighting.id, type: 'cat', timestamp: sighting.timestamp });
    expect(history[0].frameData).toBeUndefined();
    expect(storedWords()).not.toContain('data:image');
  });
});

describe('with Keep alert pictures on', () => {
  beforeEach(() => choose(true));

  it("People's alert is saved with its picture", async () => {
    await peopleAlert();
    expect(jest.mocked(saveIntrusionFrame).mock.calls[0][0]).toMatchObject({ frameData: PICTURE, thumbnailData: PICTURE });
    // The picture is kept in the browser's database alone, where the schedule and Delete all reach it.
    expect(localStorage.getItem('safeos-security') ?? '').not.toContain('data:image');
  });

  it("Wildlife's sighting is saved with its picture", async () => {
    await wildlifeSighting();
    expect(useAnimalAlertStore.getState().detectionHistory[0].frameData).toBe(PICTURE);
  });
});
