'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { HOME_RUN_SIZE, homeRuns, mediaPath, runAlt, type HomeRun, type RunId, type RunLook } from '@/lib/home-runs';
import { startHref } from '@/lib/app-routes';
import { RunCredit } from './RunCredit';

type Intent = 'auto' | 'play' | 'pause' | 'ended';
type Connection = EventTarget & { effectiveType?: string; saveData?: boolean };
type Environment = { look: RunLook; reduced: boolean; limited: boolean; online: boolean; visible: boolean };
/** Where a player shows: on a phone alone (one frame with every run), or from 768 px beside the other. */
type Place = 'phone' | 'wide';

const looks = ['dark', 'light'] as const;
const offlineMessage = 'This recording needs a connection. Its picture shows the moment it records.';
const slowMessage = 'Press Play to load this recording.';
const failedMessage = 'This recording did not load. The words under it say what it shows.';

// Each run's start call, at the end of its caption. Each opens the dashboard, the
// app's hub, with the way named: its Start watching then uses that way and,
// on a device whose setup is not done, asks for the camera there.
const calls: Partial<Record<RunId, { href: string; words: string }>> = {
  'lost-found': { href: startHref('lost-found'), words: 'Watch for your lost pet' },
  animals: { href: startHref('wildlife'), words: 'Watch for animals' },
  watching: { href: startHref('monitor'), words: 'Start watching' },
};

// The limit beside a run's claim, after its caption: Lost and Found compares
// colours, so it does best where the camera sees them.
const notes: Partial<Record<RunId, string>> = {
  'lost-found': 'It works best in daylight.',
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

function Arrow({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d={back ? 'M15 5 8 12l7 7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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

const posterVariables = (run: HomeRun) => Object.fromEntries(looks.map((look) => [
  '--run-' + look, 'url("' + mediaPath(run.variants[HOME_RUN_SIZE][look].poster.webp) + '")',
])) as CSSProperties;

interface PlayerProps {
  runs: HomeRun[];
  place: Place;
  environment?: Environment;
}

// One player: the recording, square, in its corner ticks; under it one row with
// its Play or Pause key, then its step keys (a run's title where it plays one
// run), with Previous run and Next run beside them while the keys cannot all
// stand whole; then the caption of the run on screen with its call; then the
// status line. A player of two or more runs plays them in turn, once, and then
// offers Play again.
function RunPlayer({ runs, place, environment }: PlayerProps) {
  const [inView, setInView] = useState(false);
  const [intent, setIntent] = useState<Intent>('auto');
  const [current, setCurrent] = useState(0);
  const [attached, setAttached] = useState<string>();
  const [frame, setFrame] = useState<string>();
  const [error, setError] = useState<string>();
  const [posterError, setPosterError] = useState<string>();
  const [posterReady, setPosterReady] = useState<string>();
  const [playTriedOffline, setPlayTriedOffline] = useState(false);
  const [crowded, setCrowded] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const run = runs[current];
  const stepped = runs.length > 1;
  const call = calls[run.id];
  const prefix = 'home-run-' + place + '-';
  const titleId = prefix + 'title-' + run.id;
  const descriptionId = prefix + 'description-' + run.id;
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

  // The arrows show only while the step keys cannot all stand whole beside the Play key.
  useLayoutEffect(() => {
    const element = strip.current;
    if (!element) return;
    const measure = () => setCrowded(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const key of Array.from(element.children)) observer.observe(key);
    return () => observer.disconnect();
  }, [runs.length]);

  // The key of the run on screen stays in view in its row.
  useEffect(() => {
    const element = strip.current;
    const key = element?.children[current] as HTMLElement | undefined;
    if (!element || !key || !crowded) return;
    const left = key.offsetLeft - element.offsetLeft;
    const right = left + key.offsetWidth;
    const target = left < element.scrollLeft ? left : right > element.scrollLeft + element.clientWidth
      ? right - element.clientWidth : element.scrollLeft;
    if (target !== element.scrollLeft) {
      element.scrollTo({ left: target, behavior: environment?.reduced ? 'auto' : 'smooth' });
    }
  }, [current, crowded, environment?.reduced]);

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

  function choose(index: number) {
    if (index === current || index < 0 || index >= runs.length) return;
    if (intent === 'ended') setIntent('pause');
    setCurrent(index);
  }

  // A player of several runs moves to the next when one ends; after the last it
  // rests on the first run's picture and offers Play again.
  function ended() {
    if (current < runs.length - 1) {
      setCurrent(current + 1);
      return;
    }
    setIntent('ended');
    setCurrent(0);
  }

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
  const keyWords = playing ? 'Pause' : intent === 'ended' ? 'Play again' : 'Play';
  return (
    <div className="home-run" role="group" aria-labelledby={titleId} data-player={run.id} data-place={place}
      data-runs={runs.map(({ id }) => id).join(' ')} ref={box}
      data-paused={intent === 'pause' || intent === 'ended' || environment?.visible === false || undefined}>
      <div className="home-run__frame" style={posterVariables(run)} data-enhanced={Boolean(environment)}
        data-offline={environment?.online === false || undefined} data-loading={starting || undefined}>
        <div className="home-run__screen">
          {!environment && <div role="img" aria-label={alt} className="home-run__first-poster" />}
          {poster && (
            <picture className="home-run__poster" key={posterKey} hidden={showFrame || posterFailed}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={posterKey} width={poster.webp.width} height={poster.webp.height} alt={alt}
                onLoad={() => setPosterReady(posterKey)} onError={() => setPosterError(posterKey)} />
            </picture>
          )}
          <video key={videoUrl ?? 'initial'} ref={movie} muted playsInline loop={!stepped} preload="none"
            aria-label={alt} aria-describedby={descriptionId} hidden={!showFrame}
            src={shownMovie ? videoUrl : undefined}
            onPlaying={() => setFrame(videoUrl)}
            onEnded={stepped ? ended : undefined}
            onError={() => { if (shownMovie) setError(videoUrl); }}
          />
          {posterFailed && !showFrame && <Trouble />}
        </div>
        <span className="corner-ticks" aria-hidden="true"><i /><i /><i /><i /></span>
      </div>
      <div className="home-run__row">
        <button type="button" className="home-run__toggle" disabled={!environment} onClick={toggle}
          aria-label={keyWords === 'Play again' ? 'Play again: ' + runs[0].key : keyWords + ' ' + title}>
          {keyWords}
        </button>
        <div className="home-run__steps" ref={strip} {...(stepped ? { role: 'group', 'aria-label': 'Recorded runs' } : {})}>
          {stepped ? runs.map((entry, index) => (
            <button key={entry.id} type="button" className="home-run__step" aria-pressed={index === current}
              id={index === current ? titleId : undefined} onClick={() => choose(index)}>
              {entry.key}
            </button>
          )) : (
            <p className="home-run__step home-run__title" id={titleId}>{title}</p>
          )}
        </div>
        {stepped && crowded && (
          <div className="home-run__arrows">
            <button type="button" className="home-run__arrow" aria-label="Previous run" disabled={current === 0}
              onClick={() => choose(current - 1)}><Arrow back /></button>
            <button type="button" className="home-run__arrow" aria-label="Next run" disabled={current === runs.length - 1}
              onClick={() => choose(current + 1)}><Arrow /></button>
          </div>
        )}
      </div>
      <p className="home-run__caption">
        <span data-run-caption>{run.description}</span>
        {notes[run.id] && <>{' '}<span data-run-note>{notes[run.id]}</span></>}
        {call && <>{' '}<Link href={call.href} className="home-run__call">{call.words}</Link></>}
      </p>
      <RunCredit clip={run.clip} />
      <div className="home-run__status" role="status">
        {status && <>{failed && <Trouble />}<span>{status}</span></>}
      </div>
      <ol id={descriptionId} hidden>
        {run.longDescription.map((sentence) => <li key={sentence}>{sentence}</li>)}
      </ol>
      {runs.map((entry) => (
        <template key={entry.id} data-run-poster={entry.id} dangerouslySetInnerHTML={{ __html: posterTemplate(entry) }} />
      ))}
    </div>
  );
}

// The home's three runs. On a phone one frame plays them all, Lost and Found
// first, with a step key each. From 768 px two frames stand side by side:
// Lost and Found on the left, and on the right Animals then Watching, with
// their own step keys. Each frame has its own key and plays by itself.
export function HomeRuns({ runs }: { runs: HomeRun[] }) {
  const environment = useRunEnvironment();
  const home = homeRuns(runs);
  const [first, ...rest] = home;
  return (
    <section className="home-runs" aria-label="Recorded runs of SafeOS Guardian">
      <div className="home-runs__pair">
        <RunPlayer runs={home} place="phone" environment={environment} />
        <RunPlayer runs={[first]} place="wide" environment={environment} />
        <RunPlayer runs={rest} place="wide" environment={environment} />
      </div>
    </section>
  );
}
