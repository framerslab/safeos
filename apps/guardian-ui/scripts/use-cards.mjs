#!/usr/bin/env node
/**
 * The use pages' shared-link cards
 *
 * Crops each use page's picture to a 1200 by 630 JPEG with no words in it:
 * the camera picture of its recorded run's poster (Watching for the nap, pet
 * and elderly pages, Lost and Found for the lost pet page), or the Animals
 * page's capture (the feeding station and wildlife pages). /uses/ gets its own card: the three pictures side by side.
 * Chromium draws each crop into a canvas and saves it, so the
 * job needs no image tool beyond the browser the Pictures workflow installs.
 *
 * Each source is named with its SHA-256: a poster recorded again stops this
 * script, so its crop is measured again before a card is made from it.
 *
 * Usage: node scripts/use-cards.mjs <output directory>
 * The Pictures workflow uploads the files as the "use-cards" artifact; they
 * are committed under apps/guardian-ui/public/uses/.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTH = 1200;
const HEIGHT = 630;

const WATCHING = {
  file: 'public/home/runs/watching-wide-light.webp',
  sha256: 'ffe15ae54870168f2098f2d953dc8baa695f9a461eb07015986bc61a9f117e26',
  // The camera picture fills the poster's width above the meters (y 1088 on).
  crop: { x: 0, y: 30, width: 1920, height: 1008 },
};
const LOST_FOUND = {
  file: 'public/home/runs/lost-found-wide-light.webp',
  sha256: '405e4777ec7280dbc9d47b06d0c8ae3c7940c16ff5f63efe0bd707e6e3439e6a',
  // The camera picture inside its frame (x 125 to 935, y 240 to 845), with the box round the sighting.
  crop: { x: 127, y: 290, width: 806, height: 423 },
};
const WILDLIFE = {
  file: 'public/uses/wildlife-sighting.jpg',
  sha256: '8392ddaf224115dbc6046246a682a6c5012ead610df3b67b25cc02ff14458d14',
  crop: { x: 29, y: 0, width: 739, height: 388 },
};

// /uses/ shows the three pictures side by side, each a 400 by 630 panel round
// the kitten's head: Watching, Lost and Found with its box, and the Animals page.
const USES_PANELS = [
  // The kitten's head stands at x 905 to 1365 in Watching's poster.
  { ...WATCHING, crop: { x: 740, y: 30, width: 640, height: 1008 } },
  { ...LOST_FOUND, crop: { x: 476, y: 290, width: 269, height: 423 } },
  { ...WILDLIFE, crop: { x: 440, y: 0, width: 246, height: 388 } },
];

const CARDS = [
  ['baby-nap', [WATCHING]],
  ['pet-out', [WATCHING]],
  ['elderly-parent', [WATCHING]],
  ['lost-pet', [LOST_FOUND]],
  // The feeding station's page shows the Animals page's capture, as the wildlife page does.
  ['feeding-station', [WILDLIFE]],
  ['wildlife', [WILDLIFE]],
  ['uses', USES_PANELS],
];

const out = process.argv[2];
if (!out) {
  console.error('Usage: node scripts/use-cards.mjs <output directory>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [slug, sources] of CARDS) {
    const panels = sources.map((source) => {
      const bytes = readFileSync(path.join(APP, source.file));
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (digest !== source.sha256) {
        throw new Error(`${source.file} changed (sha256 ${digest}): measure its camera picture again before cropping its card`);
      }
      const type = source.file.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      return { src: `data:${type};base64,${bytes.toString('base64')}`, crop: source.crop };
    });
    const dataUrl = await page.evaluate(
      async ({ panels, width, height }) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        const panelWidth = width / panels.length;
        for (const [index, { src, crop }] of panels.entries()) {
          const image = new Image();
          image.src = src;
          await image.decode();
          context.drawImage(image, crop.x, crop.y, crop.width, crop.height, index * panelWidth, 0, panelWidth, height);
        }
        return canvas.toDataURL('image/jpeg', 0.86);
      },
      { panels, width: WIDTH, height: HEIGHT },
    );
    const file = path.join(out, `${slug}-card.jpg`);
    writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
    console.log(`${file}: ${WIDTH} by ${HEIGHT}, from ${sources.map((source) => source.file).join(', ')}`);
  }
} finally {
  await browser.close();
}
