/** @jest-environment jsdom */
/**
 * People's and Wildlife's kept pictures at the edges
 *
 * A Wildlife picture whose delete the browser refuses to write is not counted
 * as deleted; a People count that cannot be read leaves the other pictures
 * counted; a longer age chosen while a sweep waits deletes nothing; a delete
 * outside History is counted again; a sighting another tab saved is deleted
 * and counted; and People pictures an earlier version kept in local storage
 * leave it when the store is read.
 */
import './helpers/browser-data';
import { renderHook, waitFor } from '@testing-library/react';
import {
  countIntrusionPictures, countKeptAlertPictures, deleteIntrusionFrame, dropIntrusionPictures, getIntrusionFrame, saveAlertPicture, saveIntrusionFrame,
  type IntrusionFrameDB,
} from '@/lib/client-db';
import { deleteAllPictures, useKeptCount } from '@/lib/alert-pictures/keeper';
import { pictureStampNow } from '@/lib/local-data-generation';
import { forgetStorageFull } from '@/lib/storage-full';
import { useAlertPicturesStore } from '@/stores/alert-pictures-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';
import { useSecurityStore } from '@/stores/security-store';

jest.mock('@/lib/client-db', () => ({
  ...jest.requireActual('@/lib/client-db'),
  countIntrusionPictures: jest.fn(),
  countKeptAlertPictures: jest.fn(),
}));
const realCount: typeof countIntrusionPictures = jest.requireActual('@/lib/client-db').countIntrusionPictures;
const realKeptCount: typeof countKeptAlertPictures = jest.requireActual('@/lib/client-db').countKeptAlertPictures;

const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ';
const DAY = 24 * 60 * 60 * 1000;
const WILDLIFE_KEY = 'safeos-animal-alerts';

const peopleFrame = (id: string, timestamp: number): IntrusionFrameDB => ({
  id, frameData: PICTURE, thumbnailData: PICTURE, timestamp, personCount: 2, allowedCount: 1,
  detections: [], acknowledged: false, notes: '', exported: false,
});

const sighting = (id: string, timestamp: number) => ({
  id, type: 'fox' as const, displayName: 'Fox', sizeCategory: 'medium' as const, dangerLevel: 'low' as const,
  confidence: 0.9, bbox: [0, 0, 40, 40] as [number, number, number, number], timestamp, frameData: PICTURE,
  acknowledged: false, notes: '', exported: false,
});

let round = 0;
beforeEach(async () => {
  round += 1;
  jest.mocked(countIntrusionPictures).mockImplementation(realCount);
  jest.mocked(countKeptAlertPictures).mockImplementation(realKeptCount);
  useAlertPicturesStore.setState({ keep: true, noticeAnswered: true, deleteAfterDays: 3, chosenAt: Date.now() - 10 * DAY });
  // Each case starts with no picture kept anywhere.
  useAnimalAlertStore.setState({ settings: DEFAULT_ANIMAL_SETTINGS, detectionHistory: [] });
  await deleteAllPictures();
  forgetStorageFull();
});
afterEach(() => jest.restoreAllMocks());

const sightingIn = (id: string) => useAnimalAlertStore.getState().detectionHistory.find((s) => s.id === id);

it('a Wildlife picture whose delete the browser refuses to write stays, and Delete all says it failed', async () => {
  const id = `fox-refused-${round}`;
  useAnimalAlertStore.setState({ detectionHistory: [sighting(id, Date.now())] });
  // The browser refuses the Wildlife list's next write, as a full device does.
  const write = localStorage.setItem.bind(localStorage);
  jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === WILDLIFE_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return write(key, value);
  });

  expect(await deleteAllPictures()).toEqual({ result: 'failed' });
  expect(sightingIn(id)?.frameData).toBe(PICTURE);
  expect(localStorage.getItem(WILDLIFE_KEY) ?? '').toContain('data:image');
});

it("a People count that cannot be read leaves the other pictures counted", async () => {
  const at = Date.now();
  useAnimalAlertStore.setState({ detectionHistory: [sighting(`fox-count-${round}`, at)] });
  expect(await saveAlertPicture({ id: `picture-${at}-count-${round}`, state: 'kept', kind: 'motion', takenAt: at }, pictureStampNow()))
    .toMatchObject({ result: 'saved' });
  jest.mocked(countIntrusionPictures).mockRejectedValue(new Error('read refused'));

  const { result } = renderHook(() => useKeptCount());
  await waitFor(() => expect(result.current).toBe(2));
});

it('a picture store that cannot be counted leaves the People and Wildlife pictures counted', async () => {
  const at = Date.now();
  useAnimalAlertStore.setState({ detectionHistory: [sighting(`fox-store-unread-${round}`, at)] });
  await saveIntrusionFrame(peopleFrame(`people-store-unread-${round}`, at));
  jest.mocked(countKeptAlertPictures).mockRejectedValue(new Error('read refused'));

  const { result } = renderHook(() => useKeptCount());
  await waitFor(() => expect(result.current).toBe(2));
});

it('a longer age chosen while the People sweep writes deletes no People picture', async () => {
  const id = `people-writing-${round}`;
  await saveIntrusionFrame(peopleFrame(id, Date.now() - 4 * DAY));
  // The age is still the one chosen when the old frames are read, and no longer once they are written.
  let asked = 0;
  expect(await dropIntrusionPictures(Date.now() - 3 * DAY, () => (asked += 1) === 1)).toEqual([]);
  expect(asked).toBeGreaterThan(1);
  expect(await getIntrusionFrame(id)).toMatchObject({ frameData: PICTURE, thumbnailData: PICTURE });
});

it('a longer age chosen while the People sweep waits deletes no People picture', async () => {
  const id = `people-waiting-${round}`;
  await saveIntrusionFrame(peopleFrame(id, Date.now() - 4 * DAY));

  expect(await dropIntrusionPictures(Date.now() - 3 * DAY, () => false)).toEqual([]);
  expect(await getIntrusionFrame(id)).toMatchObject({ frameData: PICTURE, thumbnailData: PICTURE });
});

it('a People picture deleted outside History leaves the count', async () => {
  const id = `people-gallery-${round}`;
  await saveIntrusionFrame(peopleFrame(id, Date.now()));
  const { result } = renderHook(() => useKeptCount());
  await waitFor(() => expect(result.current).toBe(1));

  expect(await deleteIntrusionFrame(id)).toBe('deleted');
  // The count is read again at most every two seconds.
  await waitFor(() => expect(result.current).toBe(0), { timeout: 5_000 });
}, 15_000);

it("a sighting another tab saved is deleted by Delete all and counted", async () => {
  const id = `fox-other-tab-${round}`;
  // Another tab saved the sighting: the browser holds it and this tab's copy does not.
  const stored = JSON.parse(localStorage.getItem(WILDLIFE_KEY) ?? '{"state":{},"version":0}');
  stored.state.detectionHistory = [sighting(id, Date.now())];
  localStorage.setItem(WILDLIFE_KEY, JSON.stringify(stored));
  expect(sightingIn(id)).toBeUndefined();

  const { result } = renderHook(() => useKeptCount());
  await waitFor(() => expect(result.current).toBe(1));

  expect(await deleteAllPictures()).toMatchObject({ result: 'deleted', count: 1 });
  expect(localStorage.getItem(WILDLIFE_KEY) ?? '').not.toContain('data:image');
});

it('People pictures an earlier version kept in local storage leave it when the store is read', async () => {
  localStorage.setItem('safeos-security', JSON.stringify({
    version: 0,
    state: { settings: { allowedPersons: 1 }, intrusionFrames: [{ ...peopleFrame(`people-legacy-${round}`, Date.now()) }] },
  }));

  await useSecurityStore.persist.rehydrate();

  const saved = localStorage.getItem('safeos-security') ?? '';
  expect(saved).toContain(`people-legacy-${round}`);
  expect(saved).not.toContain('data:image');
  expect(useSecurityStore.getState().settings.allowedPersons).toBe(1);
});
