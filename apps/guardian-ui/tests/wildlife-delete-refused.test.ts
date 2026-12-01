/** @jest-environment jsdom */
/**
 * A Wildlife sighting whose delete the browser refuses to write
 *
 * The Wildlife store keeps its sightings in the browser's local storage. When
 * the browser refuses the write that leaves a sighting out, the saved copy
 * still holds it and would bring it back on the next read, so History is told
 * it was not deleted, and the sighting stays in the list.
 */
import './helpers/browser-data';
import { deleteEntries } from '@/lib/history-delete';
import { useAnimalAlertStore } from '@/stores/animal-alert-store';

const STORE = 'safeos-animal-alerts';

afterEach(() => jest.restoreAllMocks());

it('answers failed for a sighting whose delete was refused, and keeps it in the store', async () => {
  const at = Date.now();
  useAnimalAlertStore.getState().addDetection({
    id: 'deer-refused', type: 'deer', displayName: 'Deer', sizeCategory: 'large', dangerLevel: 'low', confidence: 0.9,
    bbox: [0, 0, 10, 10], timestamp: at,
  } as any);
  expect(JSON.parse(localStorage.getItem(STORE) ?? '{}').state.detectionHistory.map((d: { id: string }) => d.id)).toContain('deer-refused');

  // The browser refuses the Wildlife list's next write, as a full device does.
  const write = localStorage.setItem.bind(localStorage);
  jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === STORE) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return write(key, value);
  });

  const answer = await deleteEntries([{ source: 'wildlife', id: 'deer-refused', timestamp: at }]);
  expect(answer.deleted).toEqual([]);
  expect(answer.failed.map((entry) => entry.id)).toEqual(['deer-refused']);
  expect(useAnimalAlertStore.getState().detectionHistory.map((d) => d.id)).toContain('deer-refused');
});

it('answers deleted for a sighting whose delete was written', async () => {
  const at = Date.now();
  useAnimalAlertStore.getState().addDetection({
    id: 'deer-kept', type: 'deer', displayName: 'Deer', sizeCategory: 'large', dangerLevel: 'low', confidence: 0.9,
    bbox: [0, 0, 10, 10], timestamp: at,
  } as any);
  const answer = await deleteEntries([{ source: 'wildlife', id: 'deer-kept', timestamp: at }]);
  expect(answer.deleted.map((entry) => entry.id)).toEqual(['deer-kept']);
  expect(useAnimalAlertStore.getState().detectionHistory.map((d) => d.id)).not.toContain('deer-kept');
  expect(JSON.parse(localStorage.getItem(STORE) ?? '{}').state.detectionHistory.map((d: { id: string }) => d.id)).not.toContain('deer-kept');
});

it('a one-time delete refusal leaves another tab’s newer saved list alone', async () => {
  const at = Date.now();
  useAnimalAlertStore.getState().addDetection({
    id: 'sighting-to-keep', type: 'deer', displayName: 'Deer', sizeCategory: 'large', dangerLevel: 'low',
    bbox: [0, 0, 10, 10], timestamp: at,
  } as any);
  const saved = JSON.parse(localStorage.getItem(STORE)!);
  const first = saved.state.detectionHistory.find((entry: { id: string }) => entry.id === 'sighting-to-keep');
  saved.state.detectionHistory = [{ ...first, id: 'sighting-from-other-tab' }, first];
  const newer = JSON.stringify(saved);
  localStorage.setItem(STORE, newer);

  const write = localStorage.setItem.bind(localStorage);
  let refused = false;
  jest.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key === STORE && !refused) {
      refused = true;
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    write(key, value);
  });

  const answer = await deleteEntries([{ source: 'wildlife', id: first.id, timestamp: at }]);
  expect(answer.failed.map((entry) => entry.id)).toEqual([first.id]);
  expect(useAnimalAlertStore.getState().detectionHistory.map((entry) => entry.id)).toContain(first.id);
  expect(JSON.parse(localStorage.getItem(STORE)!).state.detectionHistory.map((entry: { id: string }) => entry.id))
    .toEqual(['sighting-from-other-tab', first.id]);
});
