/**
 * What each delete in History takes, and what it keeps
 *
 * Clear history's four scopes count the entries kept on this device at the
 * press: older than a day or a week by their time (an entry with no time
 * counts as older), everything, or the rows the list shows. A delete sends
 * the watch's alerts and the frames to the client store in one call and the
 * sightings to the Wildlife store, and answers which went.
 */

const mockDeleteSaved = jest.fn();
const mockDeleteDetections = jest.fn();
const mockForgetDeletedPictures = jest.fn(async (_ids: string[]) => undefined);

jest.mock('@/stores/monitoring-store', () => ({
  useMonitoringStore: { getState: () => ({ deleteSaved: mockDeleteSaved }) },
}));
jest.mock('@/stores/animal-alert-store', () => ({
  useAnimalAlertStore: { getState: () => ({ deleteDetections: mockDeleteDetections }) },
}));
jest.mock('@/lib/alert-pictures/keeper', () => ({
  forgetDeletedPictures: (ids: string[]) => mockForgetDeletedPictures(ids),
  recountPictures: async () => {},
}));

import {
  allChoice, bySource, dayChoice, deleteAlertsKey, deleteEntries, deleteSelectedQuestion, deletedAlerts, entriesFor,
  listChoice, olderThan, someRefused, weekChoice, type HistoryEntryRef,
} from '@/lib/history-delete';

const NOW = Date.UTC(2026, 10, 28, 12);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const entries: HistoryEntryRef[] = [
  { source: 'alert', id: 'motion-now', timestamp: NOW - HOUR },
  { source: 'alert', id: 'sound-2-days', timestamp: NOW - 2 * DAY },
  { source: 'lost_found', id: 'frame-8-days', timestamp: NOW - 8 * DAY },
  { source: 'intrusion', id: 'people-3-hours', timestamp: NOW - 3 * HOUR },
  { source: 'wildlife', id: 'deer-10-days', timestamp: NOW - 10 * DAY },
  { source: 'alert', id: 'no-time', timestamp: Number.NEGATIVE_INFINITY },
];
const ids = (list: HistoryEntryRef[]) => list.map((entry) => entry.id);

beforeEach(() => {
  mockDeleteSaved.mockReset();
  mockDeleteDetections.mockReset();
  mockForgetDeletedPictures.mockClear();
});

it('takes the entries older than a day or a week by their time, and counts an entry with no time as older', () => {
  expect(ids(olderThan(entries, 1, NOW))).toEqual(['sound-2-days', 'frame-8-days', 'deer-10-days', 'no-time']);
  expect(ids(olderThan(entries, 7, NOW))).toEqual(['frame-8-days', 'deer-10-days', 'no-time']);
  // One second short of a day is not older than a day.
  expect(olderThan([{ source: 'alert', id: 'edge', timestamp: NOW - DAY + 1000 }], 1, NOW)).toEqual([]);
});

it('takes everything kept for Everything, and only the rows shown for the list, whatever is kept beyond them', () => {
  const listed = entries.slice(0, 2);
  expect(ids(entriesFor('all', entries, listed, NOW))).toEqual(ids(entries));
  expect(ids(entriesFor('list', entries, listed, NOW))).toEqual(['motion-now', 'sound-2-days']);
  expect(ids(entriesFor('week', entries, listed, NOW))).toEqual(['frame-8-days', 'deer-10-days', 'no-time']);
});

it('sorts the entries by the store each is kept in', () => {
  expect(bySource(entries)).toEqual({
    alertIds: ['motion-now', 'sound-2-days', 'no-time'],
    matchFrameIds: ['frame-8-days'],
    intrusionFrameIds: ['people-3-hours'],
    sightingIds: ['deer-10-days'],
  });
});

it('deletes the alerts and frames in one call, then the sightings, and drops the deleted pictures from every tab', async () => {
  mockDeleteSaved.mockResolvedValue({ result: 'deleted', pictureIds: ['picture-1'] });
  const answer = await deleteEntries(entries);
  expect(mockDeleteSaved).toHaveBeenCalledTimes(1);
  expect(mockDeleteSaved).toHaveBeenCalledWith({
    alertIds: ['motion-now', 'sound-2-days', 'no-time'], matchFrameIds: ['frame-8-days'], intrusionFrameIds: ['people-3-hours'],
  });
  expect(mockDeleteDetections).toHaveBeenCalledWith(['deer-10-days']);
  expect(mockForgetDeletedPictures).toHaveBeenCalledWith(['picture-1']);
  expect(answer.failed).toEqual([]);
  expect(answer.deleted).toHaveLength(entries.length);
});

it('keeps every stored entry when the client store refuses, and answers them as not deleted', async () => {
  mockDeleteSaved.mockResolvedValue({ result: 'failed' });
  const answer = await deleteEntries(entries.slice(0, 4));
  expect(ids(answer.failed)).toEqual(['motion-now', 'sound-2-days', 'frame-8-days', 'people-3-hours']);
  expect(answer.deleted).toEqual([]);
  expect(mockForgetDeletedPictures).not.toHaveBeenCalled();
  expect(mockDeleteDetections).not.toHaveBeenCalled();
});

it('says what goes and how many, in the singular for one', () => {
  expect(deleteAlertsKey(1)).toBe('Delete 1 alert');
  expect(deleteAlertsKey(6)).toBe('Delete 6 alerts');
  expect(deleteAlertsKey(152, true)).toBe('Delete all 152 alerts');
  expect(deletedAlerts(1)).toBe('Deleted 1 alert.');
  expect(deleteSelectedQuestion(3)).toBe('Delete 3 alerts and their pictures? This cannot be undone.');
  expect(deleteSelectedQuestion(1)).toBe('Delete 1 alert and its picture? This cannot be undone.');
  expect([listChoice(1), listChoice(9), dayChoice(18), weekChoice(0), allChoice(152)]).toEqual([
    'The alert this list shows', 'The 9 alerts this list shows', 'Older than a day (18)', 'Older than a week (none)', 'Everything in History (152)',
  ]);
  expect(someRefused(150, 2)).toBe('Deleted 150 alerts. 2 could not be deleted on this device. They stay ticked. Press Delete 2 alerts to try again.');
});
