/** @jest-environment jsdom */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { CameraFeed } from '@/components/CameraFeed';
import { installCameraBrowser } from './helpers/camera-browser';

let browser: ReturnType<typeof installCameraBrowser>;
beforeEach(() => { browser = installCameraBrowser(); });
afterEach(() => { cleanup(); jest.restoreAllMocks(); });

it.each(['disabled', 'unmounted'])('releases a late permission result after capture is %s', async (action) => {
  let grant!: (stream: MediaStream) => void;
  browser.getUserMedia.mockReturnValue(new Promise(resolve => { grant = resolve; }));
  const ready = jest.fn();
  const view = render(<CameraFeed enabled onVideoReady={ready} />);
  if (action === 'disabled') view.rerender(<CameraFeed enabled={false} onVideoReady={ready} />);
  else view.unmount();
  await act(async () => { grant(browser.stream); });
  expect(browser.video.stop).toHaveBeenCalled();
  expect(browser.audio.stop).toHaveBeenCalled();
  expect(ready.mock.calls.filter(([video]) => video !== null)).toEqual([]);
  expect(screen.queryByText('LIVE')).toBeNull();
});

it('removes LIVE and releases capture when the video track ends', async () => {
  const error = jest.fn();
  render(<CameraFeed onError={error} />);
  await act(async () => {});
  expect(screen.getByText('LIVE')).toBeTruthy();
  act(() => browser.video.end());
  expect(screen.queryByText('LIVE')).toBeNull();
  expect(error).toHaveBeenCalledWith(expect.any(Error));
  expect(browser.audio.stop).toHaveBeenCalled();
});

it('removes LIVE while the video track is muted and resumes when it unmutes', async () => {
  const error = jest.fn();
  const ready = jest.fn();
  render(<CameraFeed onError={error} onVideoReady={ready} />);
  await act(async () => {});
  act(() => browser.video.mute());
  expect(screen.queryByText('LIVE')).toBeNull();
  expect(screen.getByText(/Camera paused/)).toBeTruthy();
  expect(ready).toHaveBeenLastCalledWith(null);
  expect(browser.video.stop).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  act(() => browser.video.unmute());
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(screen.queryByText(/Camera paused/)).toBeNull();
  expect(ready).toHaveBeenLastCalledWith(expect.any(HTMLVideoElement));
});

it('hides an alert\'s box while the video track is muted and shows it again when it unmutes', async () => {
  const alertBox = {
    key: 'picture-1', box: { x: 40, y: 40, width: 80, height: 60 }, frameWidth: 320, frameHeight: 240,
    lines: ['Motion here at 9:42:40 PM'] as [string],
  };
  const { container } = render(<CameraFeed alertBox={alertBox} />);
  await act(async () => {});
  expect(container.querySelector('.alert-live')).not.toBeNull();
  // The picture is frozen while the track is muted: no box stands over it.
  act(() => browser.video.mute());
  expect(screen.getByText(/Camera paused/)).toBeTruthy();
  expect(container.querySelector('.alert-live')).toBeNull();
  act(() => browser.video.unmute());
  expect(container.querySelector('.alert-live')).not.toBeNull();
});

it('monitors video alone when the device has no microphone', async () => {
  const videoOnly = {
    getTracks: () => [browser.video],
    getVideoTracks: () => [browser.video],
    getAudioTracks: () => [],
  } as unknown as MediaStream;
  browser.getUserMedia.mockImplementation(async (constraints: MediaStreamConstraints) => {
    if (constraints.audio) throw new DOMException('Requested device not found', 'NotFoundError');
    return videoOnly;
  });
  const error = jest.fn();
  render(<CameraFeed onError={error} />);
  expect(await screen.findByText('LIVE')).toBeTruthy();
  expect(screen.getByText('Microphone unavailable. Video monitoring continues.')).toBeTruthy();
  expect(error).not.toHaveBeenCalled();
});


it.each(['mute', 'end'] as const)('keeps video monitoring while reporting microphone %s', async (event) => {
  const error = jest.fn();
  render(<CameraFeed onError={error} />);
  await act(async () => {});
  act(() => browser.audio[event]());
  expect(screen.getByText('LIVE')).toBeTruthy();
  expect(screen.getByText('Microphone unavailable. Video monitoring continues.')).toBeTruthy();
  expect(browser.video.stop).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});

it('keeps the whole camera error reachable in a feed shorter than it: the panel scrolls and its words centre by their own margins', async () => {
  // A 16:9 feed on a 320 px phone is about 162 px high, and the error's glyph, title, message and
  // Retry key need more at 16 px words, more again with Larger text; the feed clips what runs past
  // it. jsdom lays nothing out, so this reads the two settings that keep the words in reach: the
  // panel over the feed scrolls, and the words centre with auto margins, which give way to the
  // panel's top when the words are taller than the feed. Centred by the panel instead, the words'
  // top would sit above the feed's, cut off where no scroll reaches.
  browser.getUserMedia.mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
  render(<CameraFeed />);
  const title = await screen.findByText('Camera Error');
  const words = title.parentElement as HTMLElement;
  const panel = words.parentElement as HTMLElement;
  expect(screen.getByRole('button', { name: 'Retry' }).parentElement).toBe(words);
  const panelClasses = panel.className.split(/\s+/);
  expect(panelClasses).toEqual(expect.arrayContaining(['absolute', 'inset-0', 'flex', 'overflow-y-auto']));
  expect(panelClasses).not.toContain('items-center');
  expect(words.className.split(/\s+/)).toContain('m-auto');
});
