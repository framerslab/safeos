/** @jest-environment jsdom */
/**
 * Whether a Lost and Found check raised the alert
 *
 * A check at or over the alert line raises a sighting: one alert in the
 * watch's list, of kind `sighting`, for the pet it was read for. A check
 * under the line keeps nothing, and no check saves a frame: the record keeps
 * what the person heard, and a threshold changed later changes nothing
 * already raised. A frame an earlier version saved keeps no `alerted` field.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MonitorPage from '@/app/monitor/page';
import { getAllMatchFrames, getMatchFrame, saveMatchFrame, saveSubjectProfile, type MatchFrameDB } from '@/lib/client-db';
import { kindOfAlert } from '@/lib/alert-pictures/rules';
import type { DetectedObject, FrameGuide } from '@/lib/lost-found-frame-guide';
import type { MatchResult } from '@/lib/subject-matcher';
import {
  calculateAverageColor,
  estimateSizeRatio,
  extractColorHistogram,
  extractDominantColors,
  extractEdgeSignature,
} from '@/lib/visual-fingerprint';
import { DEFAULT_SETTINGS, useLostFoundStore, type SubjectProfile } from '@/stores/lost-found-store';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useSettingsStore } from '@/stores/settings-store';
import { installCameraBrowser, startMonitoring } from './helpers/camera-browser';

require('fake-indexeddb/auto');
// The test browser has no structuredClone, which the database needs to keep a record.
Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) =>
  require('v8').deserialize(require('v8').serialize(value)),
});

jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
// The browser notifications the watch shows, read by the test.
const mockNotify = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/browser-notification', () => ({
  showBrowserNotification: (...args: unknown[]) => mockNotify(...args),
}));
const mockBackendConfig = { wsUrl: 'wss://monitor.example.test' };
jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({ config: mockBackendConfig }),
}));

let mockModelReady = false;
jest.mock('@/lib/detection-model', () => ({
  ...jest.requireActual('@/lib/detection-model'),
  useDetectionModelStatus: () => ({ status: mockModelReady ? 'ready' : 'idle', saved: mockModelReady }),
}));
const mockCatBox: DetectedObject = { class: 'cat', score: 0.9, bbox: [0, 0, 32, 32] };
const mockReadBoxes = jest.fn<Promise<DetectedObject[]>, []>();
jest.mock('@/lib/lost-found-photo', () => ({
  ...jest.requireActual('@/lib/lost-found-photo'),
  readBoxes: () => mockReadBoxes(),
}));

// The check's answers, one per check: a frame is recorded from 50 per cent and
// raises the alert from the threshold the page gives the matcher.
const mockResults: MatchResult[] = [];
const mockMatcher = {
  last: null as MatchResult | null,
  threshold: 100,
  setFingerprint() {},
  setActive() {},
  setSettings(settings: { minConfidenceForAlert?: number }) {
    if (settings.minConfidenceForAlert !== undefined) mockMatcher.threshold = settings.minConfidenceForAlert;
  },
  processFrame() {
    mockMatcher.last = mockResults.shift() ?? null;
    return mockMatcher.last;
  },
  captureFrame: () => ({ width: 64, height: 64 }),
  processCaptured(guide: FrameGuide | null) {
    mockMatcher.last = mockResults.shift() ?? null;
    if (mockMatcher.last && guide?.kind) mockMatcher.last.kind = guide.kind;
    return mockMatcher.last;
  },
  getState: () => ({ consecutiveMatches: mockMatcher.last ? 1 : 0 }),
  shouldRecord: () => (mockMatcher.last?.confidence ?? 0) >= 50,
  shouldAlert: () => (mockMatcher.last?.confidence ?? 0) >= mockMatcher.threshold,
  // No frame of the check to cut a picture from: the sighting keeps its words alone.
  frameCanvas: () => null,
};
jest.mock('@/lib/subject-matcher', () => ({
  ...jest.requireActual('@/lib/subject-matcher'),
  getSubjectMatcher: () => mockMatcher,
}));

// The thumbnail's picture loads as soon as it is given its source.
class LoadingImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_source: string) {
    this.onload?.();
  }
}

function pet(): SubjectProfile {
  const pixels = new ImageData(new Uint8ClampedArray(8 * 8 * 4).fill(200), 8, 8);
  const createdAt = new Date().toISOString();
  return {
    id: 'pet-1',
    name: 'Mittens',
    type: 'pet',
    petKind: 'cat',
    description: '',
    fingerprint: {
      id: 'pet-1',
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

function result(id: string, confidence: number): MatchResult {
  return {
    id,
    confidence,
    timestamp: Date.now(),
    details: { colorMatch: confidence, dominantMatch: confidence, edgeMatch: confidence, sizeMatch: confidence },
    frameData: 'data:image/jpeg;base64,x',
    processingTimeMs: 1,
  };
}

/** The sightings in the watch's alert list: their pet and whether they are marked as seen. */
function sightings() {
  return useMonitoringStore.getState().alerts
    .filter((alert) => kindOfAlert(alert) === 'sighting')
    .map((alert) => ({ subjectId: alert.subjectId, subjectName: alert.subjectName, acknowledged: alert.acknowledged }));
}

/** Lets the database's own tasks run, so a save the checks queued has landed before the store is read. */
async function settle() {
  for (let turn = 0; turn < 50; turn += 1) await getAllMatchFrames();
}

/** Watches for Mittens on Motion and sound's page while two checks run, at 75 and then 55 per cent. */
async function twoChecks(high: string, low: string) {
  // The watch compares while it runs with Lost and Found chosen on Watch for
  // and Mittens saved on this device.
  mockResults.push(result(high, 75), result(low, 55));
  await watchForPet();
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
}

async function watchForPet(subject = pet()) {
  await saveSubjectProfile({ ...subject, compareByKind: false });
  useOnboardingStore.setState({ lostFoundChosen: true });
  useLostFoundStore.setState({ chosenPetId: 'pet-1' });
  const view = render(<MonitorPage />);
  await act(async () => {});
  await startMonitoring();
  await waitFor(() => expect(useLostFoundStore.getState().isWatching).toBe(true));
  return view;
}

let originalImage: typeof window.Image;
beforeEach(() => {
  mockBackendConfig.wsUrl = 'wss://monitor.example.test';
  jest.useFakeTimers();
  localStorage.clear();
  useMonitoringStore.getState().reset();
  useSettingsStore.setState({ globalMute: true });
  useSettingsStore.getState().updateGlobalSettings({ processingMode: 'local', analysisInterval: 1 });
  useSettingsStore.setState({ scenarioOverrides: {} });
  useOnboardingStore.setState({ selectedScenario: null, lostFoundChosen: false });
  mockModelReady = false;
  mockReadBoxes.mockReset().mockResolvedValue([mockCatBox]);
  mockResults.length = 0;
  mockMatcher.last = null;
  useLostFoundStore.setState({
    isWatching: true,
    activeSubject: pet(),
    matchFrames: [],
    recentMatches: [],
    settings: {
      ...DEFAULT_SETTINGS,
      minConfidenceForAlert: 70,
      alertSound: false,
      alertNotification: false,
      customMediaEnabled: false,
    },
  });
  installCameraBrowser();
  originalImage = window.Image;
  Object.defineProperty(window, 'Image', { configurable: true, value: LoadingImage });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'Image', { configurable: true, value: originalImage });
  useLostFoundStore.setState({ isWatching: false, activeSubject: null });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('a check over the alert line raises one sighting for its pet, and neither check saves a frame', async () => {
  await twoChecks('frame-75', 'frame-55');
  await waitFor(() => expect(sightings()).toEqual([{ subjectId: 'pet-1', subjectName: 'Mittens', acknowledged: false }]));
  await settle();
  expect(await getAllMatchFrames()).toEqual([]);
  expect(useLostFoundStore.getState().matchFrames).toEqual([]);
});

it.each([2, 3])('keeps one sighting when only every %i crossings reach the alert line', async (every) => {
  await watchForPet();

  mockResults.push(result('first-crossing', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(sightings()).toHaveLength(1);

  for (let crossing = 1; crossing <= every * 2; crossing += 1) {
    await act(async () => { jest.advanceTimersByTime(11_500); });
    mockResults.push(result(`crossing-${crossing}`, crossing % every === 0 ? 75 : 55));
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(sightings()).toHaveLength(1);
  }

  const alert = useMonitoringStore.getState().alerts.find((entry) => kindOfAlert(entry) === 'sighting');
  expect(alert?.repeats).toBeGreaterThan(0);
});

it('starts a second sighting on the first check over the alert line after an absence', async () => {
  await watchForPet();

  mockResults.push(result('first-visit', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(sightings()).toHaveLength(1);

  await act(async () => { jest.advanceTimersByTime(61_000); });
  expect(sightings()).toHaveLength(1);

  mockResults.push(result('second-visit', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(sightings()).toHaveLength(2);
});

it('keeps one sighting when camera checks pause after a check below the alert line', async () => {
  await watchForPet();

  mockResults.push(result('before-pause', 75), result('below-line', 55));
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(sightings()).toHaveLength(1);

  // Move the clock while the watch receives no camera checks.
  jest.setSystemTime(Date.now() + 61_000);

  mockResults.push(result('after-pause', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(sightings()).toHaveLength(1);
});

it('a threshold changed later changes nothing already raised', async () => {
  await twoChecks('later-75', 'later-55');
  await waitFor(() => expect(sightings()).toHaveLength(1));
  act(() => useLostFoundStore.getState().updateSettings({ minConfidenceForAlert: 95 }));
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(sightings()).toEqual([{ subjectId: 'pet-1', subjectName: 'Mittens', acknowledged: false }]);
  await settle();
  expect(await getAllMatchFrames()).toEqual([]);
});

it('a check after another tab cleared all local data raises no sighting for the pet it cleared', async () => {
  await saveSubjectProfile(pet());
  useOnboardingStore.setState({ lostFoundChosen: true });
  useLostFoundStore.setState({ chosenPetId: 'pet-1' });
  mockResults.push(result('after-clear-75', 75), result('after-clear-80', 80));
  render(<MonitorPage />);
  await act(async () => {});
  await startMonitoring();
  await waitFor(() => expect(useLostFoundStore.getState().isWatching).toBe(true));
  // Another tab clears all local data: its marker is written, and this tab has not heard of it yet.
  localStorage.setItem('safeos_account_data_cleared', 'cleared-in-another-tab');
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  await settle();
  expect(sightings()).toEqual([]);
});

it('a frame saved before this change keeps no field', async () => {
  const frame: MatchFrameDB = {
    id: 'older-frame',
    subjectId: 'pet-1',
    frameData: 'data:image/jpeg;base64,x',
    thumbnailData: 'data:image/jpeg;base64,x',
    confidence: 80,
    timestamp: Date.now(),
    details: { colorMatch: 80, dominantMatch: 80, edgeMatch: 80, sizeMatch: 80 },
    region: null,
    acknowledged: false,
    notes: '',
    exported: false,
  };
  await saveMatchFrame(frame);
  const read = await getMatchFrame('older-frame');
  expect(read).not.toBeNull();
  expect(read?.alerted).toBeUndefined();
  expect(read).not.toHaveProperty('alerted');
});

it('shows no score panel while the watch compares with a saved pet', async () => {
  await twoChecks('panel-75', 'panel-55');
  // The comparison runs: the pet is saved and chosen, and the watch is on.
  expect(useLostFoundStore.getState().isWatching).toBe(true);
  expect(useLostFoundStore.getState().activeSubject?.id).toBe('pet-1');
  expect(screen.queryByText(/Confidence|consecutive match|Matching|View Match History/)).toBeNull();
});

it("a Lost and Found notification names the pet's colours, with no score and no match", async () => {
  useLostFoundStore.setState({ settings: { ...useLostFoundStore.getState().settings, alertNotification: true } });
  Object.defineProperty(global, 'Notification', { configurable: true, value: Object.assign(jest.fn(), {
    permission: 'granted', requestPermission: jest.fn().mockResolvedValue('granted'),
  }) });
  mockNotify.mockClear();
  await twoChecks('note-75', 'note-55');
  expect(mockNotify).toHaveBeenCalledWith(
    'Could this be Mittens?',
    expect.objectContaining({ body: expect.stringMatching(/^Colours and shape like Mittens.s photos, /) }),
    undefined,
  );
  for (const [title, options] of mockNotify.mock.calls as Array<[string, { body?: string } | undefined]>) {
    const words = `${title} ${options?.body ?? ''}`;
    if (words.includes('Mittens') || words.includes('Lost and Found')) {
      expect(words).not.toMatch(/detect|match|confidence|%/i);
    }
  }
});


it.each([false, true])('shows the watch words with the cat-only switch on = %s', async (enabled) => {
  mockModelReady = true;
  await watchForPet();
  const toggle = screen.getByRole('switch', { name: 'Compare only cats' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  toggle.focus();
  expect(document.activeElement).toBe(toggle);
  expect(toggle.tabIndex).toBe(0);
  expect(screen.getByText('Compares only what the model names a cat, and leaves out people and other animals.')).toBeTruthy();

  if (enabled) fireEvent.click(toggle);
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe(String(enabled)));
  expect(screen.getByText(/It can alert on an animal that looks alike/)).toBeTruthy();
  expect(Boolean(screen.queryByText(/A cat the model does not name, as in low light, brings no possible sighting\./))).toBe(enabled);

  mockResults.push(result('cat-in-view', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  const sighting = useMonitoringStore.getState().alerts.find((alert) => kindOfAlert(alert) === 'sighting');
  expect(sighting?.message).toBe(enabled
    ? 'A cat came into view. Could this be Mittens?'
    : 'Could this be Mittens?');
});


it.each(['leaving the watch', 'switching streams'])('discards an old model read after %s', async (change) => {
  let finishRead: (boxes: DetectedObject[]) => void = () => {};
  mockReadBoxes.mockImplementation(() => new Promise((resolve) => { finishRead = resolve; }));
  mockModelReady = true;
  const { unmount } = await watchForPet();
  const toggle = screen.getByRole('switch', { name: 'Compare only cats' });
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
  mockResults.push(result('old-camera-picture', 75));
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(mockReadBoxes).toHaveBeenCalled();

  if (change === 'leaving the watch') unmount();
  else act(() => useMonitoringStore.getState().setStreamId('next-camera-stream'));
  await act(async () => { finishRead([mockCatBox]); });

  expect(sightings()).toEqual([]);
});

it('returns keyboard focus to the switch after choosing a kind for an older pet', async () => {
  mockModelReady = true;
  await watchForPet({ ...pet(), petKind: undefined });
  fireEvent.click(screen.getByRole('switch', { name: 'Compare by animal kind' }));
  const cat = screen.getByRole('button', { name: 'Cat', exact: true });
  cat.focus();
  fireEvent.click(cat);
  const toggle = await screen.findByRole('switch', { name: 'Compare only cats' });
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(toggle);
});
