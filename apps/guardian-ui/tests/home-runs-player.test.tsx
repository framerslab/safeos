/** @jest-environment jsdom */
/**
 * The home page's run players, as they play
 *
 * On a phone one frame plays the home's two runs in turn, Lost and Found and
 * then Watching, with a step key each on the row under the frame beside the
 * frame's Play or Pause key. A press on a step key shows that run. When the
 * last run ends the frame rests on the first run's picture and its key reads
 * Play again. From 768 px each run has a frame of its own, which loops it.
 * Under reduced motion no frame plays by itself.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { HomeRuns } from '@/components/home/HomeRuns';
import type { HomeRun, HomeRunManifest } from '@/lib/home-runs';

const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'public', 'home', 'runs', 'runs.json'), 'utf8')
) as HomeRunManifest;
const run = (id: string) => manifest.runs.find((entry) => entry.id === id) as HomeRun;
const movie = (id: string, look: 'dark' | 'light' = 'dark') => '/' + run(id).variants.square[look].video.path;

let observers: Array<(entries: Array<{ intersectionRatio: number }>) => void> = [];
let play: jest.SpyInstance;
let pause: jest.SpyInstance;

beforeEach(() => {
  observers = [];
  document.documentElement.className = 'dark';
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    constructor(callback: (entries: Array<{ intersectionRatio: number }>) => void) {
      observers.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

async function opened() {
  const view = render(<HomeRuns runs={manifest.runs} />);
  await act(async () => {
    for (const seen of observers) seen([{ intersectionRatio: 1 }]);
  });
  const frame = view.container.querySelector('[data-place="phone"]') as HTMLElement;
  return { view, frame };
}

// The run on screen's poster loads; the frame then attaches its video.
async function posterLoads(frame: HTMLElement) {
  await act(async () => {
    fireEvent.load(frame.querySelector('.home-run__poster img') as HTMLImageElement);
  });
  return frame.querySelector('video') as HTMLVideoElement;
}

const key = (frame: HTMLElement) => frame.querySelector('.home-run__toggle') as HTMLButtonElement;
const steps = (frame: HTMLElement) => Array.from(frame.querySelectorAll<HTMLButtonElement>('button.home-run__step'));
const pressed = (frame: HTMLElement) => steps(frame).map((step) => `${step.textContent} ${step.getAttribute('aria-pressed')}`);

it('plays the two runs in turn in the phone\'s one frame, then rests on the first with Play again', async () => {
  const { frame } = await opened();
  expect(frame.getAttribute('data-runs')).toBe('lost-found watching');
  expect(frame.getAttribute('data-player')).toBe('lost-found');
  expect(pressed(frame)).toEqual(['Lost and Found true', 'Watching false']);
  // Play or Pause stands on the row under the frame with the step keys, never over the recording.
  expect(key(frame).parentElement?.classList.contains('home-run__row')).toBe(true);
  expect(frame.querySelector('.home-run__frame button')).toBeNull();

  let video = await posterLoads(frame);
  expect(video.getAttribute('src')).toBe(movie('lost-found'));
  expect(video.loop).toBe(false);
  expect([key(frame).textContent, key(frame).getAttribute('aria-label')]).toEqual(['Pause', 'Pause Lost and Found']);
  expect(play).toHaveBeenCalled();

  // Lost and Found ends: Watching follows in the same frame.
  await act(async () => {
    fireEvent.ended(video);
  });
  expect(frame.getAttribute('data-player')).toBe('watching');
  expect(pressed(frame)).toEqual(['Lost and Found false', 'Watching true']);
  video = await posterLoads(frame);
  expect(video.getAttribute('src')).toBe(movie('watching'));
  expect(key(frame).getAttribute('aria-label')).toBe('Pause Watching');

  // Watching ends: the frame rests on Lost and Found's picture and offers Play again.
  await act(async () => {
    fireEvent.ended(video);
  });
  expect(frame.getAttribute('data-player')).toBe('lost-found');
  expect([key(frame).textContent, key(frame).getAttribute('aria-label')]).toEqual(['Play again', 'Play again: Lost and Found']);
  expect(frame.querySelector('video')?.hasAttribute('src')).toBe(false);

  await act(async () => {
    fireEvent.click(key(frame));
  });
  video = await posterLoads(frame);
  expect(video.getAttribute('src')).toBe(movie('lost-found'));
  expect(key(frame).textContent).toBe('Pause');
});

it('shows the run of a pressed step key, and its Pause holds that frame alone', async () => {
  const { view, frame } = await opened();
  await posterLoads(frame);
  await act(async () => {
    fireEvent.click(steps(frame)[1]);
  });
  expect(frame.getAttribute('data-player')).toBe('watching');
  expect(pressed(frame)).toEqual(['Lost and Found false', 'Watching true']);
  const video = await posterLoads(frame);
  expect(video.getAttribute('src')).toBe(movie('watching'));
  pause.mockClear();
  await act(async () => {
    fireEvent.click(key(frame));
  });
  expect([key(frame).textContent, key(frame).getAttribute('aria-label')]).toEqual(['Play', 'Play Watching']);
  expect(pause).toHaveBeenCalledTimes(1);
  // The two frames from 768 px keep their own keys, each reading Pause.
  const wide = Array.from(view.container.querySelectorAll<HTMLElement>('[data-place="wide"]'));
  expect(wide.map((player) => key(player).getAttribute('aria-label'))).toEqual(['Pause Lost and Found', 'Pause Watching']);
});

it('gives each run a frame of its own from 768 px, with its title on the key\'s row, and loops it', async () => {
  const { view } = await opened();
  const wide = Array.from(view.container.querySelectorAll<HTMLElement>('[data-place="wide"]'));
  expect(wide.map((player) => player.getAttribute('data-runs'))).toEqual(['lost-found', 'watching']);
  for (const [player, id, title] of [[wide[0], 'lost-found', 'Lost and Found'], [wide[1], 'watching', 'Watching']] as const) {
    expect(steps(player)).toHaveLength(0);
    const row = player.querySelector('.home-run__row');
    expect(row?.querySelector('p.home-run__title')?.textContent).toBe(title);
    expect(row?.querySelector('.home-run__arrows')).toBeNull();
    const video = await posterLoads(player);
    expect(video.getAttribute('src')).toBe(movie(id));
    expect(video.loop).toBe(true);
  }
});

it('plays no run by itself under reduced motion, and a frame\'s Play plays its run', async () => {
  jest.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }) as unknown as MediaQueryList);
  const { view, frame } = await opened();
  for (const player of Array.from(view.container.querySelectorAll<HTMLElement>('[data-place]'))) {
    await posterLoads(player);
    expect(player.querySelector('video')?.hasAttribute('src')).toBe(false);
    expect(key(player).textContent).toBe('Play');
  }
  expect(play).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(key(frame));
  });
  expect(frame.querySelector('video')?.getAttribute('src')).toBe(movie('lost-found'));
  expect(play).toHaveBeenCalled();
  expect(key(frame).getAttribute('aria-label')).toBe('Pause Lost and Found');
});
