import { HOME_RUN_SIZE, mediaPath, type HomeRun } from './home-runs';

const looks = ['dark', 'light'] as const;

/** The first player's poster in each look, as its frame paints it before the player starts. */
export function homeRunPreloads(run: HomeRun) {
  return looks.map((look) => ({
    look, media: '(prefers-color-scheme: ' + look + ')',
    href: mediaPath(run.variants[HOME_RUN_SIZE][look].poster.webp),
  }));
}

export function homeRunPreloadScript(run: HomeRun) {
  const entries = homeRunPreloads(run);
  const urls = JSON.stringify(Object.fromEntries(entries.map(({ look, href }) => [look, href])))
    .replace(/</g, '\\u003c');
  return "(function(){try{var root=document.documentElement;var look=root.classList.contains('light')?'light':"
    + "root.classList.contains('dark')||matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';"
    + "var link=document.createElement('link');link.setAttribute('rel','preload');link.setAttribute('as','image');link.setAttribute('type','image/webp');"
    + "link.setAttribute('href'," + urls + "[look]);link.setAttribute('fetchpriority','high');document.head.appendChild(link);root.dataset.homePoster='true'}catch(e){}})();";
}
