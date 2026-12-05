/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const APP_ROOT = path.resolve(__dirname, '..');

// Runs the real postbuild step against a small static export.
function generate(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'safeos-export-'));
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), body);
  }
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  fs.copyFileSync(path.join(APP_ROOT, 'public', 'sw.js'), path.join(root, 'public', 'sw.js'));
  execFileSync(process.execPath, [path.join(APP_ROOT, 'scripts', 'generate-offline-manifest.mjs')], { cwd: root, stdio: 'pipe' });
  const worker = fs.readFileSync(path.join(root, 'out', 'sw.js'), 'utf8');
  const match = worker.match(/^self\.__SAFEOS_PRECACHE = (.*);$/m);
  fs.rmSync(root, { recursive: true, force: true });
  return JSON.parse(match![1]) as { version: string; urls: string[]; posters: string[] };
}

it('installs the images the exported pages and notifications show', () => {
  const { urls } = generate({
    'out/index.html': '<img src="/logo.svg"><img src="/diagrams/how-it-works.svg">',
    'out/_next/static/chunks/main.js': '',
    'out/logo.svg': '<svg/>',
    'out/favicon.svg': '<svg/>',
    'out/favicon-32x32.png': 'png',
    'out/diagrams/how-it-works.svg': '<svg/>',
    'out/logos/react.svg': '<svg/>',
    'out/icons/icon-192.png': 'png',
    'out/sw.js': '',
  });
  expect(urls).toEqual(expect.arrayContaining([
    '/', '/_next/static/chunks/main.js', '/logo.svg', '/favicon.svg', '/favicon-32x32.png',
    '/diagrams/how-it-works.svg', '/logos/react.svg', '/icons/icon-192.png',
  ]));
  expect(urls).not.toContain('/sw.js');
});

it('leaves the brand files out, since no page shows them', () => {
  const { urls } = generate({
    'out/index.html': '<img src="/logo.svg">',
    'out/_next/static/chunks/main.js': '',
    'out/logo.svg': '<svg/>',
    'out/favicon.ico': 'ico',
    'out/icons/icon-192.png': 'png',
    'out/sw.js': '',
    'out/brand/safeos-mark-1024.png': 'png',
  });
  expect(urls).toEqual(expect.arrayContaining(['/logo.svg', '/favicon.ico', '/icons/icon-192.png']));
  expect(urls).not.toContain('/brand/safeos-mark-1024.png');
});

it('leaves the Lost and Found example out until a page shows it', () => {
  const { urls } = generate({
    'out/index.html': '<img src="/logo.svg"><img src="/diagrams/how-it-works.svg">',
    'out/_next/static/chunks/main.js': '',
    'out/logo.svg': '<svg/>',
    'out/favicon.svg': '<svg/>',
    'out/favicon-32x32.png': 'png',
    'out/diagrams/how-it-works.svg': '<svg/>',
    'out/logos/react.svg': '<svg/>',
    'out/icons/icon-192.png': 'png',
    'out/sw.js': '',
    'out/home/lost-found/photo-1.jpg': 'jpg',
  });
  expect(urls).toContain('/logo.svg');
  expect(urls).not.toContain('/home/lost-found/photo-1.jpg');
});

it('assigns different cache versions to distinct exported file contents', () => {
  const shared = { 'out/_next/static/chunks/main.js': '' };
  const first = generate({ ...shared, 'out/index.html': '<html/>index.txt', 'out/index.txt': '' });
  const second = generate({ ...shared, 'out/index.html': '<html/>', 'out/index.txt': 'index.txt' });
  expect(first.urls).toEqual(second.urls);
  expect(first.version).not.toBe(second.version);
});


it('keeps both square WebP looks and Watching\'s square alert stills as optional offline pictures and excludes other home media', () => {
  const files: Record<string, string> = {
    'out/index.html': '<main></main>',
    'out/_next/static/chunks/main.js': '',
    'out/home/sample-clip.mp4': 'source',
    'out/home/capture-phone-light.webp': 'retired capture',
    'out/home/capture-phone-dark.png': 'retired copy',
    'out/home/card.jpg': 'sharing',
    'out/screenshots/dashboard.png': 'install',
    'out/screenshots/monitoring.png': 'install',
  };
  const square = [];
  for (const id of ['lost-found', 'watching']) {
    for (const look of ['dark', 'light']) {
      square.push('/home/runs/' + id + '-square-' + look + '.webp');
      for (const size of ['square', 'wide']) {
        for (const kind of ['mp4', 'webp', 'avif']) {
          files['out/home/runs/' + id + '-' + size + '-' + look + '.' + kind] = kind;
        }
      }
    }
  }
  // The use pages show Watching's alert still first, so offline they need it as the home needs its posters.
  for (const look of ['dark', 'light']) {
    square.push('/home/runs/watching-square-' + look + '-alert.webp');
    for (const size of ['square', 'wide']) files['out/home/runs/watching-' + size + '-' + look + '-alert.webp'] = 'still';
  }
  const { urls, posters } = generate(files);
  expect(posters).toEqual(square.sort());
  expect(urls.filter((url) => /^\/(?:home\/(?:runs|capture-|card|sample-clip)|screenshots\/)/.test(url))).toEqual([]);
});

it('changes the cache version when an optional square poster changes', () => {
  const shared = { 'out/index.html': '<html/>', 'out/_next/static/chunks/main.js': '' };
  const file = 'out/home/runs/watching-square-light.webp';
  const first = generate({ ...shared, [file]: 'first' });
  const second = generate({ ...shared, [file]: 'second' });
  expect(first.urls).toEqual(second.urls);
  expect(first.posters).toEqual(second.posters);
  expect(first.version).not.toBe(second.version);
});
