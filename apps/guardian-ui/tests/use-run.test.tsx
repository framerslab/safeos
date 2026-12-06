/** @jest-environment jsdom */
/**
 * The recorded run on a use's page, as it plays
 *
 * A recording that fails once it has played shows its poster again, with the
 * failure's mark in the frame. A recording opened again at another look or
 * width plays its two passes from the start, whatever the earlier file had
 * played, and is asked to play as soon as its source is set. A pass that
 * ends after the recording was paused (scrolled away, hovered or focused)
 * does not start the next pass until the recording may play again. Once the
 * script has read the screen's width and look, the frame shows the still the
 * recorder saved at the run's alert for that size and look.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { UseRun } from '@/components/uses/UseRun';
import type { HomeRun, HomeRunManifest } from '@/lib/home-runs';

const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'public', 'home', 'runs', 'runs.json'), 'utf8')
) as HomeRunManifest;
const run = manifest.runs.find(({ id }) => id === 'watching') as HomeRun;

let seen: ((entries: Array<{ intersectionRatio: number }>) => void) | null = null;
let play: jest.SpyInstance;

beforeEach(() => {
  seen = null;
  document.documentElement.className = '';
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    constructor(callback: (entries: Array<{ intersectionRatio: number }>) => void) {
      seen = callback;
    }
    observe() {}
    disconnect() {}
  };
  play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: () => 0, set: () => undefined });
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

async function playing() {
  const view = render(<UseRun run={run} />);
  await act(async () => seen?.([{ intersectionRatio: 1 }]));
  const video = view.container.querySelector('video') as HTMLVideoElement;
  expect(video.getAttribute('src')).toMatch(/^\/home\/runs\/watching-/);
  await act(async () => {
    fireEvent.playing(video);
  });
  expect(screen.getByRole('button', { name: 'Pause the recording' })).toBeTruthy();
  return { view, video };
}

it('shows the poster and the failure mark in the frame when the recording fails after it has played', async () => {
  const { video } = await playing();
  const frame = video.parentElement as HTMLElement;
  expect((frame.querySelector('img') as HTMLImageElement).hidden).toBe(true);
  await act(async () => {
    fireEvent.error(video);
  });
  expect((frame.querySelector('img') as HTMLImageElement).hidden).toBe(false);
  expect(video.hidden).toBe(true);
  expect(frame.querySelector('.home-run__problem')).not.toBeNull();
});

it('plays two passes again after the look changes, counting from the new file', async () => {
  const { view } = await playing();
  let video = view.container.querySelector('video') as HTMLVideoElement;
  // The first pass ends; the second starts.
  await act(async () => {
    fireEvent.ended(video);
  });
  const before = video.getAttribute('src');
  const plays = play.mock.calls.length;
  // The look changes: the other look's file starts from its poster, and is asked to play.
  await act(async () => {
    document.documentElement.classList.add('dark');
  });
  await act(async () => {});
  video = view.container.querySelector('video') as HTMLVideoElement;
  expect(video.getAttribute('src')).not.toBe(before);
  expect(play.mock.calls.length).toBeGreaterThan(plays);
  await act(async () => {
    fireEvent.playing(video);
  });
  // The new file's first pass ends: its second pass plays.
  await act(async () => {
    fireEvent.ended(video);
  });
  expect(video.getAttribute('src')).toMatch(/^\/home\/runs\/watching-.*-dark\.mp4$/);
  expect(screen.getByRole('button', { name: 'Pause the recording' })).toBeTruthy();
});

it('does not start the second pass when the first ends after the recording was paused', async () => {
  const { video } = await playing();
  // The recording leaves the view near the end of its first pass: it is paused.
  await act(async () => seen?.([{ intersectionRatio: 0 }]));
  const plays = play.mock.calls.length;
  // The end of the first pass, queued before the pause, arrives.
  await act(async () => {
    fireEvent.ended(video);
  });
  expect(play.mock.calls.length).toBe(plays);
  // Back in view, the second pass plays.
  await act(async () => seen?.([{ intersectionRatio: 1 }]));
  expect(play.mock.calls.length).toBeGreaterThan(plays);
});

it('shows the alert still of the screen\'s own size and look once its script has read them', async () => {
  // A 1280 px screen in the light look.
  jest.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query === '(min-width: 1280px)',
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }) as unknown as MediaQueryList);
  document.documentElement.className = 'light';
  const view = render(<UseRun run={run} />);
  await act(async () => {});
  const image = view.container.querySelector('[data-run="watching"] img');
  expect(image?.getAttribute('src')).toBe('/home/runs/watching-wide-light-alert.webp');
  expect(view.container.querySelector('[data-run="watching"] picture')).toBeNull();
});

it('shows the feeding station run\'s poster with Play under reduced motion, and plays it only when pressed', async () => {
  const feeding = manifest.runs.find(({ id }) => id === 'feeding-station') as HomeRun;
  expect(feeding.clip).toBe('home/feeding-station-clip.mp4');
  expect(feeding.description).toBe('Cats at a food bowl: the Animals check says cat for each and keeps one entry a visit.');
  jest.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }) as unknown as MediaQueryList);
  document.documentElement.className = 'light';
  const view = render(<UseRun run={feeding} />);
  await act(async () => seen?.([{ intersectionRatio: 1 }]));
  const video = view.container.querySelector('video') as HTMLVideoElement;
  expect(video.hasAttribute('src')).toBe(false);
  expect(play).not.toHaveBeenCalled();
  const image = view.container.querySelector('[data-run="feeding-station"] img');
  expect(image?.getAttribute('src')).toBe('/' + feeding.variants.square.light.poster.webp.path);
  expect(image?.getAttribute('alt')).toBe(feeding.description);
  const key = screen.getByRole('button', { name: 'Play the recording' });
  expect(key.textContent).toBe('Play');
  await act(async () => {
    fireEvent.click(key);
  });
  expect(video.getAttribute('src')).toBe('/' + feeding.variants.square.light.video.path);
  expect(play).toHaveBeenCalled();
});
