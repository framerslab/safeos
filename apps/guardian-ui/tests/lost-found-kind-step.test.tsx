/** @jest-environment jsdom */
/**
 * Lost and Found's setup asks a pet's kind
 *
 * Choosing Pet asks what kind of animal it is: Dog, Cat or Another animal,
 * with none picked for the person. For a dog or a cat the photo step says
 * the model cuts each photo to that animal; another animal and a thing keep
 * the whole photo. The kind is saved with the pet.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LostFoundSetup } from '@/components/LostFoundSetup';

jest.mock('@/lib/client-db', () => ({ saveSubjectProfile: jest.fn(async () => 'saved') }));

const continueKey = () => screen.getByRole('button', { name: 'Continue' });

it('asks a pet’s kind, with none picked, before the photos', () => {
  render(<LostFoundSetup />);
  const kinds = screen.getByRole('group', { name: 'What kind of animal?' });
  expect(kinds).toBeTruthy();
  expect(screen.getByText('On the watch you can compare only dogs or only cats.')).toBeTruthy();
  const choices = ['Dog', 'Cat', 'Another animal'].map((name) => screen.getByRole('radio', { name }) as HTMLInputElement);
  expect(choices.map((choice) => choice.checked)).toEqual([false, false, false]);
  expect((continueKey() as HTMLButtonElement).disabled).toBe(true);
});

it('says on the photo step that each photo is cut to the cat', () => {
  render(<LostFoundSetup />);
  fireEvent.click(screen.getByRole('radio', { name: 'Cat' }));
  expect((continueKey() as HTMLButtonElement).disabled).toBe(false);
  act(() => { fireEvent.click(continueKey()); });
  expect(screen.getByText('Upload Reference Photos')).toBeTruthy();
  expect(screen.getByText(/cuts each photo to the cat it boxes/)).toBeTruthy();
});

it('keeps the whole photo for another animal', () => {
  render(<LostFoundSetup />);
  fireEvent.click(screen.getByRole('radio', { name: 'Another animal' }));
  act(() => { fireEvent.click(continueKey()); });
  expect(screen.queryByText(/cuts each photo/)).toBeNull();
  expect(screen.getByText(/compares the whole photo/)).toBeTruthy();
});

it('asks no kind for a thing', () => {
  render(<LostFoundSetup />);
  fireEvent.click(screen.getByText('Other'));
  expect(screen.queryByRole('group', { name: 'What kind of animal?' })).toBeNull();
  expect((continueKey() as HTMLButtonElement).disabled).toBe(false);
});
