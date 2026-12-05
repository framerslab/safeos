/** @jest-environment jsdom */
/**
 * People's and Wildlife's kept pictures follow the keeper
 *
 * Delete pictures after deletes a People alert's picture and a Wildlife
 * sighting's picture once it is that old, Delete all pictures deletes every
 * one of them, and the count of kept pictures counts them. Each alert stays,
 * with its time and words.
 */
import './helpers/browser-data';
import { renderHook, waitFor } from '@testing-library/react';
import { getIntrusionFrame, saveAlertPicture, saveIntrusionFrame, type IntrusionFrameDB } from '@/lib/client-db';
import { deleteAllPictures, sweepPicturesByAge, useKeptCount } from '@/lib/alert-pictures/keeper';
import { pictureStampNow } from '@/lib/local-data-generation';
import { useAlertPicturesStore } from '@/stores/alert-pictures-store';
import { DEFAULT_ANIMAL_SETTINGS, useAnimalAlertStore } from '@/stores/animal-alert-store';

jest.mock('@/lib/tab-channel', () => ({
  ...jest.requireActual('@/lib/tab-channel'),
  tellTabs: jest.fn(),
}));

const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ';
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const OLD = now - 4 * DAY;
const NEW = now - 60 * 60 * 1000;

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
let ids: { peopleOld: string; peopleNew: string; wildOld: string; wildNew: string };

beforeEach(async () => {
  round += 1;
  ids = { peopleOld: `people-old-${round}`, peopleNew: `people-new-${round}`, wildOld: `fox-old-${round}`, wildNew: `fox-new-${round}` };
  useAlertPicturesStore.setState({ keep: true, noticeAnswered: true, deleteAfterDays: 3, chosenAt: now - 10 * DAY });
  await saveIntrusionFrame(peopleFrame(ids.peopleOld, OLD));
  await saveIntrusionFrame(peopleFrame(ids.peopleNew, NEW));
  useAnimalAlertStore.setState({
    settings: DEFAULT_ANIMAL_SETTINGS,
    detectionHistory: [sighting(ids.wildNew, NEW), sighting(ids.wildOld, OLD)],
  });
});

const sightingOf = (id: string) => useAnimalAlertStore.getState().detectionHistory.find((s) => s.id === id);

it('Delete pictures after deletes the People and Wildlife pictures past the chosen age, and the alerts stay', async () => {
  await sweepPicturesByAge(now, 3);

  expect(await getIntrusionFrame(ids.peopleOld)).toMatchObject({ timestamp: OLD, personCount: 2, frameData: '', thumbnailData: '' });
  expect(await getIntrusionFrame(ids.peopleNew)).toMatchObject({ frameData: PICTURE, thumbnailData: PICTURE });
  expect(sightingOf(ids.wildOld)).toMatchObject({ timestamp: OLD, type: 'fox' });
  expect(sightingOf(ids.wildOld)?.frameData).toBeUndefined();
  expect(sightingOf(ids.wildNew)?.frameData).toBe(PICTURE);
  // The browser's saved copy holds the newer sighting's picture alone.
  expect((localStorage.getItem('safeos-animal-alerts') ?? '').split('data:image').length - 1).toBe(1);
});

it('Delete all pictures deletes every People and Wildlife picture and counts them, and the alerts stay', async () => {
  const answer = await deleteAllPictures();

  expect(answer).toMatchObject({ result: 'deleted' });
  expect(answer.result === 'deleted' && answer.count).toBeGreaterThanOrEqual(4);
  for (const id of [ids.peopleOld, ids.peopleNew]) {
    expect(await getIntrusionFrame(id)).toMatchObject({ personCount: 2, frameData: '', thumbnailData: '' });
  }
  for (const id of [ids.wildOld, ids.wildNew]) {
    expect(sightingOf(id)).toMatchObject({ type: 'fox' });
    expect(sightingOf(id)?.frameData).toBeUndefined();
  }
  expect(localStorage.getItem('safeos-animal-alerts') ?? '').not.toContain('data:image');
});

it("the count of kept pictures counts People's and Wildlife's beside Motion's", async () => {
  // Every picture of the earlier cases is gone: this case's two People, two Wildlife and one Motion picture are kept.
  await deleteAllPictures();
  await saveIntrusionFrame(peopleFrame(`${ids.peopleOld}-again`, OLD));
  await saveIntrusionFrame(peopleFrame(`${ids.peopleNew}-again`, NEW));
  useAnimalAlertStore.setState({ detectionHistory: [sighting(ids.wildNew, NEW), sighting(ids.wildOld, OLD)] });
  const at = Date.now();
  expect(await saveAlertPicture({ id: `picture-${at}-count`, state: 'kept', kind: 'motion', takenAt: at }, pictureStampNow()))
    .toMatchObject({ result: 'saved' });

  const { result } = renderHook(() => useKeptCount());
  await waitFor(() => expect(result.current).toBe(5));
});
