/** @jest-environment jsdom */
/**
 * People's gallery from the keyboard, and when the device refuses
 *
 * Each picture has a key that opens it, so the viewer and its Acknowledge
 * and Delete picture are reached without a pointer. When a key in the open
 * picture leaves (Acknowledge once it is done) or the device refuses its
 * delete, focus goes to the picture's Close key. The line that says a delete
 * was refused shows on that picture only, not on the next one. A delete the device refused,
 * followed by a read of the pictures that fails, says both and keeps the
 * pictures on screen, never "No saved pictures".
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IntrusionGallery } from '@/components/IntrusionGallery';
import { timeWords } from '@/lib/alert-pictures/words';
import {
  acknowledgeIntrusionFrame, clearAllIntrusionFrames, deleteIntrusionFrame, getAllIntrusionFrames, getIntrusionStats, readAllIntrusionFrames,
} from '@/lib/client-db';

jest.mock('@/lib/client-db', () => ({
  ...jest.requireActual('@/lib/client-db'),
  getAllIntrusionFrames: jest.fn(),
  readAllIntrusionFrames: jest.fn(),
  getIntrusionStats: jest.fn(),
  clearAllIntrusionFrames: jest.fn(),
  deleteIntrusionFrame: jest.fn(),
  acknowledgeIntrusionFrame: jest.fn(),
}));

const AT = new Date('2026-11-18T21:42:40Z').getTime();
const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';

const frame = (id: string, personCount: number, acknowledged = false) => ({
  id, frameData: PICTURE, thumbnailData: PICTURE, timestamp: AT, personCount, allowedCount: 1,
  detections: [], acknowledged, notes: '', exported: false,
});

/** The gallery's reads answer `lists` in turn; a list that is an Error is a read the browser refused. */
function reads(...lists: Array<ReturnType<typeof frame>[] | Error>) {
  let call = 0;
  const next = async () => {
    const list = lists[Math.min(call++, lists.length - 1)];
    if (list instanceof Error) throw list;
    return list;
  };
  // The read that throws, and the one that answers none for a refused read.
  jest.mocked(readAllIntrusionFrames).mockImplementation(next as any);
  jest.mocked(getAllIntrusionFrames).mockImplementation((async () => {
    try { return await next(); } catch { return []; }
  }) as any);
  jest.mocked(getIntrusionStats).mockResolvedValue({ totalIntrusions: 2, unacknowledged: 2, last24Hours: 2, last7Days: 2, averagePersonCount: 1.5 });
}

afterEach(() => {
  cleanup();
  jest.resetAllMocks();
});

it('each picture has a key that opens it', async () => {
  reads([frame('two', 2), frame('one', 1)]);
  render(<IntrusionGallery />);
  await screen.findByAltText(`2 people in view at ${timeWords(AT)}`);
  const keys = screen.getAllByRole('button', { name: `Open the picture from ${timeWords(AT)}` });
  expect(keys).toHaveLength(2);
  keys[0].focus();
  expect(document.activeElement).toBe(keys[0]);
  fireEvent.click(keys[0]);
  expect(await screen.findByRole('dialog')).toBeTruthy();
  expect(screen.getByRole('heading', { name: '2 people in view' })).toBeTruthy();
});

it('a delete the device refused gives focus to the picture\'s Close key', async () => {
  reads([frame('two', 2), frame('one', 1)]);
  jest.mocked(deleteIntrusionFrame).mockResolvedValue('failed');
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByAltText(`2 people in view at ${timeWords(AT)}`));
  const viewer = within(screen.getByRole('dialog'));
  fireEvent.click(viewer.getByRole('button', { name: 'Delete picture' }));
  const question = screen.getByRole('alertdialog', { name: 'Delete this picture? This cannot be undone.' });
  fireEvent.click(within(question).getByRole('button', { name: 'Delete picture' }));
  expect(await viewer.findByText('The picture could not be deleted. Press Delete picture to try again.')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(viewer.getByRole('button', { name: 'Close' })));
});

it('a refused delete\'s line stays with its picture: Next shows the next picture without it', async () => {
  reads([frame('two', 2), frame('one', 1)]);
  jest.mocked(deleteIntrusionFrame).mockResolvedValue('failed');
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByAltText(`2 people in view at ${timeWords(AT)}`));
  const viewer = () => within(screen.getByRole('dialog'));
  fireEvent.click(viewer().getByRole('button', { name: 'Delete picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete picture' }));
  const refused = 'The picture could not be deleted. Press Delete picture to try again.';
  expect(await viewer().findByText(refused)).toBeTruthy();

  fireEvent.click(viewer().getByRole('button', { name: 'Next picture' }));
  expect(await viewer().findByRole('heading', { name: '1 person in view' })).toBeTruthy();
  expect(viewer().queryByText(refused)).toBeNull();

  fireEvent.click(viewer().getByRole('button', { name: 'Previous picture' }));
  expect(await viewer().findByRole('heading', { name: '2 people in view' })).toBeTruthy();
  expect(viewer().getByText(refused)).toBeTruthy();
});

it('Acknowledge, once done, gives focus to the picture\'s Close key', async () => {
  reads([frame('two', 2), frame('one', 1)], [frame('two', 2, true), frame('one', 1)]);
  jest.mocked(acknowledgeIntrusionFrame).mockResolvedValue(undefined);
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByAltText(`2 people in view at ${timeWords(AT)}`));
  const viewer = within(screen.getByRole('dialog'));
  const acknowledge = viewer.getByRole('button', { name: 'Acknowledge' });
  acknowledge.focus();
  fireEvent.click(acknowledge);
  await waitFor(() => expect(viewer.queryByRole('button', { name: 'Acknowledge' })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(viewer.getByRole('button', { name: 'Close' })));
});

it('a refused delete followed by a failed read keeps the pictures and both lines on screen', async () => {
  reads([frame('two', 2), frame('one', 1)], new Error('The browser refused the read'));
  jest.mocked(deleteIntrusionFrame).mockResolvedValue('failed');
  render(<IntrusionGallery />);
  await screen.findByAltText(`2 people in view at ${timeWords(AT)}`);
  fireEvent.click(screen.getAllByRole('checkbox', { name: /^Select the picture from / })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 1 picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 1 picture' }));

  expect(await screen.findByText('1 picture could not be deleted. It stays ticked. Press Delete 1 picture to try again.')).toBeTruthy();
  expect(await screen.findByText('The saved pictures could not be read on this device.')).toBeTruthy();
  expect(screen.queryByText('No saved pictures')).toBeNull();
  expect(screen.getByAltText(`2 people in view at ${timeWords(AT)}`)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

it('removes every deleted thumbnail when Delete all succeeds and the refresh fails', async () => {
  reads([frame('two', 2), frame('one', 1)], new Error('The browser refused the read'));
  jest.mocked(clearAllIntrusionFrames).mockResolvedValue('deleted');
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete all 2 pictures' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 2 pictures' }));

  expect(await screen.findByText('The saved pictures could not be read on this device.')).toBeTruthy();
  expect(screen.queryAllByRole('img', { name: /in view at/ })).toHaveLength(0);
});

it('removes only the confirmed thumbnails when some selected deletes and the refresh fail', async () => {
  reads([frame('two', 2), frame('one', 1)], new Error('The browser refused the read'));
  jest.mocked(deleteIntrusionFrame).mockImplementation(async (id) => id === 'two' ? 'deleted' : 'failed');
  render(<IntrusionGallery />);
  for (const box of await screen.findAllByRole('checkbox', { name: /^Select the picture from / })) fireEvent.click(box);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 2 pictures' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 2 pictures' }));

  expect(await screen.findByText('The saved pictures could not be read on this device.')).toBeTruthy();
  expect(screen.queryByAltText(`2 people in view at ${timeWords(AT)}`)).toBeNull();
  expect(screen.getByAltText(`1 person in view at ${timeWords(AT)}`)).toBeTruthy();
  const [remaining] = screen.getAllByRole('checkbox', { name: /^Select the picture from / }) as HTMLInputElement[];
  expect(remaining.checked).toBe(true);
});

it('keeps a picture’s refusal when another picture’s delete is refused and later succeeds', async () => {
  reads([frame('two', 2), frame('one', 1)], [frame('two', 2)]);
  jest.mocked(deleteIntrusionFrame)
    .mockResolvedValueOnce('failed').mockResolvedValueOnce('failed').mockResolvedValueOnce('deleted');
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByAltText(`2 people in view at ${timeWords(AT)}`));
  const viewer = within(screen.getByRole('dialog'));
  const remove = () => {
    fireEvent.click(viewer.getByRole('button', { name: 'Delete picture' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete picture' }));
  };
  const refused = 'The picture could not be deleted. Press Delete picture to try again.';

  remove();
  expect(await viewer.findByText(refused)).toBeTruthy();
  fireEvent.click(viewer.getByRole('button', { name: 'Next picture' }));
  remove();
  expect(await viewer.findByText(refused)).toBeTruthy();
  fireEvent.click(viewer.getByRole('button', { name: 'Previous picture' }));
  expect(viewer.queryByText(refused)).not.toBeNull();

  fireEvent.click(viewer.getByRole('button', { name: 'Next picture' }));
  remove();
  await viewer.findByRole('heading', { name: '2 people in view' });
  expect(viewer.queryByText(refused)).not.toBeNull();
});

it('a delete that finishes after the viewer closed gives focus to the gallery heading when the opener leaves', async () => {
  reads([frame('two', 2), frame('one', 1)], [frame('one', 1)]);
  let finish!: (answer: 'deleted') => void;
  jest.mocked(deleteIntrusionFrame).mockImplementation(() => new Promise((resolve) => { finish = resolve; }) as never);
  render(<IntrusionGallery />);
  await screen.findByAltText(`2 people in view at ${timeWords(AT)}`);
  const opener = screen.getAllByRole('button', { name: `Open the picture from ${timeWords(AT)}` })[0];
  opener.focus();
  fireEvent.click(opener);
  const viewer = within(await screen.findByRole('dialog'));
  fireEvent.click(viewer.getByRole('button', { name: 'Delete picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete picture' }));
  await waitFor(() => expect(deleteIntrusionFrame).toHaveBeenCalledWith('two'));

  fireEvent.click(viewer.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(document.activeElement).toBe(opener));
  finish('deleted');
  await waitFor(() => expect(opener.isConnected).toBe(false));
  await waitFor(() => expect(document.activeElement?.tagName).toMatch(/^H[23]$/));
});

it('gives focus back to the gallery heading when the read after the last picture’s delete fails', async () => {
  let call = 0;
  const read = async () => {
    if (call++ === 0) return [frame('one', 1)];
    // The read after the delete fails once the empty gallery has shown.
    await new Promise((resolve) => setTimeout(resolve, 150));
    throw new DOMException('The pictures cannot be read', 'UnknownError');
  };
  jest.mocked(readAllIntrusionFrames).mockImplementation(read as any);
  jest.mocked(getAllIntrusionFrames).mockImplementation((async () => { try { return await read(); } catch { return []; } }) as any);
  jest.mocked(getIntrusionStats).mockResolvedValue({ totalIntrusions: 1, unacknowledged: 1, last24Hours: 1, last7Days: 1, averagePersonCount: 1 });
  jest.mocked(deleteIntrusionFrame).mockResolvedValue('deleted');
  render(<IntrusionGallery />);
  fireEvent.click(await screen.findByAltText(`1 person in view at ${timeWords(AT)}`));
  const viewer = within(screen.getByRole('dialog'));
  fireEvent.click(viewer.getByRole('button', { name: 'Delete picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete picture' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 400));
  await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
});

it('a bulk delete whose read ends after a picture opened leaves focus on that picture’s Close key', async () => {
  let release!: () => void;
  let call = 0;
  const read = async () => {
    if (call++ === 0) return [frame('two', 2), frame('one', 1)];
    // The read after the delete waits until a picture has opened.
    await new Promise<void>((resolve) => { release = resolve; });
    return [frame('one', 1)];
  };
  jest.mocked(readAllIntrusionFrames).mockImplementation(read as any);
  jest.mocked(getAllIntrusionFrames).mockImplementation((async () => { try { return await read(); } catch { return []; } }) as any);
  jest.mocked(getIntrusionStats).mockResolvedValue({ totalIntrusions: 2, unacknowledged: 2, last24Hours: 2, last7Days: 2, averagePersonCount: 1.5 });
  jest.mocked(deleteIntrusionFrame).mockResolvedValue('deleted');
  render(<IntrusionGallery />);
  const [first] = await screen.findAllByRole('checkbox', { name: /^Select the picture from / });
  fireEvent.click(first);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 1 picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 1 picture' }));
  await waitFor(() => expect(release).toBeDefined());

  // The picture left after the delete opens while its read waits.
  const [opener] = screen.getAllByRole('button', { name: `Open the picture from ${timeWords(AT)}` });
  fireEvent.click(opener);
  const viewer = within(await screen.findByRole('dialog'));
  const close = viewer.getByRole('button', { name: 'Close' });
  await waitFor(() => expect(document.activeElement).toBe(close));
  await act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 100)); });
  expect(document.activeElement).toBe(close);
});
