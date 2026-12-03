'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { HOME_RUN_SIZE, mediaPath, runAlt, type HomeRun, type RunId, type RunLook } from '@/lib/home-runs';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import { startHref } from '@/lib/app-routes';
import { Num } from '@/components/visitor/Num';

type Intent = 'auto' | 'play' | 'pause';
type Connection = EventTarget & { effectiveType?: string; saveData?: boolean };
type Environment = { look: RunLook; reduced: boolean; limited: boolean; online: boolean; visible: boolean };

const looks = ['dark', 'light'] as const;
const offlineMessage = 'This recording needs a connection. Its picture shows the moment it records.';
const slowMessage = 'Press Play example to load this recording.';
const failedMessage = 'This recording did not load. Its picture shows the moment it records.';

// Each run's start call, under its own player. Each opens the dashboard, the
// app's hub, with the way named: its Start watching then uses that way and,
// on a device whose setup is not done, asks for the camera there.
const calls: Partial<Record<RunId, { href: string; words: string }>> = {
  'lost-found': { href: startHref('lost-found'), words: 'Watch for your lost pet' },
  watching: { href: startHref('monitor'), words: 'Start watching' },
};

function useRunEnvironment() {
  const [environment, setEnvironment] = useState<Environment>();
  useEffect(() => {
    const systemLook = matchMedia('(prefers-color-scheme: dark)');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    function read() {
      setEnvironment({
        look: root.classList.contains('light') ? 'light' : root.classList.contains('dark') || systemLook.matches ? 'dark' : 'light',
        reduced: reduce.matches || root.classList.contains('reduce-motion'),
        limited: Boolean(connection?.saveData || /^(?:slow-)?2g$/.test(connection?.effectiveType ?? '')),
        online: navigator.onLine,
        visible: !document.hidden,
      });
    }
    const look = new MutationObserver(read);
    look.observe(root, { attributes: true, attributeFilter: ['class'] });
    for (const query of [systemLook, reduce]) query.addEventListener('change', read);
    connection?.addEventListener('change', read);
    document.addEventListener('visibilitychange', read);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    read();
    return () => {
      look.disconnect();
      for (const query of [systemLook, reduce]) query.removeEventListener('change', read);
      connection?.removeEventListener('change', read);
      document.removeEventListener('visibilitychange', read);
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  return environment;
}

function Trouble() {
  return (
    <div className="home-run__problem" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" focusable="false">
        <path d="M12 3 22 20H2L12 3Zm0 7v4.5m0 2.7v.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 200 12" preserveAspectRatio="none" className="home-run__broken" focusable="false">
        <path d="M0 6H84m32 0h84" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

const attribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function posterTemplate(entry: HomeRun) {
  // The parser gives a template's contents their own document fragment.
  // Keep it inert and opaque to hydration while the player uses the record.
  const sources = looks.flatMap((look) => {
    const files = entry.variants[HOME_RUN_SIZE][look].poster;
    const media = '(prefers-color-scheme: ' + look + ')';
    return Object.values(files).reverse().map((file) =>
      '<source srcset="' + attribute(mediaPath(file)) + '" media="' + attribute(media)
      + '" type="image/' + file.format + '" width="' + file.width + '" height="' + file.height + '">');
  });
  const fallback = entry.variants[HOME_RUN_SIZE].dark.poster.webp;
  return '<picture>' + sources.join('') + '<img src="' + attribute(mediaPath(fallback)) + '" alt="'
    + attribute(runAlt(entry)) + '" width="' + fallback.width + '" height="' + fallback.height + '"></picture>';
}

// One run's player: its own Play example or Pause key at the top of its frame, then
// its poster and its muted looping video under the key, then its title with
// its call, then its caption. Every corner of both recordings holds words in
// some frame, so the key stands above the recording and covers none of it.
function RunPlayer({ run, environment }: { run: HomeRun; environment?: Environment }) {
  const [inView, setInView] = useState(false);
  const [intent, setIntent] = useState<Intent>('auto');
  const [attached, setAttached] = useState<string>();
  const [frame, setFrame] = useState<string>();
  const [error, setError] = useState<string>();
  const [posterError, setPosterError] = useState<string>();
  const [posterReady, setPosterReady] = useState<string>();
  const [playTriedOffline, setPlayTriedOffline] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const call = calls[run.id];
  const titleId = 'home-run-title-' + run.id;
  const descriptionId = 'home-run-description-' + run.id;
  const firstPoster = Object.fromEntries(looks.map((look) => [
    '--run-' + look, 'url("' + mediaPath(run.variants[HOME_RUN_SIZE][look].poster.webp) + '")',
  ])) as CSSProperties;
  const variant = environment && run.variants[HOME_RUN_SIZE][environment.look];
  const poster = variant?.poster;
  const videoUrl = variant && mediaPath(variant.video);
  const posterKey = poster && mediaPath(poster.webp);
  const shownMovie = videoUrl && attached === videoUrl;
  const failed = Boolean(videoUrl && error === videoUrl);
  const showFrame = Boolean(shownMovie && frame === videoUrl && !failed);
  const posterFailed = Boolean(posterKey && posterError === posterKey);
  // A run plays by itself once it is in view, unless the visitor asked for
  // reduced motion or saves data; then it shows its poster until Play.
  const allowed = Boolean(environment?.online && environment.visible && inView && (intent === 'play'
    || (intent === 'auto' && !environment.reduced && !environment.limited)));
  const starting = allowed && !failed && !showFrame;
  // The key follows the video: a run held by the viewport or a hidden page
  // offers Play example, and one press plays it. Its name holds the key's
  // words whole, then the example it plays ("Play example: Watching").
  const playing = allowed && !failed;
  const title = run.key;
  const alt = runAlt(run);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    // isIntersecting is true for any overlap; the threshold only times the call.
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.25), { threshold: 0.25 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = movie.current;
    setAttached(undefined);
    setFrame(undefined);
    setError(undefined);
    return () => {
      if (element?.hasAttribute('src')) {
        element.removeAttribute('src');
        element.load();
      }
    };
  }, [videoUrl]);

  // The video is attached once its poster has loaded (or failed), so the
  // poster paints first.
  useEffect(() => {
    if (allowed && videoUrl && !failed && (posterReady === posterKey || posterFailed)) setAttached(videoUrl);
  }, [allowed, videoUrl, posterKey, posterReady, posterFailed, failed]);

  useEffect(() => {
    const element = movie.current;
    if (!element || !shownMovie) return;
    if (!allowed || failed) {
      element.pause();
      return;
    }
    let current = true;
    void element.play().catch(() => {
      if (current) {
        if (element.error) setError(videoUrl);
        else setIntent('pause');
      }
    });
    return () => { current = false; };
  }, [allowed, failed, shownMovie, videoUrl]);

  function toggle() {
    if (!environment?.online) {
      setPlayTriedOffline(true);
      return;
    }
    if (playing) {
      setIntent('pause');
      return;
    }
    if (failed) {
      // A media element keeps its error until its source is loaded again, so
      // the source is detached and attached anew.
      setAttached(undefined);
      setFrame(undefined);
    }
    setError(undefined);
    setPlayTriedOffline(false);
    setIntent('play');
  }

  const status = playTriedOffline && environment?.online === false ? offlineMessage
    : failed ? failedMessage : environment?.limited && intent !== 'play' ? slowMessage : '';
  return (
    <div className="home-run" role="group" aria-labelledby={titleId} data-player={run.id} ref={box}
      data-paused={intent === 'pause' || environment?.visible === false || undefined}>
      <div className="home-run__frame" style={firstPoster} data-enhanced={Boolean(environment)}
        data-offline={environment?.online === false || undefined} data-loading={starting || undefined}>
        <button type="button" className="home-run__toggle" disabled={!environment} onClick={toggle}
          aria-label={playing ? 'Pause ' + title : 'Play example: ' + title}>
          {playing ? 'Pause' : 'Play example'}
        </button>
        <div className="home-run__screen">
          {!environment && <div role="img" aria-label={alt} className="home-run__first-poster" />}
          {poster && (
            <picture className="home-run__poster" key={posterKey} hidden={showFrame || posterFailed}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={posterKey} width={poster.webp.width} height={poster.webp.height} alt={alt}
                onLoad={() => setPosterReady(posterKey)} onError={() => setPosterError(posterKey)} />
            </picture>
          )}
          <video key={videoUrl ?? 'initial'} ref={movie} muted playsInline loop preload="none"
            aria-label={alt} aria-describedby={descriptionId} hidden={!showFrame}
            src={shownMovie ? videoUrl : undefined}
            onPlaying={() => setFrame(videoUrl)}
            onError={() => { if (shownMovie) setError(videoUrl); }}
          />
          {posterFailed && !showFrame && <Trouble />}
        </div>
        <span className="corner-ticks" aria-hidden="true"><i /><i /><i /><i /></span>
      </div>
      <div className="home-run__head">
        <p className="home-run__title" id={titleId}>{title}</p>
        {call && <Link href={call.href} className="home-run__call">{call.words}</Link>}
      </div>
      <p className="home-run__caption" data-run-caption>{run.description}</p>
      <div className="home-run__status" role="status">
        {status && <>{failed && <Trouble />}<span>{status}</span></>}
      </div>
      <ol id={descriptionId} hidden>
        {run.longDescription.map((sentence) => <li key={sentence}>{sentence}</li>)}
      </ol>
      <template data-run-poster={run.id} dangerouslySetInnerHTML={{ __html: posterTemplate(run) }} />
    </div>
  );
}

// Both runs at once, in the manifest's order: Lost and Found, then Watching.
// From 768 px they stand side by side; under it they stack. Each has its own
// key and plays by itself, and the line on People and Wildlife sits once
// under both.
export function HomeRuns({ runs }: { runs: HomeRun[] }) {
  const environment = useRunEnvironment();
  return (
    <section className="home-runs" aria-label="Recorded runs of SafeOS Guardian">
      <div className="home-runs__pair">
        {runs.map((run) => <RunPlayer key={run.id} run={run} environment={environment} />)}
      </div>
      <p className="home-run__people" data-run-note>
        To get an alert when a person or one of <Num>{COCO_ANIMAL_CLASSES.length}</Num> kinds of animal comes into view,{' '}
        <Link href={startHref('security')}>set up People</Link> or <Link href={startHref('wildlife')}>Wildlife</Link>.
      </p>
    </section>
  );
}
