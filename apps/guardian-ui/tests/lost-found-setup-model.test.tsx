/** @jest-environment jsdom */
/**
 * Lost and Found's setup and the detection model's reading of the photos
 *
 * Photos added before the model is on the device are kept as they are, and
 * read once it is: each photo once, and every photo before the pet is saved,
 * so a person in one is hidden and a dog's or cat's photo is cut before its
 * fingerprint is made.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LostFoundSetup } from '@/components/LostFoundSetup';
import { saveSubjectProfile } from '@/lib/client-db';
import { generateFingerprint } from '@/lib/visual-fingerprint';
import { mayUseModel, preparePetPhoto } from '@/lib/lost-found-photo';

let mockModelStatus: 'idle' | 'loading' | 'ready' | 'error' = 'idle';

jest.mock('@/lib/client-db', () => ({ saveSubjectProfile: jest.fn(async () => 'saved') }));
jest.mock('@/lib/image-utils', () => ({
  createThumbnailFromSource: jest.fn(async (src: string) => `thumb:${src.length}:${Math.random()}`),
}));
jest.mock('@/lib/visual-fingerprint', () => ({
  generateFingerprint: jest.fn(async (photo: string, name: string) => ({ id: photo, name, referenceImages: [] })),
  mergeFingerprints: jest.fn((fingerprints: unknown[]) => fingerprints[0]),
}));
jest.mock('@/lib/lost-found-photo', () => ({
  PERSON_PHOTO_REFUSED: 'refused',
  mayUseModel: jest.fn(() => false),
  preparePetPhoto: jest.fn(async (src: string) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { outcome: 'kept', src: `cut:${src}`, cut: true, hidden: 0 };
  }),
}));
jest.mock('@/lib/detection-model', () => ({
  useDetectionModel: () => ({ status: mockModelStatus, error: null, saved: true, setupComplete: true, download: jest.fn() }),
}));

beforeEach(() => {
  mockModelStatus = 'idle';
  jest.mocked(mayUseModel).mockReturnValue(false);
  jest.mocked(preparePetPhoto).mockClear();
  jest.mocked(saveSubjectProfile).mockClear();
  jest.mocked(generateFingerprint).mockClear();
});

/** Setup's photo step for a cat, with `count` photos added before the model is agreed to. */
async function photosAdded(count: number) {
  const view = render(<LostFoundSetup />);
  fireEvent.click(screen.getByRole('radio', { name: 'Cat' }));
  act(() => { fireEvent.click(screen.getByRole('button', { name: 'Continue' })); });
  fireEvent.change(screen.getByPlaceholderText('e.g., Max, Luna, Dad'), { target: { value: 'Toffee' } });
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  for (let i = 0; i < count; i++) {
    const file = new File([`photo ${i}`], `photo-${i}.jpg`, { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(view.container.querySelectorAll('img[alt="Reference"]')).toHaveLength(i + 1));
  }
  return view;
}

it('reads each photo once when the model becomes ready', async () => {
  const view = await photosAdded(2);
  expect(preparePetPhoto).not.toHaveBeenCalled();

  jest.mocked(mayUseModel).mockReturnValue(true);
  mockModelStatus = 'ready';
  view.rerender(<LostFoundSetup />);

  await waitFor(() => {
    const shown = Array.from(view.container.querySelectorAll('img[alt="Reference"]')).map((img) => img.getAttribute('src'));
    expect(shown.every((src) => src?.startsWith('cut:'))).toBe(true);
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(preparePetPhoto).toHaveBeenCalledTimes(2);
});

it('saves and reads the photos as the model keeps them when it was agreed to after they were added', async () => {
  await photosAdded(1);
  // The person agrees to the model on the photo step; it has not finished loading.
  jest.mocked(mayUseModel).mockReturnValue(true);
  mockModelStatus = 'loading';

  act(() => { fireEvent.click(screen.getByRole('button', { name: 'Continue' })); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start Watching' })); });

  await waitFor(() => expect(saveSubjectProfile).toHaveBeenCalled());
  const saved = jest.mocked(saveSubjectProfile).mock.calls[0][0];
  expect(saved.referenceImages.every((photo: string) => photo.startsWith('cut:'))).toBe(true);
  expect(saved.petKind).toBe('cat');
  expect(jest.mocked(generateFingerprint).mock.calls.every(([photo]) => String(photo).startsWith('cut:'))).toBe(true);
});
