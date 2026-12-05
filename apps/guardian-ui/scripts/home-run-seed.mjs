// Both media producers open the app as a device that has already finished setup.
import path from 'node:path';
import { chromium } from '@playwright/test';

import { CAPTURE_SETTINGS as settings, seededContext as seedWatchedDevice } from './lost-found-walk.mjs';

export { settings };
export const recordingSettings = {
  ...settings,
  globalSettings: {
    ...settings.globalSettings,
    description: 'High sensitivity and maximum volume.',
    motionSensitivity: 87,
  },
};

// An alert's pictures are JPEGs the page encodes from a canvas. On the page's main thread Chromium
// encodes them in the thread's idle time, and a page kept busy, as a slow runner's watch is by its
// comparison of frames, gets them seconds late. NoIdleEncodingForWebTests, the setting Chromium's
// own web tests run with, encodes them on a worker thread at once.
export function launchSampleDevice(video, audio, channel, scale) {
  return chromium.launch({
    channel,
    args: [
      ...(scale ? [`--force-device-scale-factor=${scale}`] : []),
      '--enable-blink-features=NoIdleEncodingForWebTests',
      // The feeding station's run loads the model on WebGL; with no graphics card Chromium draws it in software.
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${path.resolve(video)}`,
      `--use-file-for-fake-audio-capture=${path.resolve(audio)}`,
    ],
  });
}

export async function seededContext(browser, options, preset = settings) {
  const context = await seedWatchedDevice(browser, {
    ...options,
    permissions: ['camera', 'microphone', 'notifications'],
  }, preset);
  await context.addInitScript(() => {
    if (window.top === window) sessionStorage.setItem('safeos-window-storage', 'kept');
  });
  return context;
}
