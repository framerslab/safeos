/** @jest-environment ./tests/helpers/browser-environment.cjs */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { prepareBrowser, finishSetup, agreeIfOffered, MODEL_URL } from './helpers/model-browser';

afterEach(cleanup);

it('People waits for setup and explicit model agreement', async () => {
  const { network, getUserMedia } = prepareBrowser();
  const Page = require('@/app/security/page').default;
  const view = render(<Page />);
  await act(async () => {});
  expect(network.mock.calls.filter(([url]) => String(url) === MODEL_URL)).toHaveLength(0);
  expect(getUserMedia).not.toHaveBeenCalled();
  act(finishSetup);
  view.rerender(<Page />);
  await act(async () => {});
  expect(network.mock.calls.filter(([url]) => String(url) === MODEL_URL)).toHaveLength(0);
});

it('People cannot start watching until the detection model is ready', async () => {
  prepareBrowser();
  finishSetup();
  const store = require('@/stores/security-store').useSecurityStore;
  const Page = require('@/app/security/page').default;
  render(<Page />);
  await act(async () => {});
  // Watching with no model would show a watch that checks nothing.
  // The start key asks the other tabs first, so each press is given its answer.
  expect(screen.getByText('The person model must download before watching can start.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  await act(async () => {});
  expect(store.getState().armingState).toBe('disarmed');

  await agreeIfOffered();
  await waitFor(() => expect(screen.getByText('AI: Ready')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  await act(async () => {});
  expect(store.getState().armingState).not.toBe('disarmed');
});

it('Animals offers its download before setup and asks for neither the model nor camera until a press', async () => {
  const { network, getUserMedia } = prepareBrowser();
  const { AnimalWatchOptions } = require('@/components/monitor/AnimalWatch');
  const { useDetectionModel } = require('@/lib/detection-model');
  const Animals = () => (
    <AnimalWatchOptions model={useDetectionModel({ requiresSetup: false })} failed={false}
      onDecline={() => {}} onRetry={() => {}} />
  );
  render(<Animals />);
  await act(async () => {});
  expect(network.mock.calls.filter(([url]) => String(url) === MODEL_URL)).toHaveLength(0);
  expect(getUserMedia).not.toHaveBeenCalled();
  await agreeIfOffered();
  await waitFor(() => expect(screen.getByText('Model saved on this device')).toBeTruthy());
  expect(getUserMedia).not.toHaveBeenCalled();
});
