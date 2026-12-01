/**
 * The words one press after a use page
 *
 * The watch's description of the A baby setting and the Guides page say what
 * the use pages say: alerts on movement and sound, for a nap while you stay
 * close enough to hear the device, with no score, percentage, danger level,
 * intrusion or tracking.
 */

import fs from 'fs';
import path from 'path';
import { DEFAULT_PRESETS } from '@/stores/settings-store';

const GUIDES = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'tutorials', 'page.tsx'), 'utf8');
const WATCH_PANEL = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'monitor', 'InlineSettingsPanel.tsx'), 'utf8');

it("describes the A baby setting as alerts on movement and sound for a nap you stay close to", () => {
  expect(DEFAULT_PRESETS.infant_sleep.description).toBe(
    'Alerts on a small movement in the picture or a sound that stays loud. For a nap while you stay close enough to hear this device.'
  );
});

it.each([
  'ultra-low',
  'ultra-sensitive',
  'ideal for monitoring sleeping infants',
  'confidence threshold',
  '70%',
  'match',
  'danger level',
  'intrusion',
  'tracking',
  'detected',
])('the Guides page says nothing of "%s"', (phrase) => {
  expect(GUIDES.toLowerCase()).not.toContain(phrase);
});

it('the watch\'s settings panel calls nothing ultra-sensitive', () => {
  expect(WATCH_PANEL.toLowerCase()).not.toMatch(/ultra-(sensitive|precise)/);
});
