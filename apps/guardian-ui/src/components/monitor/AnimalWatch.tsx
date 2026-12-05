'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { WatchSwitch } from './WatchFor';
import { DEFAULT_ANIMAL_CONFIG, getAnimalDetector, getAnimalInfo, type AnimalDetection, type AnimalType } from '../../lib/animal-detection';
import { COCO_ANIMAL_CLASSES, COCO_TO_ANIMAL } from '../../lib/animal-kinds';
import { sortIntoVisits, takeExpired, type OpenVisits } from '../../lib/animal-visits';
import { keptFrame } from '../../lib/alert-pictures/keeper';
import { showBrowserNotification } from '../../lib/browser-notification';
import { clockTime } from '../../lib/clock-time';
import { useDetectionModel } from '../../lib/detection-model';
import { MODEL_SIZE_MB } from '../../lib/detection-model-facts';
import { listOf } from '../../lib/list-words';
import { NAMED_BOX_HOLD_MS, namedBoxes, type NamedBox } from '../../lib/named-boxes';
import { getSoundManager } from '../../lib/sound-manager';
import { getTTSManager } from '../../lib/tts-alerts';
import { WILDLIFE_INTERVAL_MS } from '../../lib/watch-numbers';
import { useAlertPicturesStore } from '../../stores/alert-pictures-store';
import { useAnimalAlertStore, type AnimalAlertSettings } from '../../stores/animal-alert-store';
import { useSettingsStore } from '../../stores/settings-store';

const KINDS = COCO_ANIMAL_CLASSES.map((name) => COCO_TO_ANIMAL[name]);
const titleOf = (kind: AnimalType) => getAnimalInfo(kind).displayName;

function sounds(kind: AnimalType, settings: AnimalAlertSettings) {
  if (settings.soundingKinds) return settings.soundingKinds.includes(kind);
  if (settings.alertMode === 'silent') return false;
  const { sizeCategory } = getAnimalInfo(kind);
  if (sizeCategory === 'large') return settings.largeAnimalAlertEnabled;
  if (sizeCategory === 'medium') return settings.mediumAnimalAlertEnabled;
  return settings.smallAnimalAlertEnabled;
}

function withKeptPicture({ frameData, ...visit }: AnimalDetection): AnimalDetection {
  const picture = keptFrame(frameData);
  return picture ? { ...visit, frameData: picture } : visit;
}

function alertForVisits(started: AnimalDetection[], settings: AnimalAlertSettings, stillWatching: () => boolean) {
  const audible = started.filter((visit) => sounds(visit.type, settings));
  if (!audible.length) return;
  const names = listOf(audible.map(({ displayName }) => displayName.toLowerCase()));
  const words = `${names[0].toUpperCase()}${names.slice(1)} at ${clockTime(audible[0].timestamp)}.`;
  const settingsNow = useSettingsStore.getState();
  const volume = settingsNow.getEffectiveVolume('low');
  if (!settingsNow.globalMute && volume > 0) {
    if (settings.alertMode === 'voice' || settings.alertMode === 'both') {
      const tts = getTTSManager();
      void tts.initialize().then(() => {
        if (stillWatching() && !useSettingsStore.getState().globalMute) tts.speak(words);
      }).catch(() => {});
    } else {
      getSoundManager().playForSeverity('low', { loop: false, volume });
    }
  }
  if (settings.browserNotifications && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    void showBrowserNotification('Animals', { body: words, icon: '/icons/icon-192.png', tag: 'wildlife-alert', silent: true });
  }
}

export function useAnimalWatch(enabled: boolean, watching: boolean, videoRef: RefObject<HTMLVideoElement | null>) {
  const model = useDetectionModel({ enabled, requiresSetup: false });
  const muted = useSettingsStore((state) => state.globalMute);
  useEffect(() => {
    if (enabled && muted) getTTSManager().stop();
  }, [enabled, muted]);
  const history = useAnimalAlertStore((state) => state.detectionHistory);
  const [visitIds, setVisitIds] = useState<ReadonlySet<string>>(() => new Set());
  const [inView, setInView] = useState<ReadonlySet<string>>(() => new Set());
  const [checks, setChecks] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [boxes, setBoxes] = useState<NamedBox[]>([]);
  const running = enabled && watching && model.status === 'ready';
  const busy = useRef(false);

  useEffect(() => {
    if (watching) {
      setVisitIds(new Set());
      setChecks(0);
    }
  }, [watching]);

  useEffect(() => {
    if (!running) return;
    let active = true;
    let source: MediaProvider | null = null;
    const visits: OpenVisits = new Map();
    const detector = getAnimalDetector();
    const watchStore = useAnimalAlertStore.getState();
    watchStore.setMonitoring(true);
    setFailed(false);
    const flush = () => {
      useAnimalAlertStore.getState().extendVisits([...visits.values()].map(({ id, lastSeen }) => ({ id, at: lastSeen })), { force: true });
      visits.clear();
      setInView(new Set());
    };
    let lastNamed = 0;
    let ready = false;
    const initialize = () => {
      ready = false;
      void detector.initialize().then(() => { ready = active; }).catch(() => {
        if (active) setFailed(true);
      });
    };
    initialize();

    const timer = window.setInterval(async () => {
      if (Date.now() - lastNamed > NAMED_BOX_HOLD_MS) setBoxes((shown) => shown.length ? [] : shown);
      const store = useAnimalAlertStore.getState();
      const expired = takeExpired(visits, Date.now());
      if (expired.length) {
        store.extendVisits(expired, { force: true });
        setInView(new Set([...visits.values()].map(({ id }) => id)));
      }
      const video = videoRef.current;
      if (!ready || busy.current || !video?.srcObject) return;
      if (source && source !== video.srcObject) {
        flush();
        setBoxes([]);
        detector.dispose();
        initialize();
        source = video.srcObject;
        return;
      }
      source = video.srcObject;
      const frameSource = source;
      detector.updateConfig({
        confidenceThreshold: store.settings.confidenceThreshold,
        motionThreshold: visits.size ? 0 : store.settings.motionThreshold,
        captureFrames: useAlertPicturesStore.getState().keep,
      });
      busy.current = true;
      try {
        const result = await detector.processFrame(video);
        if (!active || video !== videoRef.current || frameSource !== video.srcObject || !result) return;
        setChecks(1);
        if (!result.animals.length) return;
        lastNamed = Date.now();
        setBoxes(namedBoxes(
          result.animals,
          { width: video.videoWidth, height: video.videoHeight },
          { width: DEFAULT_ANIMAL_CONFIG.detectionWidth, height: DEFAULT_ANIMAL_CONFIG.detectionHeight },
        ));
        const { started, continued, ended } = sortIntoVisits(visits, result.animals);
        store.extendVisits(ended, { force: true });
        const gone = new Set(store.extendVisits(continued));
        const restarted: AnimalDetection[] = [];
        for (const [kind, visit] of visits) {
          if (!gone.has(visit.id)) continue;
          const sighting = result.animals.find(({ type }) => type === kind);
          if (!sighting) continue;
          visit.id = sighting.id;
          restarted.push(sighting);
        }
        const added = [...started, ...restarted];
        if (added.length) {
          store.addDetections(added.map(withKeptPicture));
          setVisitIds((ids) => new Set([...ids, ...added.map(({ id }) => id)]));
          setInView(new Set([...visits.values()].map(({ id }) => id)));
        }
        if (started.length) alertForVisits(started, useAnimalAlertStore.getState().settings, () => active && video === videoRef.current && frameSource === video.srcObject);
      } finally {
        busy.current = false;
      }
    }, WILDLIFE_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
      flush();
      setBoxes([]);
      watchStore.clearCurrentDetections();
      watchStore.setMonitoring(false);
      getTTSManager().stop();
      detector.dispose();
    };
  }, [running, videoRef, attempt]);

  return { model, failed: running && failed, retry: () => setAttempt(attempt + 1), inView, checks, boxes: running ? boxes : [], visits: history.filter(({ id }) => visitIds.has(id)) };
}

export function AnimalWatchOptions({ model, failed, onRetry, onDecline }: {
  model: ReturnType<typeof useDetectionModel>;
  failed: boolean;
  onRetry: () => void;
  onDecline: () => void;
}) {
  const id = useId();
  const settings = useAnimalAlertStore((state) => state.settings);
  const update = useAnimalAlertStore((state) => state.updateSettings);
  const [expanded, setExpanded] = useState(false);
  const [online, setOnline] = useState(true);
  const change = useRef<HTMLButtonElement>(null);
  const firstKindAction = useRef<HTMLButtonElement>(null);
  const changeKindFocus = (next: boolean) => {
    setExpanded(next);
    window.requestAnimationFrame(() => (next ? firstKindAction : change).current?.focus());
  };
  const allOn = KINDS.filter((kind) => sounds(kind, settings));
  const names = listOf(allOn.map((kind) => titleOf(kind).toLowerCase()));
  const summary = allOn.length === KINDS.length ? 'All 10 kinds sound an alert.'
    : allOn.length === 0 ? 'No kind sounds an alert. Its visits are listed.'
      : `${names[0].toUpperCase()}${names.slice(1)} ${allOn.length === 1 ? 'sounds' : 'sound'} an alert. ${KINDS.length - allOn.length} more are listed without a sound.`;
  const voice = settings.alertMode === 'voice' || settings.alertMode === 'both';

  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    read();
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);

  return (
    <div className="watch-for__nested">
      <div className="watch-model" data-animal-model={model.status}>
        {failed ? (
          <div className="watch-action-row">
            <p role="alert">Animals could not start its check on this device.</p>
            <button type="button" className="key key--outline" onClick={onRetry}>Try again</button>
          </div>
        ) : model.status === 'ready' ? (
          <p role="status">{model.saved
            ? 'Model saved on this device'
            : <>This browser has no room for the model. <Link href="/settings/data/">Clear space in Settings, Data.</Link></>}</p>
        ) : model.status === 'loading' ? (
          <p role="status">{model.downloadedBytes
            ? `Downloading the model: ${(model.downloadedBytes / 1_000_000).toFixed(1)} of ${MODEL_SIZE_MB} MB`
            : 'Loading the model'}</p>
        ) : (
          <>
            <p>Animals uses an {MODEL_SIZE_MB} MB model from Google’s storage. Google sees this device’s address when it downloads.</p>
            {!online && <p role="status">The model downloads only online. Motion and sound and Lost and Found run without it.</p>}
            {online && model.status === 'error' && <p role="alert">The model did not download. Check the connection and try again.</p>}
            <div className="watch-action-row">
              <button type="button" className="key key--outline" disabled={!online} onClick={model.download}>
                {model.status === 'error' ? 'Try again' : `Download the model, ${MODEL_SIZE_MB} MB`}
              </button>
              <button type="button" className="key key--outline" onClick={onDecline}>Not now</button>
            </div>
          </>
        )}
      </div>

      {expanded && (
        <div id={id} role="group" aria-labelledby={`${id}-heading`}>
          <div className="watch-action-row watch-kind-actions">
            <h3 id={`${id}-heading`}>Kinds that sound an alert</h3>
            <button ref={firstKindAction} type="button" className="key key--outline" onClick={() => update({ soundingKinds: KINDS })}>All on</button>
            <button type="button" className="key key--outline" onClick={() => update({ soundingKinds: [] })}>All off</button>
          </div>
          {KINDS.map((kind) => (
            <WatchSwitch key={kind} name={titleOf(kind)} on={allOn.includes(kind)}
              toggle={() => update({ soundingKinds: allOn.includes(kind) ? allOn.filter((value) => value !== kind) : [...allOn, kind] })} />
          ))}
          <WatchSwitch name="Say the kind aloud" on={voice} toggle={() => update({ alertMode: voice ? 'sound' : 'voice' })} />
        </div>
      )}
      <div className="watch-action-row">
        <p>{summary}</p>
        <button ref={change} type="button" className="key key--outline" aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          onClick={() => changeKindFocus(!expanded)}>{expanded ? 'Close' : 'Change'}</button>
      </div>
    </div>
  );
}
