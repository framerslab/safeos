/** @jest-environment jsdom */
/**
 * Delete all alert pictures says what is on screen and what it did
 *
 * When the device refuses Delete all alert pictures, the line that says so
 * names the key as it reads now: a picture deleted meanwhile changes "Delete
 * all 2 alert pictures" to "Delete 1 alert picture", and the line follows;
 * with no picture left it leaves. History's line and the alert pictures group
 * in Settings say the same. A delete that takes a picture saved after the
 * question was asked says how many pictures it deleted.
 */
import './helpers/browser-data';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { saveAlertPicture } from '@/lib/client-db';
import { pictureStampNow } from '@/lib/local-data-generation';
import { deleteAllPictures, deletePicture } from '@/lib/alert-pictures/keeper';
import { useAlertPicturesStore } from '@/stores/alert-pictures-store';
import { KeptLine } from '@/components/history/KeptLine';
import { AlertPicturesGroup } from '@/components/alert-pictures/AlertPicturesGroup';

// Delete all alert pictures, refused by the device while `on`.
const mockRefuse = { on: false };
jest.mock('@/lib/client-db', () => {
  const actual = jest.requireActual('@/lib/client-db');
  return {
    ...actual,
    goneAllAlertPictures: async () => (mockRefuse.on ? { result: 'failed' } : actual.goneAllAlertPictures()),
  };
});
jest.mock('@/lib/tab-channel', () => ({
  ...jest.requireActual('@/lib/tab-channel'),
  tellTabs: jest.fn(),
}));

let made = 0;
/** A kept picture set, with no Blob in it: the test's stand-in for structuredClone cannot copy one. */
async function keep(): Promise<{ id: string; takenAt: number }> {
  const takenAt = Date.now() + made;
  const id = `picture-${takenAt}-${made++}`;
  expect(await saveAlertPicture({ id, state: 'kept', kind: 'motion', takenAt }, pictureStampNow())).toEqual({ result: 'saved', deleted: [] });
  return { id, takenAt };
}

beforeEach(async () => {
  mockRefuse.on = false;
  useAlertPicturesStore.setState({ noticeAnswered: true, keep: true, deleteAfterDays: 3 });
  // Each test starts with no picture kept, whatever the one before it left.
  await deleteAllPictures();
});
afterEach(cleanup);

it('History\'s line names the key as it reads now after a refused Delete all, and leaves with the last picture', async () => {
  const [a, b] = [await keep(), await keep()];
  render(<KeptLine alerts={2} blocked={false} />);
  mockRefuse.on = true;
  fireEvent.click(await screen.findByRole('button', { name: 'Delete all 2 alert pictures' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 2 pictures' }));
  expect(await screen.findByText('The pictures could not be deleted. Press Delete all 2 alert pictures to try again.')).toBeTruthy();

  mockRefuse.on = false;
  await act(async () => { expect(await deletePicture(a.id, { kind: 'motion', takenAt: a.takenAt })).toBe('deleted'); });
  expect(await screen.findByRole('button', { name: 'Delete 1 alert picture' })).toBeTruthy();
  expect(screen.getByText('The pictures could not be deleted. Press Delete 1 alert picture to try again.')).toBeTruthy();

  await act(async () => { expect(await deletePicture(b.id, { kind: 'motion', takenAt: b.takenAt })).toBe('deleted'); });
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Delete (all \d+ alert pictures|1 alert picture)$/ })).toBeNull());
  expect(screen.queryByText(/The pictures could not be deleted/)).toBeNull();
});

it('the alert pictures group names the key as it reads now after a refused Delete all', async () => {
  const [a, b] = [await keep(), await keep()];
  render(<AlertPicturesGroup place="settings" />);
  mockRefuse.on = true;
  fireEvent.click(await screen.findByRole('button', { name: 'Delete all 2 alert pictures' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^Delete 2 pictures$/ }));
  expect(await screen.findByText('The pictures could not be deleted. Press Delete all 2 alert pictures to try again.')).toBeTruthy();

  mockRefuse.on = false;
  await act(async () => { expect(await deletePicture(a.id, { kind: 'motion', takenAt: a.takenAt })).toBe('deleted'); });
  expect(await screen.findByRole('button', { name: 'Delete 1 alert picture' })).toBeTruthy();
  expect(screen.getByText('The pictures could not be deleted. Press Delete 1 alert picture to try again.')).toBeTruthy();

  await act(async () => { expect(await deletePicture(b.id, { kind: 'motion', takenAt: b.takenAt })).toBe('deleted'); });
  await waitFor(() => expect(screen.queryByText(/The pictures could not be deleted/)).toBeNull());
});

it('History\'s line says how many pictures Delete all deleted, a picture saved after the question among them', async () => {
  await keep();
  render(<KeptLine alerts={2} blocked={false} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 1 alert picture' }));
  const question = screen.getByRole('alertdialog');
  // A running watch keeps another picture while the question is open.
  await keep();
  fireEvent.click(within(question).getByRole('button', { name: 'Delete 1 picture' }));
  expect(await screen.findByText('Deleted 2 alert pictures.')).toBeTruthy();
});
