'use client';

/**
 * People page
 * 
 * Main interface for the anti-theft/intruder detection system.
 * Combines live camera feed, person detection, and alert controls.
 * 
 * @module app/security/page
 */

import { peopleWords, peopleAtTime, moreThanWatchAllows } from '@/lib/alert-pictures/words';
import { showBrowserNotification } from '@/lib/browser-notification';
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { ModelDownloadProgress } from '@/components/ModelDownloadProgress';
import { useDetectionModel } from '@/lib/detection-model';
import { SecurityPanel } from '../../components/SecurityPanel';
import { IntrusionGallery } from '../../components/IntrusionGallery';
import { CameraFeed } from '../../components/CameraFeed';
import { KeyRow } from '../../components/app/KeyRow';
import {
  IconShield,
  IconCamera,
  IconAlertTriangle,
  IconSettings,
  IconChevronLeft,
} from '../../components/icons';
import { useSecurityStore, createIntrusionFrame } from '../../stores/security-store';
import { getPersonDetector, PersonDetectionResult, calculatePersonChange } from '../../lib/person-detection';
import { startSecurityAlert, stopSecurityAlert } from '../../lib/tts-alerts';
import { deleteIntrusionFrame, saveIntrusionFrame, type IntrusionFrameDB } from '../../lib/client-db';
import { keepWatchTimes, rememberWay, watchEnded, watchStarted } from '../../lib/watch-session';
import { announceWatch } from '../../lib/tab-channel';
import { dropStart, startHeld, takeStart, type StartRequest } from '../../lib/camera-handoff';
import { useStartGuard } from '../../lib/start-guard';
import { PEOPLE_ALERT_RECHECK_MS, SHORTEST_INTERVAL_MS } from '../../lib/watch-numbers';

// =============================================================================
// Flash Overlay Component
// =============================================================================

interface FlashOverlayProps {
  isActive: boolean;
  color?: string;
}

function FlashOverlay({ isActive, color = '#ff0000' }: FlashOverlayProps) {
  if (!isActive) return null;

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none animate-pulse"
      style={{
        backgroundColor: color,
        opacity: 0.3,
      }}
    />
  );
}

// =============================================================================
// Audio Player Component
// =============================================================================

interface SirenPlayerProps {
  isActive: boolean;
  volume: number;
}

function SirenPlayer({ isActive, volume }: SirenPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (isActive) {
      // Create audio context for siren sound
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!audioContextRef.current) {
          audioContextRef.current = new AudioContextClass();
        }
        
        const ctx = audioContextRef.current;
        
        // Create oscillator for siren effect
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = 800;
        gain.gain.value = volume / 100;
        
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        
        oscillator.start();
        oscillatorRef.current = oscillator;
        gainRef.current = gain;
        
        // Modulate frequency for siren effect
        const modulate = () => {
          if (!oscillatorRef.current) return;
          const now = ctx.currentTime;
          oscillatorRef.current.frequency.setValueAtTime(800, now);
          oscillatorRef.current.frequency.linearRampToValueAtTime(1200, now + 0.5);
          oscillatorRef.current.frequency.linearRampToValueAtTime(800, now + 1);
        };
        
        modulate();
        const intervalId = setInterval(modulate, 1000);
        
        return () => {
          clearInterval(intervalId);
          oscillator.stop();
          oscillator.disconnect();
          gain.disconnect();
          oscillatorRef.current = null;
          gainRef.current = null;
        };
      } catch (error) {
        console.error('[SirenPlayer] Failed to create audio:', error);
      }
    } else {
      // Stop oscillator
      if (oscillatorRef.current) {
        try {
          oscillatorRef.current.stop();
          oscillatorRef.current.disconnect();
        } catch {}
        oscillatorRef.current = null;
      }
    }
  }, [isActive, volume]);

  return null;
}

// =============================================================================
// Person Count Display
// =============================================================================

interface PersonCountDisplayProps {
  count: number;
  allowed: number;
  isArmed: boolean;
}

function PersonCountDisplay({ count, allowed, isArmed }: PersonCountDisplayProps) {
  const isExcess = count > allowed;

  return (
    <div
      className={`p-6 rounded-xl border-2 transition-all ${
        isExcess && isArmed
          ? 'border-red-500 bg-red-500/10 animate-pulse'
          : isArmed
          ? 'border-emerald-500 bg-emerald-500/10'
          : 'border-slate-700 bg-slate-800/50'
      }`}
    >
      <div className="text-center">
        <div
          className={`text-6xl font-bold ${
            isExcess && isArmed ? 'text-red-500' : 'text-slate-300'
          }`}
        >
          {count}{' '}
        </div>
        <div className="text-sm text-slate-500 mt-2">
          {peopleWords(count)} in view
        </div>
        {isExcess && isArmed && (
          <div className="mt-3 px-3 py-1 bg-red-700 text-white text-sm font-bold rounded-full inline-block animate-bounce">
            {moreThanWatchAllows}
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Main Page Component
// =============================================================================

export default function SecurityPage() {
  const {
    armingState,
    settings,
    currentPersonCount,
    triggerIntrusion,
    setCurrentPersonCount,
    recordDetection,
    lastTriggerTime,
    disarm,
  } = useSecurityStore();

  const [showSettings, setShowSettings] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isSirenPlaying, setIsSirenPlaying] = useState(false);
  const download = useDetectionModel();
  const [detectorReady, setDetectorReady] = useState(false);
  const modelStatus = !download.setupComplete ? 'idle' : download.status === 'ready' && !detectorReady ? 'loading' : download.status;
  // Arming without a ready model would show an armed system that checks no frame.
  const armBlockedReason = modelStatus === 'ready' ? undefined : 'Download the detection model above before arming.';
  // The last check that went over the watch's line. Its alert stands with its
  // DISARM key until the watch is disarmed, also once the people have left.
  const [overLine, setOverLine] = useState<{ count: number; at: number } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const detectionLoopBusyRef = useRef(false);
  const lastForceDetectionRef = useRef(0);
  const detectorRef = useRef(getPersonDetector({
    confidenceThreshold: settings.confidenceThreshold,
    motionThreshold: settings.motionThreshold,
  }));
  const previousCountRef = useRef(0);
  const alertActiveRef = useRef(false);

  // Keep detector config in sync with settings
  useEffect(() => {
    detectorRef.current.updateConfig({
      confidenceThreshold: settings.confidenceThreshold,
      motionThreshold: settings.motionThreshold,
      minDetectionInterval: settings.detectionInterval,
      captureFrames: true,
    });
  }, [settings.confidenceThreshold, settings.motionThreshold, settings.detectionInterval]);

  // Initialize frame processing only after the agreed model is ready.
  useEffect(() => {
    if (download.status !== 'ready' || !download.setupComplete) return;
    let cancelled = false;
    const detector = detectorRef.current;
    void detector.initialize().then(() => {
      if (!cancelled) setDetectorReady(true);
    }).catch(() => {
      if (!cancelled) setDetectorReady(false);
    });
    return () => {
      cancelled = true;
      detector.dispose();
    };
  }, [download.status, download.setupComplete]);

  // Handle intrusion trigger
  const handleIntrusion = useCallback(async (result: PersonDetectionResult, live: () => boolean) => {
    const { exceeded, isNewIntrusion } = calculatePersonChange(
      result.personCount,
      previousCountRef.current,
      settings.allowedPersons
    );

    if (!exceeded) {
      // No longer exceeded - stop alerts
      if (alertActiveRef.current) {
        alertActiveRef.current = false;
        setIsFlashing(false);
        setIsSirenPlaying(false);
        stopSecurityAlert();
      }
      return;
    }

    // If we're still exceeded, avoid repeatedly saving frames when within cooldown
    const now = Date.now();
    if (!isNewIntrusion && lastTriggerTime && now - lastTriggerTime < settings.triggerCooldown) {
      return;
    }

    // Create intrusion frame
    const intrusionFrame = createIntrusionFrame(
      result.frameData || '',
      result.personCount,
      settings.allowedPersons,
      result.detections.map(d => ({
        bbox: d.bbox,
        confidence: d.confidence,
      })),
      result.timestamp
    );

    // Save to IndexedDB
    const frameDB: IntrusionFrameDB = {
      id: intrusionFrame.id,
      frameData: intrusionFrame.frameData,
      thumbnailData: intrusionFrame.thumbnailData,
      timestamp: intrusionFrame.timestamp,
      personCount: intrusionFrame.personCount,
      allowedCount: intrusionFrame.allowedCount,
      detections: intrusionFrame.detections,
      acknowledged: false,
      notes: '',
      exported: false,
    };
    // A check whose watch ended saves nothing; a frame whose save lands after
    // the watch ended is taken back, so no alert of an ended watch stays.
    if (!live()) return;
    await saveIntrusionFrame(frameDB);
    if (!live()) {
      await deleteIntrusionFrame(frameDB.id);
      return;
    }

    // Trigger intrusion in store; the alert line keeps this check's count
    // and time, the ones its picture and notification carry.
    triggerIntrusion(intrusionFrame);
    setOverLine({ count: result.personCount, at: result.timestamp });

    // Activate alerts based on mode
    if (settings.alertMode === 'extreme' && !alertActiveRef.current) {
      alertActiveRef.current = true;

      // Flash
      if (settings.alerts.flashEnabled) {
        setIsFlashing(true);
      }

      // Siren
      if (settings.alerts.sirenEnabled) {
        setIsSirenPlaying(true);
      }

      // TTS
      if (settings.alerts.tts.enabled) {
        startSecurityAlert('mixed', {
          volume: settings.alerts.tts.volume,
          rate: settings.alerts.tts.rate,
        });
      }

      // Browser notification
      if (settings.alerts.notificationEnabled && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          void showBrowserNotification('People alert', {
            body: `${peopleAtTime(result.personCount, result.timestamp)}. ${moreThanWatchAllows}`,
            icon: '/icons/icon-192.png',
            tag: 'intrusion-alert',
            requireInteraction: true,
          });
        }
      }
    }
  }, [settings, lastTriggerTime, triggerIntrusion]);

  // Stop alerts when disarmed
  useEffect(() => {
    if (armingState === 'disarmed') {
      alertActiveRef.current = false;
      setIsFlashing(false);
      setIsSirenPlaying(false);
      stopSecurityAlert();
      previousCountRef.current = 0;
      setOverLine(null);
    }
  }, [armingState]);

  // While another tab watches, the arm key asks first.
  const { guard, dialog } = useStartGuard();

  // A start the dashboard's key asked for arms the page once its model is
  // ready; the camera the key opened waits for the countdown to end. Another
  // tab that took over while the model loaded dropped the start: nothing arms.
  const [startAsked, setStartAsked] = useState<StartRequest | null>(null);
  useEffect(() => {
    const start = takeStart('security');
    if (start) setStartAsked(start);
  }, []);
  useEffect(() => {
    if (!startAsked || modelStatus !== 'ready' || armingState !== 'disarmed') return;
    setStartAsked(null);
    if (startHeld(startAsked)) useSecurityStore.getState().arm();
  }, [startAsked, modelStatus, armingState]);

  // The watch runs from the press that arms it until it is disarmed, and the
  // other tabs hear of it from that press, before the camera is asked for.
  // This effect's end is the watch's one end, whatever disarmed it: DISARM,
  // Cancel during the countdown, another tab, or leaving the page.
  const watchOn = armingState !== 'disarmed';
  useEffect(() => {
    if (!watchOn) return;
    rememberWay('security');
    watchStarted();
    const endTimes = keepWatchTimes();
    const endAnnounce = announceWatch('security', () => useSecurityStore.getState().disarm());
    return () => {
      endTimes();
      watchEnded();
      endAnnounce();
      dropStart();
      stopSecurityAlert();
    };
  }, [watchOn]);

  // Leaving the page ends its watch in full: the armed state, the siren and
  // the spoken alert. The page opens disarmed the next time. A camera held
  // for a start the page never armed for is closed.
  useEffect(() => () => {
    stopSecurityAlert();
    useSecurityStore.getState().disarm();
    dropStart();
  }, []);

  const isArmed = armingState === 'armed' || armingState === 'triggered';

  // Detection loop (uses video element directly; avoids relying on CameraFeed's gated onFrame)
  useEffect(() => {
    if (!isArmed || modelStatus !== 'ready') return;

    const intervalMs = Math.max(SHORTEST_INTERVAL_MS, settings.detectionInterval);
    let cancelled = false;

    const id = window.setInterval(async () => {
      if (cancelled) return;
      if (detectionLoopBusyRef.current) return;

      const video = videoRef.current;
      if (!video) return;

      detectionLoopBusyRef.current = true;
      try {
        const now = Date.now();
        const shouldForce =
          (armingState === 'triggered' || alertActiveRef.current) &&
          now - lastForceDetectionRef.current >= PEOPLE_ALERT_RECHECK_MS;

        const result = shouldForce
          ? await detectorRef.current.forceDetection(video)
          : await detectorRef.current.processFrame(video);
        // A check that lands after its run ended counts for nothing.
        if (cancelled) return;

        if (!result) return;
        if (shouldForce) lastForceDetectionRef.current = now;

        setCurrentPersonCount(result.personCount);
        recordDetection(result.personCount);

        // Check for intrusion
        if (result.personCount > settings.allowedPersons) {
          await handleIntrusion(result, () => !cancelled);
        } else {
          // Clear alerts if no longer exceeded
          if (alertActiveRef.current) {
            alertActiveRef.current = false;
            setIsFlashing(false);
            setIsSirenPlaying(false);
            stopSecurityAlert();
          }
        }

        previousCountRef.current = result.personCount;
      } finally {
        detectionLoopBusyRef.current = false;
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isArmed, modelStatus, armingState, settings.detectionInterval, settings.allowedPersons, handleIntrusion, setCurrentPersonCount, recordDetection]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Flash Overlay */}
      <FlashOverlay
        isActive={isFlashing && armingState === 'triggered'}
        color={settings.alerts.flashColor}
      />

      {/* Siren Audio */}
      <SirenPlayer
        isActive={isSirenPlaying && armingState === 'triggered'}
        volume={settings.alerts.sirenVolume}
      />

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm relative z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="way-head">
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="flex items-center gap-2 text-slate-400 hover:text-white"
              >
                <IconChevronLeft size={20} />
                <span className="hidden sm:inline">Back</span>
              </Link>
              <div className="flex items-center gap-2">
                <IconShield size={24} className="text-emerald-400" />
                <h1 className="text-xl font-bold text-white">People</h1>
              </div>
            </div>

            <KeyRow>
              {/* Model Status */}
              <div
                className={`px-2 py-1 rounded text-xs font-medium ${
                  modelStatus === 'ready'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : modelStatus === 'loading'
                    ? 'bg-yellow-500/20 text-yellow-400'
                    : 'bg-red-500/20 text-red-400'
                }`}
              >
                AI: {modelStatus === 'ready' ? 'Ready' : modelStatus === 'loading' ? 'Loading...' : modelStatus === 'error' ? 'Error' : 'Not downloaded'}
              </div>

              {/* Gallery Toggle */}
              <button
                onClick={() => setShowGallery(!showGallery)}
                className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 ${
                  showGallery
                    ? 'bg-red-500/20 text-red-400'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                }`}
              >
                <IconAlertTriangle size={16} />
                History
              </button>

              {/* Settings Toggle */}
              <button
                onClick={() => setShowSettings(!showSettings)}
                className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 ${
                  showSettings
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                }`}
              >
                <IconSettings size={16} />
                Settings
              </button>
            </KeyRow>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <ModelDownloadProgress className="mb-6" />
        {showGallery ? (
          /* Intrusion History Gallery */
          <IntrusionGallery className="mb-6" />
        ) : (
          /* Live Monitoring View */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Camera Feed */}
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-700 flex items-center justify-between">
                  <h2 className="font-semibold text-white flex items-center gap-2">
                    <IconCamera size={18} />
                    Live Camera
                  </h2>
                </div>
                <CameraFeed
                  scenario="security"
                  enabled={isArmed && modelStatus === 'ready'}
                  audioEnabled={false}
                  onVideoReady={(video) => {
                    videoRef.current = video;
                  }}
                  className="aspect-video"
                />
              </div>

              {/* Person Count Display */}
              <PersonCountDisplay
                count={currentPersonCount}
                allowed={settings.allowedPersons}
                isArmed={isArmed}
              />

              {/* Quick Status */}
              {armingState === 'triggered' && overLine && (
                <div className="p-4 bg-red-500/20 border border-red-500 rounded-xl animate-pulse">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <IconAlertTriangle size={24} className="text-red-500" />
                      <div>
                        <div className="font-bold text-red-400">
                          {peopleAtTime(overLine.count, overLine.at)}
                        </div>
                        <div className="text-sm text-red-300">{moreThanWatchAllows}</div>
                      </div>
                    </div>
                    <button
                      onClick={disarm}
                      className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold"
                    >
                      DISARM
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Security Panel */}
            <div>
              <SecurityPanel
                armBlockedReason={armBlockedReason}
                guardArm={(arm, opener) => void guard(arm, opener)}
                onTrigger={() => {
                  // Additional trigger handling if needed
                }}
              />
            </div>
          </div>
        )}

        {/* Settings Panel (Slide-over) */}
        {showSettings && (
          <div
            className="fixed inset-0 z-[110] bg-black/50"
            onClick={() => setShowSettings(false)}
          >
            <div
              className="absolute right-0 top-0 h-full w-full max-w-md bg-slate-900 border-l border-slate-700 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-slate-700 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Settings</h2>
                <button
                  onClick={() => setShowSettings(false)}
                  className="p-2 text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="p-4">
                <SecurityPanel armBlockedReason={armBlockedReason} guardArm={(arm, opener) => void guard(arm, opener)} />
              </div>
            </div>
          </div>
        )}
      </main>

      {dialog}
    </div>
  );
}
