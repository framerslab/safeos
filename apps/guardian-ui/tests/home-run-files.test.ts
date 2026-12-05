/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { HomeRunManifest, RunVariant } from '@/lib/home-runs';

const app = path.join(__dirname, '..');
const publicDir = path.join(app, 'public');
const bundle = 'home/runs';
const record = bundle + '/runs.json';
const photos = 'home/lost-found/photos.json';
const verify = (directory: string) => spawnSync(
  process.execPath,
  [path.join(app, 'scripts', 'home-run-inputs.mjs'), '--verify-files', directory],
  { encoding: 'utf8' }
);

type FileManifest = HomeRunManifest & { clips: Array<{ path: string }> };

it('holds the home page\'s three runs in its order, then the feeding station\'s, with no file of another run beside them', () => {
  const manifest: FileManifest = JSON.parse(fs.readFileSync(path.join(publicDir, record), 'utf8'));
  expect(manifest.runs.map(({ id }) => id)).toEqual(['lost-found', 'animals', 'watching', 'feeding-station']);
  const media = fs.readdirSync(path.join(publicDir, bundle)).filter((file) => /\.(?:mp4|webp|avif)$/.test(file) && !file.startsWith('garden.'));
  // Each run's videos and posters, and Watching's alert stills.
  const named = /^(?:(?:lost-found|animals|watching|feeding-station)-(?:square|wide)-(?:dark|light)\.(?:mp4|webp|avif)|watching-(?:square|wide)-(?:dark|light)-alert\.webp)$/;
  expect(media.filter((file) => !named.test(file))).toEqual([]);
  // Every run has its video and poster in both sizes and looks, as files the site serves.
  for (const run of manifest.runs) {
    for (const size of ['square', 'wide'] as const) {
      for (const look of ['dark', 'light'] as const) {
        const { video, poster } = run.variants[size][look];
        for (const file of [video, poster.webp]) {
          const bytes = fs.readFileSync(path.join(publicDir, file.path));
          expect([file.path, bytes.length, createHash('sha256').update(bytes).digest('hex')]).toEqual([file.path, file.bytes, file.sha256]);
        }
      }
    }
  }
});

it('records each Animals run from its own clip, held to the clip\'s record with its sources and licences', () => {
  type ClipRecord = { path: string; sha256: string; credit: string; sources: Array<{ licence: string; author: string; page: string }> };
  const manifest: Omit<FileManifest, 'clips'> & { clips: ClipRecord[] }
    = JSON.parse(fs.readFileSync(path.join(publicDir, record), 'utf8'));
  for (const [id, clip, kinds] of [
    ['animals', 'home/animals-clip.mp4', ['Bird', 'Cat']],
    ['feeding-station', 'home/feeding-station-clip.mp4', ['Cat']],
  ] as const) {
    const run = manifest.runs.find((entry) => entry.id === id)!;
    expect(run.clip).toBe(clip);
    expect(run.route).toBe('/wildlife/');
    expect([...(run.named ?? [])].sort()).toEqual(kinds);
    const entry = manifest.clips.find(({ path: file }) => file === clip)!;
    const own = JSON.parse(fs.readFileSync(path.join(publicDir, clip.replace(/\.mp4$/, '.json')), 'utf8'));
    expect(entry.sha256).toBe(own.sha256);
    expect(entry.credit).toBe(own.credit.long);
    expect(entry.sources.map(({ licence }) => licence).every((licence) => ['CC BY 4.0', 'CC BY', 'Public domain'].includes(licence))).toBe(true);
    expect(entry.sources.every(({ author, page }) => author
      && /^https:\/\/(?:commons\.wikimedia\.org\/wiki\/File:|www\.youtube\.com\/watch\?v=)/.test(page))).toBe(true);
  }
});

function changed(mutate: (manifest: FileManifest, directory: string) => void) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'safeos-runs-'));
  try {
    const manifest: FileManifest = JSON.parse(fs.readFileSync(path.join(publicDir, record), 'utf8'));
    fs.cpSync(path.join(publicDir, bundle), path.join(directory, bundle), { recursive: true });
    for (const { path: clip } of manifest.clips) {
      if (!clip.startsWith(bundle + '/')) {
        fs.copyFileSync(path.join(publicDir, clip), path.join(directory, clip));
      }
    }
    // Lost and Found, the first run, is checked against its photos' record.
    fs.mkdirSync(path.join(directory, path.dirname(photos)), { recursive: true });
    fs.copyFileSync(path.join(publicDir, photos), path.join(directory, photos));
    mutate(manifest, directory);
    fs.writeFileSync(path.join(directory, record), JSON.stringify(manifest));
    return verify(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

it('holds the committed ordered runs and each transferred file to the manifest', () => {
  const result = verify(publicDir);
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
});

const cases: Array<[string, Parameters<typeof changed>[0], RegExp]> = [
  ['a changed byte', (manifest, directory) => {
    const file = path.join(directory, manifest.runs.find(({ id }) => id === 'watching')!.variants.square.dark.video.path);
    const bytes = fs.readFileSync(file);
    bytes[bytes.length - 1] ^= 1;
    fs.writeFileSync(file, bytes);
  }, /watching-square-dark\.mp4: SHA-256 differs/],
  ['a missing WebP', (manifest, directory) => {
    fs.unlinkSync(path.join(directory, manifest.runs.find(({ id }) => id === 'watching')!.variants.square.dark.poster.webp.path));
  }, /watching-square-dark\.webp/],
  ['a missing alert still', (manifest, directory) => {
    fs.unlinkSync(path.join(directory, manifest.runs.find(({ id }) => id === 'watching')!.variants.square.dark.alert!.webp.path));
  }, /watching-square-dark-alert\.webp/],
  ['an alert still on Lost and Found', (manifest) => {
    const lostFound = manifest.runs.find(({ id }) => id === 'lost-found')!;
    lostFound.variants.square.dark.alert = manifest.runs.find(({ id }) => id === 'watching')!.variants.square.dark.alert;
  }, /lost-found-square-dark: only the Watching run has an alert still/],
  ['an alert still taken before the walk', (manifest) => {
    manifest.runs.find(({ id }) => id === 'watching')!.variants.wide.light.alert!.clipAt = 22.5;
  }, /watching-wide-light: the alert still is not the moment Motion is over its line/],
  ['a duplicate ID', (manifest) => {
    manifest.runs[1].id = manifest.runs[0].id;
  }, /Duplicate run ID: ([\w-]+), \1/],
  ['Watching ahead of Lost and Found', (manifest) => {
    manifest.runs = (['watching', 'lost-found', 'animals', 'feeding-station'] as const).map((id) => manifest.runs.find((run) => run.id === id)!);
  }, /Runs are outside the published order/],
  ['an Animals run missing a kind it names', (manifest) => {
    const variant = manifest.runs.find(({ id }) => id === 'animals')!.variants.square.dark;
    variant.named = variant.named!.filter(({ kind }) => kind !== 'Bird');
  }, /animals-square-dark: the kinds named on the live picture/],
  ['a feeding station run naming a kind its clip does not hold', (manifest) => {
    const variant = manifest.runs.find(({ id }) => id === 'feeding-station')!.variants.wide.light;
    variant.visits = [...variant.visits!, 'Dog'];
  }, /feeding-station-wide-light: the kinds in the visit list/],
  ['an Animals run without its clip', (manifest) => {
    manifest.clips = manifest.clips.filter(({ path: clip }) => clip !== 'home/animals-clip.mp4');
  }, /animals: invalid clip/],
  ['a run the home does not play', (manifest) => {
    const extra = Object.assign({}, manifest.runs[1], { id: 'dashboard', key: 'Dashboard' });
    manifest.runs.push(extra as unknown as FileManifest['runs'][number]);
  }, /Runs are outside the published order/],
  ['barred words', (manifest) => {
    manifest.runs.find(({ id }) => id === 'watching')!.visibleWords.push('identified');
  }, /watching: barred wording/],
  ['empty visible words', (manifest) => {
    manifest.runs.find(({ id }) => id === 'watching')!.variants.square.dark.words = [];
  }, /watching-square-dark: missing visible words/],
  ['an over-budget wide pair', (manifest, directory) => {
    const { video, poster } = manifest.runs.find(({ id }) => id === 'watching')!.variants.wide.dark;
    const files: Array<[RunVariant['video'] | RunVariant['poster']['webp'], number]> = [
      [video, 1_200_000], [poster.webp, 120_000],
    ];
    for (const [file, length] of files) {
      const bytes = Buffer.alloc(length, 1);
      fs.writeFileSync(path.join(directory, file.path), bytes);
      file.bytes = length;
      file.sha256 = createHash('sha256').update(bytes).digest('hex');
    }
  }, /watching-wide-dark: over the combined transfer budget/],
];

it.each(cases)('rejects %s with the affected file or run', (_name, mutate, error) => {
  const result = changed(mutate);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(error);
});
