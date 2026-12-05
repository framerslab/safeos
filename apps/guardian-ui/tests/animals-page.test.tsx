/** @jest-environment jsdom */
/**
 * The Animals page, on its real components with the stand-in camera
 *
 * One entry a visit: a kind the check names again within a minute moves its
 * visit's last time on and sounds nothing; a minute after the check last named
 * it, the next sighting starts a new visit, which is saved and alerts. The
 * switches name only the kinds the model knows, by size. Every control is a
 * native control a keyboard reaches (the size switches as switches that say
 * whether they are on), each visit counts under its size, and the settings
 * sheet closes on Escape, on a press outside it and on its close key, giving
 * the focus back to Settings.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import WildlifePage from '@/app/wildlife/page';
import { showBrowserNotification } from '@/lib/browser-notification';
import { getAnimalDetector, type AnimalDetection } from '@/lib/animal-detection';
import { forgetVisit } from '@/lib/visit-store';
import { VISIT_SAVE_STEP_MS } from '@/lib/animal-visits';
import { getTTSManager } from '@/lib/tts-alerts';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';
import { useSettingsStore } from '@/stores/settings-store';
import { installCameraBrowser } from './helpers/camera-browser';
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
  forgetVisit();
  jest.clearAllMocks();
  check().mockReset().mockResolvedValue(null);
  useSettingsStore.setState({ globalMute: true });
  useOnboardingStore.setState({ selectedScenario: null, lostFoundChosen: false });
  useAnimalAlertStore.setState({
    isMonitoring: false,
    currentDetections: [],
    detectionHistory: [],
    settings: { ...DEFAULT_ANIMAL_SETTINGS, alertMode: 'silent', flashScreen: false, browserNotifications: true },
  });
  installCameraBrowser();
  Object.defineProperty(Notification, 'permission', { configurable: true, value: 'granted' });
});
afterEach(() => { cleanup(); jest.useRealTimers(); jest.restoreAllMocks(); });

async function watching() {
  render(<WildlifePage />);
  await act(async () => {});
  await act(async () => useAnimalAlertStore.getState().setMonitoring(true));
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
    expect(notifications()[0][1]?.body).toMatch(/^Cat in view at /);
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
    await act(async () => useAnimalAlertStore.getState().setMonitoring(false));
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
    expect(useAnimalAlertStore.getState().isMonitoring).toBe(true);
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
    await watching();
    await seconds(3);
    expect(useAnimalAlertStore.getState().detectionHistory.map((entry) => entry.displayName).sort()).toEqual(['Cat', 'Dog']);
    expect(notifications()).toHaveLength(1);
    expect(notifications()[0][1]?.body).toMatch(/^Cat and dog in view at /);
    const spoken = jest.mocked(getTTSManager().speak).mock.calls;
    expect(spoken).toHaveLength(1);
    expect(String(spoken[0][0])).toMatch(/^Cat and dog in view at /);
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
    await act(async () => useAnimalAlertStore.getState().setMonitoring(false));
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(1);
    // The stop ended the stand-in camera's tracks: the new watch opens a camera of its own, and
    // the browser still allows notifications.
    installCameraBrowser();
    Object.defineProperty(Notification, 'permission', { configurable: true, value: 'granted' });
    await act(async () => useAnimalAlertStore.getState().setMonitoring(true));
    await seconds(3);
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(2);
    expect(notifications()).toHaveLength(2);
  });

  it('lists each visit with the time it came into view and, past a minute, how long it stayed', async () => {
    const start = Date.now();
    useAnimalAlertStore.setState({
      detectionHistory: [{
        ...cat(), timestamp: start - 4 * 60_000, lastSeen: start, acknowledged: false, notes: '', exported: false,
      }],
    });
    render(<WildlifePage />);
    await act(async () => {});
    const visits = within(screen.getByRole('heading', { name: 'Recent visits' }).parentElement!);
    expect(visits.getByText(/^Came into view at /)).toBeTruthy();
    expect(visits.getByText('About 4 minutes')).toBeTruthy();
    expect(visits.getByText('Cat').parentElement?.textContent ?? '').not.toMatch(barredWording);
  });
});

describe('what the page names', () => {
  it('names only the kinds the model knows beside its switches, one switch a size', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    const switches = screen.getAllByRole('switch');
    expect(switches.map((one) => one.textContent)).toEqual([
      'Large animalsHorse, cow, elephant, bear, zebra and giraffe',
      'Medium animalsDog and sheep',
      'Small animalsCat and bird',
    ]);
    // Each says whether it is on, and a press turns it off and on again.
    expect(switches.map((one) => one.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true']);
    fireEvent.click(switches[0]);
    expect(switches[0].getAttribute('aria-checked')).toBe('false');
    expect(useAnimalAlertStore.getState().settings.largeAnimalAlertEnabled).toBe(false);
    fireEvent.click(switches[0]);
    expect(switches[0].getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).not.toMatch(/deer|coyote|wolves|rodent|rabbit|squirrel/i);
  });

  it('counts each visit under its size, a dog under Medium animals, with every count in the ink', async () => {
    check().mockImplementation(async () => answer([{ ...cat(), type: 'dog', displayName: 'Dog', sizeCategory: 'medium' }]));
    await watching();
    await seconds(2);
    const counts = Object.fromEntries(screen.getAllByRole('term').map((term) => [
      term.textContent?.trim(),
      term.nextElementSibling?.textContent,
    ]));
    expect(counts).toEqual({ 'Large animals': '0', 'Medium animals': '1', 'Small animals': '0', Visits: '1' });
    // The colour is the card's edge; the number is drawn in the ink, as every word is.
    for (const value of screen.getAllByRole('definition')) expect((value as HTMLElement).style.color).toBe('');
  });

  it('says the model\'s state in words, with no "AI:" badge', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    expect(screen.getByText('Model saved')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/AI:/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Animals');
  });

  it('switching medium animals off keeps a dog from being saved or sounding', async () => {
    check().mockImplementation(async () => answer([{ ...cat(), type: 'dog', displayName: 'Dog', sizeCategory: 'medium' }]));
    await watching();
    const medium = screen.getAllByRole('switch').find((one) => one.textContent?.startsWith('Medium animals'))!;
    fireEvent.click(medium);
    expect(medium.getAttribute('aria-checked')).toBe('false');
    expect(useAnimalAlertStore.getState().settings.mediumAnimalAlertEnabled).toBe(false);
    await seconds(2);
    expect(useAnimalAlertStore.getState().detectionHistory).toHaveLength(0);
    expect(notifications()).toHaveLength(0);
  });
});

describe('every control a keyboard reaches, and the settings sheet', () => {
  it('holds only native controls, none of them taken out of the tab order', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    const controls = Array.from(document.querySelectorAll<HTMLElement>('main button, main a[href], main input, main select, header button, header a[href]'))
      .filter((control) => !(control as HTMLButtonElement).disabled);
    expect(controls.length).toBeGreaterThan(3);
    // The switches, Settings and Start Monitoring among them.
    const names = controls.map((control) => control.textContent?.trim() ?? '');
    for (const name of ['Settings', 'Start Monitoring']) expect([name, names.includes(name)]).toEqual([name, true]);
    for (const name of ['Large animals', 'Medium animals', 'Small animals']) expect([name, names.some((one) => one.startsWith(name))]).toEqual([name, true]);
    for (const control of controls) {
      expect(control.getAttribute('tabindex')).not.toBe('-1');
      control.focus();
      expect(document.activeElement).toBe(control);
    }
    expect(document.querySelectorAll('main [onclick], main div[role="button"]')).toHaveLength(0);
  });

  const settingsKey = () => screen.getByRole('button', { name: 'Settings' });
  const sheet = () => screen.queryByRole('dialog', { name: 'Animals settings' });

  it('opens as a dialog named by its heading, with the focus on its close key and no danger setting', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    expect(settingsKey().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(settingsKey());
    expect(sheet()).not.toBeNull();
    expect(settingsKey().getAttribute('aria-expanded')).toBe('true');
    expect(sheet()?.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close settings' }));
    expect(sheet()?.textContent).not.toMatch(/Danger|Caution/);
  });

  it('keeps the focus inside the sheet: Tab from its last control goes to its close key, Shift+Tab from the close key to its last control', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    fireEvent.click(settingsKey());
    const controls = Array.from(sheet()!.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'))
      .filter((control) => !(control as HTMLButtonElement).disabled);
    const close = screen.getByRole('button', { name: 'Close settings' });
    expect(controls[0]).toBe(close);
    const last = controls[controls.length - 1];
    expect(last).not.toBe(close);
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    // From the page behind it, Tab comes back into the sheet.
    settingsKey().focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });

  it('closes on Escape and gives the focus back to Settings', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    fireEvent.click(settingsKey());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(settingsKey());
  });

  it('closes on a press that starts outside it, and stays open on a press that starts inside it', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    fireEvent.click(settingsKey());
    fireEvent.mouseDown(screen.getByRole('heading', { name: 'Animals settings' }));
    expect(sheet()).not.toBeNull();
    // A press that starts inside and ends over the backdrop (text being selected) fires its click
    // on the backdrop: the sheet stays open.
    fireEvent.click(screen.getByTestId('animals-settings-backdrop'));
    expect(sheet()).not.toBeNull();
    fireEvent.mouseDown(screen.getByTestId('animals-settings-backdrop'));
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(settingsKey());
  });

  it('closes on its close key, a 44 px button named "Close settings"', async () => {
    render(<WildlifePage />);
    await act(async () => {});
    fireEvent.click(settingsKey());
    const close = screen.getByRole('button', { name: 'Close settings' });
    expect(close.className).toMatch(/min-h-\[44px\]/);
    expect(close.className).toMatch(/min-w-\[44px\]/);
    fireEvent.click(close);
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(settingsKey());
  });
});

describe('the boxes on the live picture', () => {
  /** A dog beside the cat, as the detector returns it, in its 320 by 240 canvas. */
  const dog = (): AnimalDetection => ({
    id: `dog-${(seen += 1)}`, type: 'dog', displayName: 'Dog', sizeCategory: 'medium', dangerLevel: 'low',
    confidence: 0.9, bbox: [160, 120, 80, 60], timestamp: Date.now(),
  });
  const plates = () => Array.from(document.querySelectorAll('.alert-live__plate'), (plate) => plate.textContent);

  beforeEach(() => {
    // The live picture is 640 by 360 on screen, and so is the camera's frame.
    jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(640);
    jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360);
    jest.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    jest.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(360);
  });

  it('draws a box on each animal the check names, its plate the kind\'s name alone, where the model put it', async () => {
    check().mockImplementation(async () => answer([cat(), dog()]));
    await watching();
    await seconds(2);
    expect(plates().sort()).toEqual(['Cat', 'Dog']);
    const boxes = Array.from(document.querySelectorAll<HTMLElement>('.alert-live__box'));
    expect(boxes).toHaveLength(2);
    // The dog's box, carried from the model's 320 by 240 canvas into the 640 by 360 frame.
    expect(boxes.map(({ style }) => [style.left, style.top, style.width, style.height])).toContainEqual(['320px', '180px', '160px', '90px']);
    for (const plate of plates()) {
      expect(plate).not.toMatch(/\d|%/);
      expect(plate).not.toMatch(barredWording);
    }
    // The boxes are drawn, never read: the visit is read from the list.
    expect(document.querySelector('.alert-live')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('takes a box away two seconds after its kind was last named, and every box when the watch stops', async () => {
    let inView = true;
    check().mockImplementation(async () => (inView ? answer([cat()]) : null));
    await watching();
    await seconds(2);
    expect(plates()).toEqual(['Cat']);
    inView = false;
    await seconds(1);
    expect(plates()).toEqual(['Cat']);
    await seconds(3);
    expect(plates()).toEqual([]);
    inView = true;
    await seconds(2);
    expect(plates()).toEqual(['Cat']);
    await act(async () => useAnimalAlertStore.getState().setMonitoring(false));
    expect(document.querySelectorAll('.alert-live__box')).toHaveLength(0);
  });
});
