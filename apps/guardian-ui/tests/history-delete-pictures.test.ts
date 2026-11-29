/** @jest-environment jsdom */
/**
 * History's delete takes each alert's picture, kept or on its way
 *
 * Deleting an alert in History leaves, in the same transaction, the row that
 * says its picture was deleted, so a save of that picture that waits (for
 * room, or behind another write) writes nothing afterwards. An alert whose
 * own save failed is listed from memory with its picture: deleting it takes
 * that picture too.
 */
import './helpers/browser-data';
import { cacheAlert, deleteHistoryRecords, getAlertPicture, saveAlertPicture } from '@/lib/client-db';
import { pictureStampNow } from '@/lib/local-data-generation';
import { useMonitoringStore } from '@/stores/monitoring-store';

// Nothing here is heard by other tabs.
jest.mock('@/lib/tab-channel', () => ({
  ...jest.requireActual('@/lib/tab-channel'),
  tellTabs: jest.fn(),
}));

const alertWith = (id: string, pictureId: string, at: number) => ({
  id, monitoring: true, kind: 'motion', pictureId, streamId: 'local', severity: 'low',
  message: 'Motion detected: 60% (threshold: 40%)', acknowledged: false, createdAt: new Date(at).toISOString(),
});

it('a picture whose save waits when History deletes its alert is not written after', async () => {
  const at = Date.now();
  const id = `motion-${at}-waiting`;
  const pictureId = `picture-${at}-waiting`;
  // The picture's save is stamped at the alert, and waits.
  const stamp = pictureStampNow();
  expect(await cacheAlert(alertWith(id, pictureId, at))).toBe(true);

  expect(await deleteHistoryRecords({ alertIds: [id] })).toEqual([pictureId]);
  expect(await saveAlertPicture({ id: pictureId, state: 'kept', kind: 'motion', takenAt: at }, stamp)).toEqual({ result: 'dropped' });
  expect(await getAlertPicture(pictureId)).toMatchObject({ id: pictureId, state: 'gone', gone: 'person' });
});

it('a kept picture History deletes leaves the row that says so, and a later save of it writes nothing', async () => {
  const at = Date.now() + 1;
  const id = `motion-${at}-kept`;
  const pictureId = `picture-${at}-kept`;
  const stamp = pictureStampNow();
  expect(await cacheAlert(alertWith(id, pictureId, at))).toBe(true);
  expect(await saveAlertPicture({ id: pictureId, state: 'kept', kind: 'motion', takenAt: at }, stamp)).toEqual({ result: 'saved', deleted: [] });

  expect(await deleteHistoryRecords({ alertIds: [id] })).toEqual([pictureId]);
  expect(await getAlertPicture(pictureId)).toEqual({ id: pictureId, state: 'gone', kind: 'motion', takenAt: at, gone: 'person' });
  expect(await saveAlertPicture({ id: pictureId, state: 'kept', kind: 'motion', takenAt: at }, stamp)).toEqual({ result: 'dropped' });
});

it('an alert whose own save failed goes with the picture it shows', async () => {
  const at = Date.now() + 2;
  const id = `motion-${at}-unsaved`;
  const pictureId = `picture-${at}-unsaved`;
  // The picture was kept; the alert's save failed, so the list holds it from memory only.
  expect(await saveAlertPicture({ id: pictureId, state: 'kept', kind: 'motion', takenAt: at }, pictureStampNow())).toEqual({ result: 'saved', deleted: [] });
  useMonitoringStore.setState({ alerts: [alertWith(id, pictureId, at) as any] });

  expect(await useMonitoringStore.getState().deleteSaved({ alertIds: [id] })).toEqual({ result: 'deleted', pictureIds: [pictureId] });
  expect(await getAlertPicture(pictureId)).toMatchObject({ id: pictureId, state: 'gone', gone: 'person' });
  expect(useMonitoringStore.getState().alerts.map((alert) => alert.id)).not.toContain(id);
});
