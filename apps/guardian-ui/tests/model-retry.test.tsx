/** @jest-environment ./tests/helpers/browser-environment.cjs */
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { prepareBrowser, finishSetup, agreeIfOffered, MODEL_URL } from './helpers/model-browser';

afterEach(cleanup);

// People says its model's state as "AI: ...", the Animals page in words.
const WORDS: Record<string, { failed: string; ready: string }> = {
  security: { failed: 'AI: Error', ready: 'AI: Ready' },
  wildlife: { failed: 'The model did not load', ready: 'Model saved' },
};

it.each(['security', 'wildlife'])('%s retries after a failed download and route return', async route => {
  const { network } = prepareBrowser();
  finishSetup();
  const onlineFetch = network.getMockImplementation()!;
  network.mockImplementation(async () => { throw new Error('Offline'); });
  const Page = require(`@/app/${route}/page`).default;
  const first = render(<Page />);
  await agreeIfOffered();
  await waitFor(() => expect(screen.getByText(WORDS[route].failed)).toBeTruthy());
  first.unmount();
  network.mockImplementation(onlineFetch);
  render(<Page />);
  await agreeIfOffered();
  await waitFor(() => expect(screen.getByText(WORDS[route].ready)).toBeTruthy());
  expect(network.mock.calls.filter(([url]) => String(url) === MODEL_URL).length).toBeGreaterThanOrEqual(2);
});
