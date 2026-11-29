/** @jest-environment jsdom */
/**
 * Lost and Found's gallery names the keys it shows
 *
 * A selection the device refused stays ticked, and its line names the
 * selection's own key, Delete 1 picture, not the opened picture's Delete
 * picture. Delete all's question says a filter hides pictures only when the
 * filter hides some.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MatchGallery } from '@/components/MatchGallery';

const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const mockFrames = jest.fn();
const mockDelete = jest.fn();

jest.mock('@/lib/client-db', () => ({
  getSavedSightingPictures: () => mockFrames(),
  getAllSubjectProfiles: jest.fn(async () => []),
  acknowledgeMatchFrame: jest.fn(async () => undefined),
  deleteMatchFrame: (id: string) => mockDelete(id),
  markMatchFramesExported: jest.fn(async () => undefined),
  exportMatchFrames: jest.fn(async () => ''),
}));

const saved = (id: string, minutesAgo: number) => ({
  id, subjectId: 'mittens', frameData: PICTURE, thumbnailData: PICTURE, confidence: 80,
  timestamp: Date.now() - minutesAgo * 60 * 1000, details: { colorMatch: 80, dominantMatch: 80, edgeMatch: 80, sizeMatch: 80 },
  region: null, acknowledged: false, notes: '', exported: false, alerted: true,
});

afterEach(() => {
  cleanup();
  mockFrames.mockReset();
  mockDelete.mockReset();
});

it('a refused selection of one names Delete 1 picture, the key on screen', async () => {
  mockFrames.mockResolvedValue([saved('picture-1', 1), saved('picture-2', 2)]);
  mockDelete.mockResolvedValue('failed');
  render(<MatchGallery />);
  const ticks = await screen.findAllByRole('checkbox', { name: /^Select the picture from / });
  fireEvent.click(ticks[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 1 picture' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete 1 picture' }));
  expect(await screen.findByText('1 picture could not be deleted. It stays ticked. Press Delete 1 picture to try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete 1 picture' })).toBeTruthy();
  expect(screen.queryByText(/Press Delete picture to try again/)).toBeNull();
});

it('Delete all\'s question says the filter hides pictures only when it hides some', async () => {
  mockFrames.mockResolvedValue([saved('picture-1', 1), saved('picture-2', 2)]);
  render(<MatchGallery />);
  await screen.findAllByRole('checkbox', { name: /^Select the picture from / });
  // New shows both pictures: the filter hides none.
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  fireEvent.click(screen.getByRole('button', { name: 'New' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete all 2 pictures' }));
  expect(screen.getByRole('alertdialog', {
    name: 'Delete all 2 saved pictures from this device? Sightings keep their words in History. This cannot be undone.',
  })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Keep them' }));

  // Exported shows none of them: the filter hides both.
  if (!screen.queryByRole('button', { name: 'Exported' })) fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  fireEvent.click(screen.getByRole('button', { name: 'Exported' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete all 2 pictures' }));
  expect(screen.getByRole('alertdialog', {
    name: 'Delete all 2 saved pictures from this device, including those this filter hides? Sightings keep their words in History. This cannot be undone.',
  })).toBeTruthy();
});
