'use client';

/**
 * The Animals page
 *
 * Watches for the ten kinds of animal the object-detection model names, with
 * a switch for each size of them. It keeps one entry a visit (lib/animal-visits):
 * the kind, the time it came into view, how long it stayed and its first
 * picture while Keep alert pictures is on, and the alert sounds once a visit.
 * The live picture draws a box on each animal the model names, with the
 * kind's name on its plate and no number (lib/named-boxes).
 * Nothing on the page rates how dangerous an animal is.
 *
 * @module app/wildlife/page
 */

import { animalAtTime, timeWords } from '@/lib/alert-pictures/words';
import { showBrowserNotification } from '@/lib/browser-notification';
import { useState, useEffect, useCallback, useRef, type MouseEvent } from 'react';
import { sortIntoVisits, takeExpired, visitLength, type OpenVisits } from '@/lib/animal-visits';
import { NAMED_BOX_HOLD_MS, namedBoxes, type NamedBox } from '@/lib/named-boxes';
import { listOf } from '@/lib/list-words';
import Link from 'next/link';
import { DashboardBackLink } from '@/components/app/DashboardBackLink';
import { ModelDownloadProgress } from '@/components/ModelDownloadProgress';
import { useDetectionModel } from '@/lib/detection-model';
import { CameraFeed } from '../../components/CameraFeed';
import { KeyRow } from '../../components/app/KeyRow';
import {
  IconShield,
  IconCamera,
  IconAlertTriangle,
  IconSettings,
  IconVolume2,
  IconVolumeX,
  IconBell,
  IconBellOff,
  IconWildlife,
  IconBear,
  IconPaw,
  IconActivity,
} from '../../components/icons';
import { useAnimalAlertStore, shouldAlert, type DetectionHistoryEntry } from '../../stores/animal-alert-store';
import {
  DEFAULT_ANIMAL_CONFIG,
  getAnimalDetector,
  getSizeIcon,
  kindsOfSize,
  type AnimalDetection,
} from '../../lib/animal-detection';
import { getTTSManager } from '../../lib/tts-alerts';
import { getSoundManager } from '../../lib/sound-manager';
import { keepWatchTimes, rememberWay, watchEnded, watchStarted } from '../../lib/watch-session';
import { announceWatch } from '../../lib/tab-channel';
import { dropStart, takeStart, type StartRequest } from '../../lib/camera-handoff';
import { useStartGuard } from '../../lib/start-guard';
import { WILDLIFE_INTERVAL_MS, WILDLIFE_MOVEMENT_LINE, WILDLIFE_SCORE_LINE } from '../../lib/watch-numbers';
import { keptFrame, startPictureWatch, stopPictureWatch } from '../../lib/alert-pictures/keeper';
import { useAlertPicturesStore } from '../../stores/alert-pictures-store';

// =============================================================================
// Sub-Components
// =============================================================================

interface FlashOverlayProps {
  isActive: boolean;
  color: string;
}

function FlashOverlay({ isActive, color }: FlashOverlayProps) {
  if (!isActive) return null;
  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none animate-pulse"
      style={{ backgroundColor: color, opacity: 0.2 }}
    />
  );
}

interface DetectionCardProps {
  detection: AnimalDetection | DetectionHistoryEntry;
  onAcknowledge?: () => void;
}

/** One visit: the kind, the time it came into view and, past a minute, how long it stayed. */
function DetectionCard({ detection, onAcknowledge }: DetectionCardProps) {
  const length = visitLength(detection.timestamp, 'lastSeen' in detection ? detection.lastSeen : undefined);
  return (
    <div className="p-3 rounded-lg border border-slate-600 bg-slate-800/40 transition-all" data-visit={detection.id}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="type-label">{getSizeIcon(detection.sizeCategory)}</span>
        <div className="min-w-0 flex-[1_1_10ch]">
          <div className="type-label text-white" data-visit-kind>{detection.displayName}</div>
          <div className="type-word text-slate-400">
            Came into view at {timeWords(detection.timestamp)}
          </div>
          {length && <div className="type-word text-slate-400">{length}</div>}
        </div>
      </div>
      {onAcknowledge && (
        <button
          onClick={onAcknowledge}
          className="mt-2 w-full py-1 type-key-rest text-slate-400 hover:text-white border border-slate-700 rounded"
        >
          Acknowledge
        </button>
      )}
    </div>
  );
}

interface StatsCardProps {
  label: string;
  value: number | string;
  color: string;
  icon?: React.ReactNode;
}

/** One count, a name and its number in a description list. The colour is the card's edge; the number is in the ink. */
function StatsCard({ label, value, color, icon }: StatsCardProps) {
  return (
    <div className="p-4 rounded-lg border bg-slate-800/50" style={{ borderColor: color }}>
      <dt className="flex items-center gap-2 mb-1">
        {icon}
        <span className="type-label text-slate-400">{label}</span>
      </dt>
      <dd className="m-0 type-numeral text-white">{value}</dd>
    </div>
  );
}

interface AlertToggleProps {
  label: string;
  description: string;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  icon: React.ReactNode;
  color: string;
}

/**
 * A size switch: the whole card is the switch, named by its words, and says whether it is on. Its
 * track and knob are the alert pictures' switch, in the look's colours, so it reads at 3:1 or more
 * on its card in both looks; the card keeps its full ink when off.
 */
function AlertToggle({ label, description, enabled, onChange, icon, color }: AlertToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      className={`animal-size-switch p-4 rounded-lg border-2 transition-all cursor-pointer ${
        enabled ? 'bg-slate-800/50' : 'bg-slate-900/30'
      }`}
      style={{ borderColor: enabled ? color : '#374151' }}
      onClick={() => onChange(!enabled)}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div
          className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: enabled ? color : '#374151' }}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-[1_1_10ch]">
          <div className="type-label text-white">{label}</div>
          <div className="type-word text-slate-400">{description}</div>
        </div>
        <span className="ml-auto shrink-0 alert-pictures-switch__track" aria-hidden="true">
          <span className="alert-pictures-switch__knob" />
        </span>
      </div>
    </button>
  );
}

/** A list of kinds in words, as a sentence would say it: "Cat and bird". */
function listWords(names: string[]): string {
  const words = listOf(names.map((name) => name.toLowerCase()));
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// =============================================================================
// Main Page Component
// =============================================================================

export default function WildlifePage() {
  const {
    settings,
    isMonitoring,
    currentDetections,
    detectionHistory,
    setMonitoring,
    addDetections,
    extendVisits,
    clearCurrentDetections,
    acknowledgeDetection,
    updateSettings,
    getLargeAnimalCount,
    getMediumAnimalCount,
    getSmallAnimalCount,
  } = useAnimalAlertStore();

  const download = useDetectionModel();
  const [detectorReady, setDetectorReady] = useState(false);
  // The animal check could not start on this device (its model files are
  // stored, but the browser could not run them).
  const [detectorFailed, setDetectorFailed] = useState(false);
  const modelStatus = !download.setupComplete
    ? 'idle'
    : download.status === 'ready' && detectorFailed
      ? 'error'
      : download.status === 'ready' && !detectorReady ? 'loading' : download.status;
  const [showSettings, setShowSettings] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  // The visit of each kind still going on in this watch (lib/animal-visits); emptied when the watch stops.
  const openVisits = useRef<OpenVisits>(new Map());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const detectionLoopBusyRef = useRef(false);
  // Each box the model names on the live picture, with the kind's name on its plate; a box goes
  // once its kind has gone unnamed for two seconds, and all go when the watch stops.
  const [boxes, setBoxes] = useState<NamedBox[]>([]);
  const lastNamedAt = useRef(0);
  // Whether a sighting keeps its picture is Keep alert pictures' choice, as for every way's alerts:
  // with it off the check takes no picture of the frame.
  const keepPictures = useAlertPicturesStore((state) => state.keep);
  const detectorRef = useRef(getAnimalDetector({
    confidenceThreshold: settings.confidenceThreshold,
    motionThreshold: settings.motionThreshold,
  }));

  // Keep detector config in sync with settings
  useEffect(() => {
    detectorRef.current.updateConfig({
      confidenceThreshold: settings.confidenceThreshold,
      motionThreshold: settings.motionThreshold,
      enableLargeAnimalAlerts: settings.largeAnimalAlertEnabled,
      enableSmallAnimalAlerts: settings.smallAnimalAlertEnabled,
      captureFrames: keepPictures,
    });
  }, [
    settings.confidenceThreshold,
    settings.motionThreshold,
    settings.largeAnimalAlertEnabled,
    settings.smallAnimalAlertEnabled,
    keepPictures,
  ]);

  // Initialize frame processing only after the agreed model is ready.
  useEffect(() => {
    if (download.status !== 'ready' || !download.setupComplete) return;
    let cancelled = false;
    const detector = detectorRef.current;
    setDetectorFailed(false);
    void detector.initialize().then(() => {
      if (!cancelled) setDetectorReady(true);
    }).catch(() => {
      if (cancelled) return;
      setDetectorReady(false);
      setDetectorFailed(true);
    });
    return () => {
      cancelled = true;
      detector.dispose();
    };
  }, [download.status, download.setupComplete]);

  // Initialize TTS
  useEffect(() => {
    if (settings.alertMode === 'voice' || settings.alertMode === 'both') {
      const tts = getTTSManager();
      tts.initialize().catch(console.error);
    }
  }, [settings.alertMode]);

  // Handle detections
  const handleDetections = useCallback((detections: AnimalDetection[]) => {
    if (detections.length === 0) return;

    // Filter based on settings
    const alertableDetections = detections.filter(d => shouldAlert(d, settings));
    if (alertableDetections.length === 0) return;

    // Each visit keeps its first picture only where Keep alert pictures says so at the alert; its
    // time and animal are kept either way.
    const withKeptPicture = ({ frameData, ...sighting }: AnimalDetection): AnimalDetection => {
      const picture = keptFrame(frameData);
      return picture ? { ...sighting, frameData: picture } : sighting;
    };

    // One entry a visit: a kind named again within a minute moves its visit's last time on, and
    // only a visit that starts now is saved and sounds.
    const { started, continued, ended } = sortIntoVisits(openVisits.current, alertableDetections);
    // A visit that ended keeps its last time, even one between the ten-second writes.
    extendVisits(ended, { force: true });
    const gone = new Set(extendVisits(continued));
    if (gone.size > 0) {
      // The list no longer holds the entry of a visit that goes on (trimmed to its limit, or
      // deleted or cleared while the animal stays): this sighting gives the visit a new entry, and
      // no second alert sounds.
      const again: AnimalDetection[] = [];
      openVisits.current.forEach((visit, type) => {
        if (!gone.has(visit.id)) return;
        const sighting = alertableDetections.find((d) => d.type === type);
        if (!sighting) return;
        visit.id = sighting.id;
        again.push(withKeptPicture(sighting));
      });
      if (again.length > 0) addDetections(again);
    }
    if (started.length === 0) return;

    const kept: AnimalDetection[] = started.map(withKeptPicture);
    addDetections(kept);

    // One alert for the visits that start in this check, naming each kind in the order the check
    // found them: nothing ranks one animal above another.
    const alertWords = `${animalAtTime(listWords(started.map((d) => d.displayName)), started[0].timestamp)}.`;

    // Play alerts
    if (settings.alertMode === 'voice' || settings.alertMode === 'both') {
      const tts = getTTSManager();
      tts.speak(alertWords);
    }

    // Every kind sounds the same tone: nothing rates how dangerous an animal is.
    if (settings.alertMode === 'sound' || settings.alertMode === 'both') {
      getSoundManager().playForSeverity('low', { loop: false });
    }

    // Browser notification
    if (settings.browserNotifications && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        void showBrowserNotification('Animals', {
          body: alertWords,
          icon: '/icons/icon-192.png',
          tag: 'wildlife-alert',
        });
      }
    }

    // Optional screen flash for immediate attention
    if (settings.flashScreen) {
      setIsFlashing(true);
      window.setTimeout(() => setIsFlashing(false), 900);
    }
  }, [settings, addDetections, extendVisits]);

  // Detection loop (processes the camera's <video> directly)
  useEffect(() => {
    if (!isMonitoring || modelStatus !== 'ready') return;

    const intervalMs = WILDLIFE_INTERVAL_MS;
    let cancelled = false;

    const id = window.setInterval(async () => {
      if (cancelled) return;
      // A visit whose kind has gone unnamed for longer than the gap ends now, whether or not this
      // check finds an animal, and keeps its latest time.
      const expired = takeExpired(openVisits.current, Date.now());
      if (expired.length > 0) useAnimalAlertStore.getState().extendVisits(expired, { force: true });
      if (Date.now() - lastNamedAt.current > NAMED_BOX_HOLD_MS) setBoxes((shown) => (shown.length ? [] : shown));
      if (detectionLoopBusyRef.current) return;
      const video = videoRef.current;
      if (!video) return;

      detectionLoopBusyRef.current = true;
      try {
        const result = await detectorRef.current.processFrame(video);
        // A sighting that lands after its run ended counts for nothing.
        if (cancelled) return;
        if (result && result.animals.length > 0) {
          lastNamedAt.current = Date.now();
          setBoxes(namedBoxes(
            result.animals,
            { width: video.videoWidth, height: video.videoHeight },
            { width: DEFAULT_ANIMAL_CONFIG.detectionWidth, height: DEFAULT_ANIMAL_CONFIG.detectionHeight },
          ));
          handleDetections(result.animals);
        }
      } finally {
        detectionLoopBusyRef.current = false;
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      lastNamedAt.current = 0;
      setBoxes([]);
    };
  }, [isMonitoring, modelStatus, handleDetections]);

  // At each start the picture store is tried and pictures past their age are deleted, then every
  // minute while the watch runs, as on every way's watch.
  useEffect(() => {
    if (!isMonitoring) return;
    void startPictureWatch();
    return stopPictureWatch;
  }, [isMonitoring]);

  // While another tab watches, the start key asks first; Stop stops at once.
  const { guard, dialog } = useStartGuard();
  const toggleMonitoring = (event: MouseEvent<HTMLButtonElement>) => {
    if (isMonitoring) {
      setMonitoring(false);
      clearCurrentDetections();
    } else {
      void guard(() => setMonitoring(true), event.currentTarget);
    }
  };

  // A start the dashboard's key asked for: the watch starts with the camera
  // the key opened. The start is kept in a ref, so a mount effect run twice,
  // as React runs it in development, starts the watch all the same.
  const startAsked = useRef<StartRequest | null>(null);
  useEffect(() => {
    startAsked.current = startAsked.current ?? takeStart('wildlife');
    if (startAsked.current) useAnimalAlertStore.getState().setMonitoring(true);
  }, []);

  // A watch whose animal check cannot start ends: its camera closes, and the
  // other tabs hear that nothing watches here.
  useEffect(() => {
    if (isMonitoring && detectorFailed) useAnimalAlertStore.getState().setMonitoring(false);
  }, [isMonitoring, detectorFailed]);

  // The watch runs from its start until it stops, and the other tabs hear of
  // it from the start. This effect's end is the watch's one end, whatever
  // stopped it: the page's key, another tab, or leaving the page.
  useEffect(() => {
    if (!isMonitoring) return;
    rememberWay('wildlife');
    watchStarted();
    const endTimes = keepWatchTimes();
    const endAnnounce = announceWatch('wildlife', () => useAnimalAlertStore.getState().setMonitoring(false));
    const visits = openVisits.current;
    return () => {
      endTimes();
      watchEnded();
      endAnnounce();
      dropStart();
      useAnimalAlertStore.getState().clearCurrentDetections();
      getTTSManager().stop();
      // Each open visit keeps its last time, even one between the ten-second writes; the next
      // watch starts new visits.
      useAnimalAlertStore.getState().extendVisits(
        Array.from(visits.values(), ({ id, lastSeen }) => ({ id, at: lastSeen })),
        { force: true },
      );
      visits.clear();
    };
  }, [isMonitoring]);

  // Leaving the page ends its watch: the store keeps no running watch for the
  // next time the page opens. A camera held for a start the page never took
  // is closed.
  useEffect(() => () => {
    const store = useAnimalAlertStore.getState();
    store.setMonitoring(false);
    store.clearCurrentDetections();
    getTTSManager().stop();
    dropStart();
  }, []);

  const recentDetections = detectionHistory.slice(0, 5);

  // The settings sheet closes on Escape, a press that starts outside it (a press that starts inside
  // and ends outside, as when selecting text, leaves it open) or its close key, and gives the focus
  // back to the key that opened it. While it is open, Tab and Shift+Tab stay inside it.
  const settingsKey = useRef<HTMLButtonElement | null>(null);
  const settingsClose = useRef<HTMLButtonElement | null>(null);
  const settingsSheet = useRef<HTMLDivElement | null>(null);
  const closeSettings = useCallback(() => {
    setShowSettings(false);
    settingsKey.current?.focus();
  }, []);
  useEffect(() => {
    if (!showSettings) return;
    settingsClose.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSettings();
        return;
      }
      if (event.key !== 'Tab' || !settingsSheet.current) return;
      const controls = Array.from(
        settingsSheet.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((control) => !(control as HTMLButtonElement).disabled);
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      const inside = settingsSheet.current.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showSettings, closeSettings]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <FlashOverlay isActive={isFlashing} color="#22c55e" />
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm relative z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="way-head">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
              <DashboardBackLink />
              <div className="flex items-center gap-2">
                <IconWildlife size={22} className="text-emerald-400" />
                <h1 className="type-headline text-white">Animals</h1>
              </div>
            </div>

            <KeyRow>
              {/* The model's state, in words */}
              <div
                className={`px-2 py-1 rounded type-label ${
                  modelStatus === 'ready'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : modelStatus === 'loading'
                    ? 'bg-yellow-500/20 text-yellow-400'
                    : 'bg-red-500/20 text-red-400'
                }`}
              >
                {modelStatus === 'ready'
                  ? 'Model saved'
                  : modelStatus === 'loading'
                    ? 'Loading the model'
                    : modelStatus === 'error'
                      ? 'The model did not load'
                      : 'Model not downloaded'}
              </div>

              {/* Settings Toggle */}
              <button
                ref={settingsKey}
                type="button"
                aria-expanded={showSettings}
                aria-controls="animals-settings"
                onClick={() => setShowSettings(!showSettings)}
                className={`px-3 py-1.5 rounded-lg type-key-rest flex items-center gap-2 ${
                  showSettings
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                }`}
              >
                <IconSettings size={16} />
                Settings
              </button>

              {/* Start/Stop Button */}
              <button
                onClick={toggleMonitoring}
                disabled={!isMonitoring && modelStatus !== 'ready'}
                className={`px-4 py-2 rounded-lg transition-colors ${
                  isMonitoring
                    ? 'type-key bg-red-600 hover:bg-red-700 text-white'
                    : 'type-key bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isMonitoring ? 'Stop' : 'Start'} Monitoring
              </button>
            </KeyRow>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 [overflow-wrap:anywhere]">
        <ModelDownloadProgress className="mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Camera Feed */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden" data-animals-camera>
              <div className="p-4 border-b border-slate-700 flex items-center justify-between">
                <h2 className="type-entry text-white flex items-center gap-2">
                  <IconCamera size={18} />
                  Camera Feed
                </h2>
                {isMonitoring && (
                  <span className="flex items-center gap-2 text-emerald-400 type-word">
                    <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
                    Monitoring Active
                  </span>
                )}
              </div>
              {detectorFailed && (
                <p role="alert" className="p-4 type-body text-amber-200 border-b border-slate-700">
                  Animals could not start its check in this browser. Reload the page to try again.
                </p>
              )}
              <CameraFeed
                scenario="pet"
                enabled={isMonitoring && modelStatus === 'ready'}
                audioEnabled={false}
                onError={() => {
                  // A camera that fails or is lost ends the watch; Start Monitoring starts it again.
                  const store = useAnimalAlertStore.getState();
                  store.setMonitoring(false);
                  store.clearCurrentDetections();
                }}
                onVideoReady={(video) => {
                  videoRef.current = video;
                }}
                namedBoxes={boxes}
                className="aspect-video"
              />
            </div>

            {/* Stats */}
            <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-4">
              <StatsCard
                label="Large animals"
                value={getLargeAnimalCount()}
                color="#f59e0b"
                icon={<IconBear size={16} className="text-amber-400" />}
              />
              <StatsCard
                label="Medium animals"
                value={getMediumAnimalCount()}
                color="#22c55e"
                icon={<IconPaw size={16} className="text-emerald-400" />}
              />
              <StatsCard
                label="Small animals"
                value={getSmallAnimalCount()}
                color="#22c55e"
                icon={<IconWildlife size={16} className="text-emerald-400" />}
              />
              <StatsCard
                label="Visits"
                value={detectionHistory.length}
                color="#3b82f6"
                icon={<IconActivity size={16} className="text-blue-400" />}
              />
            </dl>

            {/* One switch a size, one under another, each naming the kinds of that size the model knows */}
            <div className="grid grid-cols-1 gap-3">
              <AlertToggle
                label="Large animals"
                description={listWords(kindsOfSize('large'))}
                enabled={settings.largeAnimalAlertEnabled}
                onChange={(enabled) => updateSettings({ largeAnimalAlertEnabled: enabled })}
                icon={<IconBear size={20} className="text-amber-400" />}
                color="#f59e0b"
              />
              <AlertToggle
                label="Medium animals"
                description={listWords(kindsOfSize('medium'))}
                enabled={settings.mediumAnimalAlertEnabled}
                onChange={(enabled) => updateSettings({ mediumAnimalAlertEnabled: enabled })}
                icon={<IconPaw size={20} className="text-emerald-400" />}
                color="#22c55e"
              />
              <AlertToggle
                label="Small animals"
                description={listWords(kindsOfSize('small'))}
                enabled={settings.smallAnimalAlertEnabled}
                onChange={(enabled) => updateSettings({ smallAnimalAlertEnabled: enabled })}
                icon={<IconWildlife size={20} className="text-emerald-400" />}
                color="#22c55e"
              />
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {/* Sightings kept until Clear All or the watch's end */}
            {currentDetections.length > 0 && (
              <div className="bg-slate-900 border border-red-500/50 rounded-xl p-4">
                <h3 className="type-entry text-red-400 mb-3 flex items-center gap-2">
                  <IconAlertTriangle size={18} />
                  Sightings to clear
                </h3>
                <div className="space-y-2">
                  {currentDetections.slice(0, 3).map((detection) => (
                    <DetectionCard key={detection.id} detection={detection} />
                  ))}
                </div>
                <button
                  onClick={clearCurrentDetections}
                  className="mt-3 w-full py-2 type-key-rest text-slate-400 hover:text-white border border-slate-700 rounded-lg"
                >
                  Clear All
                </button>
              </div>
            )}

            {/* Recent History */}
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-4" data-animals-visits>
              <h3 className="type-entry text-white mb-3">Recent visits</h3>
              {recentDetections.length === 0 ? (
                <p className="type-word text-slate-500 text-center py-4">
                  Visits show here while this device watches, one entry a visit.
                </p>
              ) : (
                <div className="space-y-2">
                  {recentDetections.map((detection) => (
                    <DetectionCard
                      key={detection.id}
                      detection={detection}
                      onAcknowledge={() => acknowledgeDetection(detection.id)}
                    />
                  ))}
                </div>
              )}
              {detectionHistory.length > 5 && (
                <Link
                  href="/history/"
                  className="block mt-3 text-center type-word text-emerald-400 hover:text-emerald-300"
                >
                  View All ({detectionHistory.length})
                </Link>
              )}
            </div>

            {/* Voice/Sound Controls */}
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-4">
              <h3 className="type-entry text-white mb-3">Alert Mode</h3>
              <div className="grid grid-cols-2 gap-2">
                {(['voice', 'sound', 'both', 'silent'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => updateSettings({ alertMode: mode })}
                    className={`p-3 rounded-lg transition-colors ${
                      settings.alertMode === mode
                        ? 'type-key bg-emerald-500/20 text-emerald-400 border border-emerald-500'
                        : 'type-key-rest bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {mode === 'voice' && <IconVolume2 size={16} className="inline mr-1" />}
                    {mode === 'sound' && <IconBell size={16} className="inline mr-1" />}
                    {mode === 'silent' && <IconVolumeX size={16} className="inline mr-1" />}
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Settings Panel */}
      {showSettings && (
        <div
          className="fixed inset-0 z-[110] bg-black/50"
          data-testid="animals-settings-backdrop"
          onMouseDown={closeSettings}
        >
          <div
            ref={settingsSheet}
            id="animals-settings"
            role="dialog"
            aria-modal="true"
            aria-labelledby="animals-settings-title"
            className="absolute right-0 top-0 h-full w-full max-w-md bg-slate-900 border-l border-slate-700 overflow-y-auto"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-700 flex items-center justify-between">
              <h2 id="animals-settings-title" className="type-entry text-white">Animals settings</h2>
              <button
                ref={settingsClose}
                type="button"
                aria-label="Close settings"
                onClick={closeSettings}
                className="min-h-[44px] min-w-[44px] p-2 text-slate-300 hover:text-white"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <div className="p-4 space-y-6">
              {/* Detection Settings */}
              <div>
                <h3 className="type-entry text-white mb-3">Detection</h3>
                <div className="space-y-4">
                  <div>
                    <label htmlFor="wildlife-alert-line" className="type-body text-slate-400">Alert line</label>
                    <input
                      type="range"
                      id="wildlife-alert-line"
                      min={WILDLIFE_SCORE_LINE.min}
                      max={WILDLIFE_SCORE_LINE.max}
                      value={settings.confidenceThreshold * 100}
                      onChange={(e) => updateSettings({ 
                        confidenceThreshold: parseInt(e.target.value) / 100 
                      })}
                      className="w-full mt-1"
                    />
                    <div className="text-right type-word text-slate-500">
                      {Math.round(settings.confidenceThreshold * 100)}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="wildlife-movement" className="type-body text-slate-300">Movement to start the check</label>
                    <p
                      id="wildlife-movement-help"
                      className="text-[var(--color-steel-200)]"
                    >
                      The check reads a grid. It starts when the average change in any one part of the picture reaches this line.
                    </p>
                    <input
                      type="range"
                      id="wildlife-movement"
                      aria-describedby="wildlife-movement-help"
                      min={WILDLIFE_MOVEMENT_LINE.min}
                      max={WILDLIFE_MOVEMENT_LINE.max}
                      value={settings.motionThreshold}
                      onChange={(e) => updateSettings({ 
                        motionThreshold: parseInt(e.target.value) 
                      })}
                      className="w-full mt-1"
                    />
                    <div className="text-right type-word text-slate-500">
                      {settings.motionThreshold}
                    </div>
                  </div>
                </div>
              </div>

              {/* Alert Volume */}
              <div>
                <h3 className="type-entry text-white mb-3">Alert Volume</h3>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.alertVolume}
                  onChange={(e) => updateSettings({ 
                    alertVolume: parseInt(e.target.value) 
                  })}
                  className="w-full"
                />
                <div className="text-right type-word text-slate-500">
                  {settings.alertVolume}%
                </div>
              </div>

              {/* Notifications */}
              <div>
                <h3 className="type-entry text-white mb-3">Notifications</h3>
                <label className="flex items-center gap-3 mb-2">
                  <input
                    type="checkbox"
                    checked={settings.browserNotifications}
                    onChange={(e) => updateSettings({ browserNotifications: e.target.checked })}
                    className="w-4 h-4 rounded"
                  />
                  <span className="type-word text-slate-300">Browser Notifications</span>
                </label>
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.flashScreen}
                    onChange={(e) => updateSettings({ flashScreen: e.target.checked })}
                    className="w-4 h-4 rounded"
                  />
                  <span className="type-word text-slate-300">Flash Screen</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {dialog}
    </div>
  );
}

























