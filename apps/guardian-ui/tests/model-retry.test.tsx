/** @jest-environment ./tests/helpers/browser-environment.cjs */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { prepareBrowser, finishSetup, agreeIfOffered, MODEL_URL } from './helpers/model-browser';

afterEach(cleanup);

// People says its model's state as "AI: ...", the Animals page in words.
const WORDS: Record<string, { failed: string; ready: string }> = {
  security: { failed: 'AI: Error', ready: 'AI: Ready' },
  wildlife: { failed: 'The model did not download. Check the connection and try again.', ready: 'Model saved on this device' },
};

it.each(['security', 'wildlife'])('%s retries after a failed download and route return', async route => {
  const { network } = prepareBrowser();
  finishSetup();
  const onlineFetch = network.getMockImplementation()!;
  network.mockImplementation(async () => { throw new Error('Offline'); });
  const { AnimalWatchOptions } = require('@/components/monitor/AnimalWatch');
  const { useDetectionModel } = require('@/lib/detection-model');
  const Animals = () => (
    <AnimalWatchOptions model={useDetectionModel({ requiresSetup: false })} failed={false}
      onDecline={() => {}} onRetry={() => {}} />
  );
  const Page = route === 'wildlife' ? Animals : require('@/app/security/page').default;
  const first = render(<Page />);
  await agreeIfOffered();
  await waitFor(() => expect(screen.getByText(WORDS[route].failed)).toBeTruthy());
  network.mockImplementation(onlineFetch);
  if (route === 'wildlife') {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  } else {
    first.unmount();
    render(<Page />);
    await agreeIfOffered();
  }
  await waitFor(() => expect(screen.getByText(WORDS[route].ready)).toBeTruthy());
  expect(network.mock.calls.filter(([url]) => String(url) === MODEL_URL).length).toBeGreaterThanOrEqual(2);
});
