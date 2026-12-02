/** @jest-environment jsdom */
/**
 * The alert moment is the first picture of the Watching run on the use pages
 *
 * The nap, pet and elderly parent pages show, before anything plays and with
 * scripts off, the still the recorder saves at the alert: the Motion meter
 * past its line with the new alert and its picture under it, in one picture.
 * Once the script has read the screen's width and look, the frame shows that
 * size's and look's still. The home page keeps the run's own poster, the
 * kitten facing the camera, and the lost pet page keeps its possible
 * sighting. Each still is a file under public/home/runs/ that runs.json
 * names, at the size of the recording it stands for.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, cleanup, render } from '@testing-library/react';
import { barredWording } from '../scripts/home-wording.cjs';
import { served } from './helpers/served-html';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/contexts/BackendStatusContext', () => ({
  useBackendStatus: () => ({
    status: { api: 'disconnected', ollama: 'disconnected' },
    isLocalOnly: true,
    retry: jest.fn(),
    config: { apiUrl: '', wsUrl: '' },
  }),
}));

const PUBLIC = path.join(__dirname, '..', 'public');
const SIZES = ['square', 'wide'] as const;
const LOOKS = ['dark', 'light'] as const;
const still = (size: string, look: string) => `/home/runs/watching-${size}-${look}-alert.webp`;
const STILLS = SIZES.flatMap((size) => LOOKS.map((look) => still(size, look)));

interface StillFile { path: string; kind: string; format: string; width: number; height: number; bytes: number }
interface Variant { video: { width: number; height: number }; alert?: { webp?: StillFile } }
interface Run { id: string; description: string; variants: Record<string, Record<string, Variant>> }
const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'home', 'runs', 'runs.json'), 'utf8')) as { runs: Run[] };
const watching = manifest.runs.find(({ id }) => id === 'watching') as Run;

type Page = (props: { params: { slug: string } }) => React.ReactElement;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const usePage = () => require('@/app/uses/[slug]/page').default as Page;
const servedPage = (slug: string) => {
  const UsePage = usePage();
  return served(renderToStaticMarkup(<UsePage params={{ slug }} />));
};

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('the recorder\'s alert stills', () => {
  it.each(SIZES.flatMap((size) => LOOKS.map((look) => [size, look] as const)))('runs.json names the %s %s still, a WebP the size of its recording, and the file is there', (size, look) => {
    const variant = watching.variants[size][look];
    const file = variant.alert?.webp;
    expect(file?.path).toBe(still(size, look).slice(1));
    expect([file?.kind, file?.format]).toEqual(['alert', 'webp']);
    expect([file?.width, file?.height]).toEqual([variant.video.width, variant.video.height]);
    expect(fs.statSync(path.join(PUBLIC, file?.path ?? 'missing')).size).toBe(file?.bytes);
  });

  it('no other run has one', () => {
    for (const run of manifest.runs.filter(({ id }) => id !== 'watching')) {
      for (const size of SIZES) for (const look of LOOKS) expect([run.id, size, look, run.variants[size][look].alert]).toEqual([run.id, size, look, undefined]);
    }
  });
});

describe.each(['baby-nap', 'pet-out', 'elderly-parent'])('the page of the use "%s"', (slug) => {
  it('serves the alert still as the Watching run\'s picture, for each size and look', () => {
    const frame = servedPage(slug).querySelector('[data-run="watching"]');
    expect(frame).not.toBeNull();
    const offered = Array.from(frame?.querySelectorAll('picture source') ?? []).map((source) => source.getAttribute('srcset'));
    expect(offered.slice().sort()).toEqual(STILLS.slice().sort());
    // Scripts off and no look chosen: the square dark still.
    expect(frame?.querySelector('picture img')?.getAttribute('src')).toBe(still('square', 'dark'));
  });

  it('says in the still\'s text what the still shows, in words the recordings may use', () => {
    const image = servedPage(slug).querySelector('[data-run="watching"] picture img');
    const alt = image?.getAttribute('alt') ?? '';
    // The Motion meter past its line, and the new alert with its picture.
    expect(alt).toMatch(/\bMotion\b[^.]*\bline\b/);
    expect(alt).toMatch(/\balert\b[^.]*\bpicture\b/);
    // The run's own sentence stays the caption under the frame.
    expect(alt).not.toBe(watching.description);
    expect(alt).not.toMatch(barredWording);
    expect(alt).not.toMatch(/\d\s?%|\bperson\b|\bpeople\b|\bbaby\b/i);
  });
});

it('the page shows the still of the screen\'s own size and look once its script has read them', async () => {
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  const setupMatchMedia = window.matchMedia;
  // A 1280 px screen in the light look.
  window.matchMedia = ((query: string) => ({
    matches: query === '(min-width: 1280px)',
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  document.documentElement.className = 'light';
  try {
    const UsePage = usePage();
    const view = render(<UsePage params={{ slug: 'pet-out' }} />);
    await act(async () => {});
    const image = view.container.querySelector('[data-run="watching"] img');
    expect(image?.getAttribute('src')).toBe(still('wide', 'light'));
    expect(view.container.querySelector('[data-run="watching"] picture')).toBeNull();
  } finally {
    window.matchMedia = setupMatchMedia;
    document.documentElement.className = '';
  }
});

it('the home page keeps the Watching run\'s own poster', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const HomePage = require('@/app/page').default as () => React.ReactElement;
  const html = renderToStaticMarkup(<HomePage />);
  expect(html).not.toMatch(/-alert\.webp/);
  expect(html).toMatch(/\/home\/runs\/watching-square-dark\.webp/);
});

it('the lost pet page keeps its possible sighting', () => {
  const frame = servedPage('lost-pet').querySelector('[data-run="lost-found"]');
  expect(frame?.querySelector('picture img')?.getAttribute('src')).toBe('/home/runs/lost-found-square-dark.webp');
  expect(frame?.innerHTML).not.toMatch(/-alert\.webp/);
});
