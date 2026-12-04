/**
 * The words one press after a use page
 *
 * The watch's description of the A baby setting and the guides say what
 * the use pages say: alerts on movement and sound, for a nap while you stay
 * close enough to hear the device, with no score, percentage, danger level,
 * intrusion or tracking.
 */

import fs from 'fs';
import path from 'path';
import { DEFAULT_PRESETS } from '@/stores/settings-store';

// Every guide's words are in the guides registry; each guide's page writes them out.
const GUIDES = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'guides.ts'), 'utf8');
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
  'identified',
  'recognised',
  'recognized',
  'intruder',
  'threat',
])('the guides say nothing of "%s"', (phrase) => {
  expect(GUIDES.toLowerCase()).not.toContain(phrase);
});

it('the watch\'s settings panel calls nothing ultra-sensitive', () => {
  expect(WATCH_PANEL.toLowerCase()).not.toMatch(/ultra-(sensitive|precise)/);
});

/** The sentences of a page's words, each part of a sentence joined as it reads. */
function sentences(words: unknown): string[] {
  const text = (part: unknown): string => {
    if (Array.isArray(part)) return part.map(text).join('');
    if (part && typeof part === 'object') {
      const link = part as { text?: unknown };
      return typeof link.text === 'string' ? link.text : Object.values(part).map(text).join('\n');
    }
    return typeof part === 'boolean' || part == null ? '' : String(part);
  };
  return text(words).split(/\n|(?<=[.?!])\s+/).filter(Boolean);
}

it.each(['baby-nap', 'pet-out'] as const)('on the %s page, each line that says how long a picture is kept says Keep alert pictures can be turned off', (slug) => {
  // Keep alert pictures is on at first (stores/alert-pictures-store.ts), and
  // with it off an alert keeps no picture at all.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { USE_WORDS } = require('@/lib/use-words') as { USE_WORDS: Record<string, unknown> };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { KEEP_SWITCH } = require('@/lib/alert-pictures/words') as { KEEP_SWITCH: string };
  expect(KEEP_SWITCH).toBe('Keep alert pictures');
  const kept = sentences(USE_WORDS[slug]).filter((line) => /\bkept for \d+ days\b/.test(line));
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.filter((line) => !new RegExp(`turn ${KEEP_SWITCH} off`).test(line))).toEqual([]);
});

it('the Sounds page names no sound for a baby who has stopped moving, in its code comments too', () => {
  // A stillness alert is never offered, shown or suggested for a baby.
  const sounds = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'settings', 'sounds', 'page.tsx'), 'utf8');
  expect(sounds).not.toMatch(/lullaby|Baby Monitor|plays on inactivity/i);
});
