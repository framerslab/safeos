'use client';

/**
 * The recorded run on a use's page
 *
 * One run of the app's own page at work, recorded in CI and imported whole
 * into public/home/runs/ (the home page plays the same files). Its first
 * picture is in the served HTML, so it shows with scripts off: the still the
 * recorder saved at the run's alert where it saved one (Watching: the Motion
 * meter past its line with the new alert and its picture under it), and the
 * run's poster otherwise. The home page shows the posters. It plays by the home
 * hero's rules: muted, once a quarter of it is in view, with motion allowed
 * and no data saving; two passes, then its first picture again. Under reduced
 * motion or on a slow connection nothing plays by itself and the first press
 * on Play loops it. Its Play key stands under the frame on one row with the
 * run's caption, so it covers none of the recorded screen's words and never
 * stands alone on a row.
 *
 * @module components/uses/UseRun
 */

import { useEffect, useRef, useState } from 'react';
import { mediaPath, type HomeRun, type RunLook, type RunSize, type RunVariant } from '@/lib/home-runs';
import { RunCredit } from '@/components/home/RunCredit';
import styles from './uses.module.css';

type Intent = 'auto' | 'loop' | 'pause' | 'stop';
type Connection = EventTarget & { effectiveType?: string; saveData?: boolean };
interface Environment {
  size: RunSize;
  look: RunLook;
  reduced: boolean;
  limited: boolean;
  online: boolean;
  visible: boolean;
}

const looks = ['dark', 'light'] as const;
const offlineMessage = 'The recording needs a connection. Its picture shows the moment.';
const slowMessage = 'Press Play to load this recording.';
const failedMessage = 'This recording did not load. The words under it say what it shows.';
const PASSES = 2;
// From 1280 px the frame is about 730 px wide, wide enough for the wide
// recordings' smallest words to show at 14 px.
const WIDE = '(min-width: 1280px)';

function useEnvironment(wideAllowed: boolean) {
  const [environment, setEnvironment] = useState<Environment>();
  useEffect(() => {
    const wide = matchMedia(WIDE);
    const systemLook = matchMedia('(prefers-color-scheme: dark)');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    function read() {
      setEnvironment({
        size: wideAllowed && wide.matches ? 'wide' : 'square',
        look: root.classList.contains('light') ? 'light' : root.classList.contains('dark') || systemLook.matches ? 'dark' : 'light',
        reduced: reduce.matches || root.classList.contains('reduce-motion'),
        limited: Boolean(connection?.saveData || /^(?:slow-)?2g$/.test(connection?.effectiveType ?? '')),
        online: navigator.onLine,
        visible: !document.hidden,
      });
    }
    const lookWatch = new MutationObserver(read);
    lookWatch.observe(root, { attributes: true, attributeFilter: ['class'] });
    for (const query of [wide, systemLook, reduce]) query.addEventListener('change', read);
    connection?.addEventListener('change', read);
    document.addEventListener('visibilitychange', read);
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    read();
    return () => {
      lookWatch.disconnect();
      for (const query of [wide, systemLook, reduce]) query.removeEventListener('change', read);
      connection?.removeEventListener('change', read);
      document.removeEventListener('visibilitychange', read);
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, [wideAllowed]);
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

/** A variant's first picture: its alert still where the recorder saved one, its poster otherwise. */
function still(variant: RunVariant) {
  return variant.alert?.webp ?? variant.poster.webp;
}

// Only focus the browser shows a ring for (keyboard focus) holds playback,
// so a tap on Pause pauses.
function keyboardFocus(target: EventTarget) {
  try {
    return target instanceof Element && target.matches(':focus-visible');
  } catch {
    return true;
  }
}

interface UseRunProps {
  run: HomeRun;
  /** False keeps the square crop at every width (Lost and Found's two photos stay large). */
  wide?: boolean;
}

export function UseRun({ run, wide = true }: UseRunProps) {
  const environment = useEnvironment(wide);
  const [inView, setInView] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [intent, setIntent] = useState<Intent>('auto');
  const [explicit, setExplicit] = useState(false);
  const [attached, setAttached] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [triedOffline, setTriedOffline] = useState(false);
  const region = useRef<HTMLElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const passes = useRef(0);

  const variant = environment && run.variants[environment.size][environment.look];
  const videoUrl = variant && mediaPath(variant.video);
  const allowed = Boolean(environment?.online && environment.visible && inView && (intent === 'loop'
    || (intent === 'auto' && (explicit || (!environment.reduced && !environment.limited && !hover && !focus)))));
  const active = allowed && !failed;
  const descriptionId = `use-run-description-${run.id}`;

  useEffect(() => {
    if (!hover && !focus) setExplicit(false);
  }, [hover, focus]);

  useEffect(() => {
    const box = region.current;
    if (!box) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.25), { threshold: 0.25 });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // A new size or look starts its own file from the poster, with its own two passes.
  useEffect(() => {
    passes.current = 0;
    setAttached(false);
    setPlaying(false);
    setFailed(false);
  }, [videoUrl]);

  useEffect(() => {
    if (active && videoUrl) setAttached(true);
  }, [active, videoUrl]);

  // A new source stops what played, so a new size or look is asked to play its
  // own file; a play the earlier source asked for counts no more.
  useEffect(() => {
    const element = movie.current;
    if (!element || !attached) return;
    if (!active) {
      element.pause();
      return;
    }
    let current = true;
    void element.play().catch(() => {
      if (!current) return;
      if (element.error) setFailed(true);
      else {
        setIntent('pause');
        setExplicit(false);
      }
    });
    return () => {
      current = false;
    };
  }, [active, attached, videoUrl]);

  function ended() {
    if (intent !== 'auto') return;
    passes.current += 1;
    const element = movie.current;
    if (passes.current < PASSES && element) {
      element.currentTime = 0;
      // A pass that ends after a pause (out of view, hovered or focused)
      // waits: the play effect starts the next pass once it may play again.
      if (active) void element.play().catch(() => undefined);
      return;
    }
    // Two passes, then the poster, and Play starts it again.
    setAttached(false);
    setPlaying(false);
    setExplicit(false);
    setIntent('stop');
  }

  function toggle() {
    if (!environment?.online) {
      setTriedOffline(true);
      return;
    }
    if (active) {
      setIntent('pause');
      setExplicit(false);
      return;
    }
    if (intent === 'stop') passes.current = 0;
    if (failed) {
      // A media element keeps its error until its source is loaded again.
      setAttached(false);
      setPlaying(false);
      setFailed(false);
    }
    setTriedOffline(false);
    setIntent(environment.limited || environment.reduced ? 'loop' : 'auto');
    setExplicit(true);
  }

  const status = triedOffline && environment?.online === false ? offlineMessage
    : failed ? failedMessage : environment?.limited && intent !== 'loop' ? slowMessage : '';
  const poster = environment && still(run.variants[environment.size][environment.look]);
  const fallback = still(run.variants.square.dark);
  // The alert still says what it shows; the run's sentence stays the caption.
  const posterText = (file: typeof fallback) => (file.kind === 'alert' && run.alertDescription) || run.description;

  return (
    <section
      className={styles.run}
      ref={region}
      aria-label="Recorded run of SafeOS Guardian"
      data-run={run.id}
      data-wide={wide || undefined}
      data-paused={intent === 'pause' || intent === 'stop' || undefined}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHover(true);
      }}
      onPointerLeave={() => setHover(false)}
      onFocusCapture={(event) => {
        if (keyboardFocus(event.target)) setFocus(true);
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      }}
    >
      <div className={styles.frame} data-loading={(active && !playing) || undefined}>
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={mediaPath(poster)} className={styles.poster} src={mediaPath(poster)} width={poster.width} height={poster.height}
            alt={posterText(poster)} hidden={playing} />
        ) : (
          <picture className={styles.poster}>
            {(wide ? (['wide', 'square'] as const) : (['square'] as const)).flatMap((size) =>
              looks.map((look) => {
                const file = still(run.variants[size][look]);
                const media = (size === 'wide' ? WIDE + ' and ' : wide ? '(width < 1280px) and ' : '')
                  + `(prefers-color-scheme: ${look})`;
                return <source key={size + look} srcSet={mediaPath(file)} media={media} type="image/webp" />;
              }))}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaPath(fallback)} width={fallback.width} height={fallback.height} alt={posterText(fallback)} />
          </picture>
        )}
        <video ref={movie} muted playsInline preload="none" aria-label={run.description} aria-describedby={descriptionId}
          hidden={!playing} src={attached ? videoUrl : undefined} loop={intent === 'loop'}
          onPlaying={() => setPlaying(true)}
          onEnded={ended}
          onError={() => {
            // A file that fails, even after it has played, gives the frame back to its poster.
            if (!attached) return;
            setFailed(true);
            setPlaying(false);
          }}
        />
        {failed && !playing && <Trouble />}
        <span className="corner-ticks" aria-hidden="true"><i /><i /><i /><i /></span>
      </div>
      <div className={styles.foot}>
        <button type="button" className={styles.play} disabled={!environment} onClick={toggle}
          aria-label={active ? 'Pause the recording' : 'Play the recording'}>
          {active ? 'Pause' : 'Play'}
        </button>
        <div className={`home-run__caption ${styles.footCaption}`}>{run.description}</div>
      </div>
      <RunCredit clip={run.clip} />
      <div className="home-run__status" role="status">
        {status && (
          <>
            {failed && <Trouble />}
            <span>{status}</span>
          </>
        )}
      </div>
      <ol id={descriptionId} hidden>
        {run.longDescription.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ol>
    </section>
  );
}

export default UseRun;
