/**
 * Alert History Page
 *
 * View past alerts and analysis results.
 *
 * @module app/history/page
 */

'use client';

import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { isStaticMode } from '@/lib/env';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { useAnimalAlertStore } from '@/stores/animal-alert-store';
import { cardTime } from '@/lib/alert-event';
import { kindOfAlert } from '@/lib/alert-pictures/rules';
import { kindWords, levelWords, moreThanWatchAllows, peopleInView, pictureName, sightingQuestion } from '@/lib/alert-pictures/words';
import { petNameOf } from '@/lib/alert-pictures/pet-photo';
import { sweepPicturesByAge } from '@/lib/alert-pictures/keeper';
import { OpenPictureKey, PictureBlock } from '@/components/alert-pictures/PictureBlock';
import { PictureDialogHost } from '@/components/alert-pictures/PictureDialog';
import { KeyRow } from '@/components/alert-pictures/KeyRow';
import { KeyRow as ViewRow } from '@/components/KeyRow';
import { recordTime } from '@/lib/alert-groups';
import { markSeen, onAlertsChanged, useDeviceAlerts } from '@/lib/device-alerts';
import type { DeviceAlert } from '@/lib/alert-groups';
import { onTabMessage } from '@/lib/tab-channel';
import { useSettingsStore } from '@/stores/settings-store';
import {
  acknowledgeIntrusionFrame,
  acknowledgeMatchFrame,
  getAllSubjectProfiles,
  markIntrusionFramesExported,
  markMatchFramesExported,
  readNewestIntrusionFrames,
  readNewestMatchFrames,
  updateIntrusionFrameNotes,
  updateMatchFrameNotes,
  type IntrusionFrameDB,
  type MatchFrameDB,
  type SubjectProfileDB,
} from '@/lib/client-db';

// =============================================================================
// Types
// =============================================================================

interface Alert {
  id: string;
  stream_id: string;
  alert_type: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  message: string;
  acknowledged: boolean;
  acknowledged_at: string | null;
  created_at: string;
}

interface AnalysisResult {
  id: string;
  stream_id: string;
  concern_level: 'none' | 'low' | 'medium' | 'high' | 'critical';
  description: string;
  model_used: string;
  processing_time_ms: number;
  created_at: string;
}

type ViewMode = 'local' | 'alerts' | 'analysis';
type FilterSeverity = 'all' | 'info' | 'low' | 'medium' | 'high' | 'critical';

type LocalFilterType = 'all' | 'alerts' | 'lost_found' | 'intrusions' | 'wildlife';
type LocalTimelineSeverity = FilterSeverity;

interface LocalTimelineEvent {
  id: string;
  type: 'alert' | 'lost_found' | 'intrusion' | 'wildlife';
  timestamp: number;
  acknowledged: boolean;
  severity: LocalTimelineSeverity;
  title: string;
  description: string;
  thumbnailData?: string;
  meta?: Record<string, any>;
}

// =============================================================================
// Helpers
// =============================================================================

const severityColors: Record<string, { bg: string; text: string; border: string }> = {
  info: { bg: 'bg-blue-500/20', text: 'text-blue-400', border: 'border-blue-500/30' },
  low: { bg: 'bg-green-500/20', text: 'text-green-400', border: 'border-green-500/30' },
  medium: { bg: 'bg-yellow-500/20', text: 'text-yellow-400', border: 'border-yellow-500/30' },
  high: { bg: 'bg-orange-500/20', text: 'text-orange-400', border: 'border-orange-500/30' },
  critical: { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500/30' },
  none: { bg: 'bg-slate-500/20', text: 'text-slate-400', border: 'border-slate-500/30' },
};

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();

  // Less than 1 minute
  if (diff < 60 * 1000) return 'Just now';

  // Less than 1 hour
  if (diff < 60 * 60 * 1000) {
    const mins = Math.floor(diff / (60 * 1000));
    return `${mins} min${mins > 1 ? 's' : ''} ago`;
  }

  // Less than 24 hours
  if (diff < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(diff / (60 * 60 * 1000));
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  }

  // Otherwise show full date
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// =============================================================================
// Component
// =============================================================================

export default function HistoryPage() {
  // Pictures past their age are deleted before the watch's alerts show their rows.
  const [picturesSwept, setPicturesSwept] = useState(false);
  useEffect(() => {
    let alive = true;
    void sweepPicturesByAge().catch(() => undefined).then(() => {
      if (alive) setPicturesSwept(true);
    });
    void useMonitoringStore.getState().hydrateAlerts();
    return () => {
      alive = false;
    };
  }, []);

  const [viewMode, setViewMode] = useState<ViewMode>('alerts');
  const [filter, setFilter] = useState<FilterSeverity>('all');
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [analysisResults, setAnalysisResults] = useState<AnalysisResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const savedAlerts = useMonitoringStore((s) => s.alerts);
  const localAlerts = useMemo(() => (picturesSwept ? savedAlerts : []), [picturesSwept, savedAlerts]);
  const localAlertById = useMemo(() => new Map(localAlerts.map((alert) => [alert.id, alert])), [localAlerts]);
  const acknowledgeLocalAlert = useMonitoringStore((s) => s.acknowledgeAlert);
  const sightings = useAnimalAlertStore((s) => s.detectionHistory);
  const exportSettingsJson = useSettingsStore((s) => s.exportSettings);

  const [isStaticDeployment, setIsStaticDeployment] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localFilter, setLocalFilter] = useState<LocalFilterType>('all');
  const [localUnackOnly, setLocalUnackOnly] = useState(false);
  const [localQuery, setLocalQuery] = useState('');
  const [expandedEventKey, setExpandedEventKey] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [matchFrames, setMatchFrames] = useState<MatchFrameDB[]>([]);
  const [intrusionFrames, setIntrusionFrames] = useState<IntrusionFrameDB[]>([]);
  const [subjects, setSubjects] = useState<SubjectProfileDB[]>([]);

  const [exportIncludeFullFrames, setExportIncludeFullFrames] = useState(false);
  const [exportOnlyUnexportedFrames, setExportOnlyUnexportedFrames] = useState(true);
  const [exportCompressGzip, setExportCompressGzip] = useState(false);
  const [exportMarkExported, setExportMarkExported] = useState(true);
  const [isExportingLocal, setIsExportingLocal] = useState(false);

  // Quiet: another tab saved or marked an alert, and the list takes it in
  // place, with no loading wheel over it. A read that began before an edit
  // this page saved (Mark Exported, a note) could hold the frames as they were
  // before it, so its answer is set aside and the frames are read again.
  const localEdits = useRef(0);
  const [localReady, setLocalReady] = useState(false);
  const loadLocalData = useCallback(async (quiet = false) => {
    if (!quiet) setLocalLoading(true);
    setLocalError(null);

    try {
      for (;;) {
        const edits = localEdits.current;
        const [matches, intrusions, profiles] = await Promise.all([
          // These reads throw when the browser will not read the saved frames,
          // so a list that could not be read is never shown, or marked, as empty.
          readNewestMatchFrames(250),
          readNewestIntrusionFrames(250),
          getAllSubjectProfiles(),
        ]);
        if (edits !== localEdits.current) continue;
        setMatchFrames(matches);
        setIntrusionFrames(intrusions);
        setSubjects(profiles);
        setLocalReady(true);
        break;
      }
    } catch (err) {
      setLocalError('Failed to load local timeline data');
    } finally {
      if (!quiet) setLocalLoading(false);
    }
  }, []);

  useEffect(() => onAlertsChanged(() => { void loadLocalData(true); }), [loadLocalData]);

  // Opening History marks the alerts that were new when it opened as seen,
  // once for each opening: an alert that arrives while it is open stays new,
  // even while its list is still being read, so a tab left on History never
  // silences a running watch. The device's alerts are on Local Timeline, so
  // History opens there when the device holds new alerts, and marks them once
  // that list has been read; a list that could not be read marks nothing. The
  // server's Alerts stays one press away.
  const { status: alertsStatus, newAlerts, readAgain } = useDeviceAlerts();
  // null until the alerts are first read; then the alerts this opening marks, none once marked.
  const toMark = useRef<DeviceAlert[] | null>(null);
  // Alerts read before History opened are the opening's. Alerts first read
  // after it, once another tab has changed them, may hold one that came
  // later, and no clock tells which: that opening marks nothing.
  const readyAtOpening = useRef(alertsStatus === 'ready');
  const changedSinceOpening = useRef(false);
  useEffect(() => onTabMessage((message) => {
    if (message.type === 'alerts-changed') changedSinceOpening.current = true;
  }), []);
  useEffect(() => {
    if (toMark.current !== null || alertsStatus !== 'ready') return;
    toMark.current = newAlerts;
    if (newAlerts.length > 0) setViewMode('local');
  }, [alertsStatus, newAlerts]);
  useEffect(() => {
    const opening = toMark.current;
    if (!opening || opening.length === 0 || viewMode !== 'local' || !localReady) return;
    toMark.current = [];
    if (!readyAtOpening.current && changedSinceOpening.current) return;
    void markSeen(opening).then(() => readAgain());
  }, [alertsStatus, newAlerts, readAgain, viewMode, localReady]);

  useEffect(() => {
    // Detect static deployments (GitHub Pages, Pages.dev, etc) and default to local timeline.
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const isStatic = isStaticMode() ||
      hostname === 'safeos.sh' ||
      hostname.endsWith('.github.io') ||
      hostname.endsWith('.pages.dev');

    setIsStaticDeployment(isStatic);
    // A link to the Local Timeline (LOCAL_TIMELINE_HREF) opens History there.
    const linkedLocal = new URLSearchParams(window.location.search).get('view') === 'local';
    if (isStatic || linkedLocal) {
      setViewMode('local');
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'local') {
      loadLocalData();
      return;
    }

    fetchData();
  }, [viewMode, loadLocalData]);

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);

    // Skip API calls in static mode (GitHub Pages deployment)
    // Check both the utility function and directly check hostname
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const isStatic = isStaticMode() ||
      hostname === 'safeos.sh' ||
      hostname.endsWith('.github.io') ||
      hostname.endsWith('.pages.dev');

    if (isStatic) {
      console.log('[History] Static mode detected, skipping API calls');
      setAlerts([]);
      setAnalysisResults([]);
      setIsLoading(false);
      return;
    }

    try {
      if (viewMode === 'alerts') {
        const response = await fetch('/api/alerts?limit=100');
        const data = await response.json();
        if (data.success) {
          setAlerts(data.data);
        }
      } else {
        const response = await fetch('/api/analysis?limit=100');
        const data = await response.json();
        if (data.success) {
          setAnalysisResults(data.data);
        }
      }
    } catch (err) {
      setError('Failed to fetch data');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredAlerts = filter === 'all'
    ? alerts
    : alerts.filter((a) => a.severity === filter);

  const filteredAnalysis = filter === 'all'
    ? analysisResults
    : analysisResults.filter((a) => a.concern_level === filter);

  const subjectNameById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  const localTimelineEvents = useMemo<LocalTimelineEvent[]>(() => {
    const events: LocalTimelineEvent[] = [];

    for (const alert of localAlerts) {
      // A card whose event repeated is listed at its newest alert. A time
      // that does not parse is read by the alerts' own rule, and a card with
      // none is listed after every dated one.
      const shown = Date.parse(cardTime(alert) ?? '');
      const ts = Number.isFinite(shown) ? shown : recordTime(alert) ?? Number.NEGATIVE_INFINITY;

      // A Motion, Sound or Picture change alert is listed by its kind and level, with its picture;
      // a Lost and Found sighting by its question, with no level.
      const kind = kindOfAlert(alert);
      const sighting = kind === 'sighting';

      events.push({
        id: alert.id,
        type: 'alert',
        timestamp: ts,
        acknowledged: alert.acknowledged,
        severity: (alert.severity as LocalTimelineSeverity) || 'info',
        title: sighting ? sightingQuestion(petNameOf(alert)) : kind ? kindWords(kind) : 'Monitoring Alert',
        description: sighting ? '' : kind ? [levelWords(alert.severity), alert.zone].filter(Boolean).join(' ') : alert.message,
        thumbnailData: alert.thumbnailUrl?.startsWith('data:') ? alert.thumbnailUrl : undefined,
        meta: {
          streamId: alert.streamId,
          alertType: alert.alertType,
          ...(sighting ? { sighting: true, subjectId: alert.subjectId } : {}),
        },
      });
    }

    // Frames an earlier version saved for each check: their own thumbnail beside the sighting's
    // question. The score each was saved with stays as data and is not shown.
    for (const frame of matchFrames) {
      const subjectName = subjectNameById.get(frame.subjectId);

      events.push({
        id: frame.id,
        type: 'lost_found',
        timestamp: frame.timestamp,
        acknowledged: frame.acknowledged,
        severity: 'info',
        title: sightingQuestion(petNameOf({ subjectName })),
        description: '',
        thumbnailData: frame.thumbnailData,
        meta: {
          subjectId: frame.subjectId,
          exported: frame.exported,
          notes: frame.notes,
        },
      });
    }

    for (const frame of intrusionFrames) {
      const excess = Math.max(0, (frame.personCount ?? 0) - (frame.allowedCount ?? 0));
      const severity: LocalTimelineSeverity = excess >= 2 ? 'critical' : excess >= 1 ? 'high' : 'medium';

      events.push({
        id: frame.id,
        type: 'intrusion',
        timestamp: frame.timestamp,
        acknowledged: frame.acknowledged,
        severity,
        title: 'Security Intrusion',
        description: `${peopleInView(frame.personCount ?? 0)}.${excess > 0 ? ` ${moreThanWatchAllows}` : ''}`,
        thumbnailData: frame.thumbnailData,
        meta: {
          personCount: frame.personCount,
          allowedCount: frame.allowedCount,
          exported: frame.exported,
          notes: frame.notes,
        },
      });
    }

    for (const sighting of sightings) {
      const animal = sighting.type === 'unknown_animal' ? 'animal' : sighting.type;
      events.push({
        id: sighting.id,
        type: 'wildlife',
        timestamp: sighting.timestamp,
        acknowledged: sighting.acknowledged,
        severity: sighting.dangerLevel === 'extreme' ? 'critical'
          : sighting.dangerLevel === 'high' ? 'high'
            : sighting.dangerLevel === 'medium' ? 'medium' : 'low',
        title: `Looks like ${/^[aeiou]/.test(animal) ? 'an' : 'a'} ${animal}`,
        description: 'Wildlife',
        thumbnailData: sighting.frameData,
      });
    }

    events.sort((a, b) => b.timestamp - a.timestamp);

    const filteredByType = localFilter === 'all'
      ? events
      : events.filter((e) => (localFilter === 'alerts'
        ? e.type === 'alert' && !e.meta?.sighting
        : localFilter === 'lost_found'
          ? e.type === 'lost_found' || Boolean(e.meta?.sighting)
          : localFilter === 'wildlife'
            ? e.type === 'wildlife'
            : e.type === 'intrusion'));

    const filteredByAck = localUnackOnly
      ? filteredByType.filter((e) => !e.acknowledged)
      : filteredByType;

    const query = localQuery.trim().toLowerCase();
    if (!query) return filteredByAck;

    return filteredByAck.filter((e) => {
      const haystack = [
        e.title,
        e.description,
        e.type,
        String(e.meta?.notes ?? ''),
        String(e.meta?.subjectId ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [intrusionFrames, localAlerts, localFilter, localQuery, localUnackOnly, matchFrames, sightings, subjectNameById]);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const exportLocalBundle = async () => {
    setIsExportingLocal(true);
    setLocalError(null);

    try {
      const settings = JSON.parse(exportSettingsJson());
      const date = new Date().toISOString().slice(0, 10);

      const selectedMatchFrames = exportOnlyUnexportedFrames
        ? matchFrames.filter((f) => !f.exported)
        : matchFrames;

      const selectedIntrusionFrames = exportOnlyUnexportedFrames
        ? intrusionFrames.filter((f) => !f.exported)
        : intrusionFrames;

      const matchExport = exportIncludeFullFrames
        ? selectedMatchFrames
        : selectedMatchFrames.map(({ frameData, ...rest }) => rest);

      const intrusionExport = exportIncludeFullFrames
        ? selectedIntrusionFrames
        : selectedIntrusionFrames.map(({ frameData, ...rest }) => rest);

      // Wildlife's sightings, under the same picture and incremental choices.
      const selectedSightings = exportOnlyUnexportedFrames
        ? sightings.filter((s) => !s.exported)
        : sightings;
      const sightingExport = exportIncludeFullFrames
        ? selectedSightings
        : selectedSightings.map(({ frameData, ...rest }) => rest);

      const payload = {
        version: 1,
        generatedAt: new Date().toISOString(),
        settings,
        alerts: savedAlerts,
        lostFound: {
          subjects,
          matchFrames: matchExport,
        },
        security: {
          intrusionFrames: intrusionExport,
        },
        wildlife: {
          sightings: sightingExport,
        },
      };

      const json = JSON.stringify(payload, null, 2);

      const gzipSupported = typeof window !== 'undefined' && 'CompressionStream' in window;
      if (exportCompressGzip && gzipSupported) {
        const stream = new (window as any).CompressionStream('gzip');
        const writer = stream.writable.getWriter();
        writer.write(new TextEncoder().encode(json));
        await writer.close();
        const gzBlob = await new Response(stream.readable).blob();
        downloadBlob(gzBlob, `safeos-local-bundle-${date}.json.gz`);
      } else {
        downloadBlob(new Blob([json], { type: 'application/json' }), `safeos-local-bundle-${date}.json`);
      }

      if (exportMarkExported) {
        const matchIds = selectedMatchFrames.map((f) => f.id);
        const intrusionIds = selectedIntrusionFrames.map((f) => f.id);
        const sightingIds = selectedSightings.map((s) => s.id);
        if (sightingIds.length > 0) useAnimalAlertStore.getState().markDetectionsExported(sightingIds);

        await Promise.all([
          matchIds.length > 0 ? markMatchFramesExported(matchIds) : Promise.resolve(),
          intrusionIds.length > 0 ? markIntrusionFramesExported(intrusionIds) : Promise.resolve(),
        ]);
        // A quiet read that began before these marks were saved holds the frames as they were.
        localEdits.current += 1;

        if (matchIds.length > 0) {
          const matchIdSet = new Set(matchIds);
          setMatchFrames((prev) => prev.map((f) => (matchIdSet.has(f.id) ? { ...f, exported: true } : f)));
        }

        if (intrusionIds.length > 0) {
          const intrusionIdSet = new Set(intrusionIds);
          setIntrusionFrames((prev) => prev.map((f) => (intrusionIdSet.has(f.id) ? { ...f, exported: true } : f)));
        }
      }
    } catch (err) {
      setLocalError('Export failed. Please try again.');
    } finally {
      setIsExportingLocal(false);
    }
  };

  const loading = viewMode === 'local' ? localLoading : isLoading;
  const activeError = viewMode === 'local' ? localError : error;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* An alert's picture, opened large over History */}
      <PictureDialogHost />
      {/* Header */}
      <header className="p-4 sm:p-6 border-b border-slate-700/50">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors" aria-label="Go back to dashboard">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </Link>
            <h1 className="type-headline text-white">History</h1>
          </div>

          <button
            onClick={() => (viewMode === 'local' ? loadLocalData() : fetchData())}
            className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        {/* Tabs & Filters */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          {/* The three views: one row, each view's words on one line. Where
              the row is wider than its place it scrolls inside itself, with
              the shared row's two arrows. */}
          <ViewRow className="bg-slate-800 rounded-lg [&>div]:gap-0">
            <button
              onClick={() => setViewMode('local')}
              className={`px-4 py-2 rounded-md whitespace-nowrap transition-colors ${viewMode === 'local'
                  ? 'type-key bg-slate-700 text-white'
                  : 'type-key-rest text-slate-400 hover:text-white'
                }`}
            >
              Local Timeline
            </button>
            <button
              onClick={() => setViewMode('alerts')}
              className={`px-4 py-2 rounded-md whitespace-nowrap transition-colors ${viewMode === 'alerts'
                  ? 'type-key bg-slate-700 text-white'
                  : 'type-key-rest text-slate-400 hover:text-white'
                }`}
              disabled={isStaticDeployment}
            >
              Alerts
            </button>
            <button
              onClick={() => setViewMode('analysis')}
              className={`px-4 py-2 rounded-md whitespace-nowrap transition-colors ${viewMode === 'analysis'
                  ? 'type-key bg-slate-700 text-white'
                  : 'type-key-rest text-slate-400 hover:text-white'
                }`}
              disabled={isStaticDeployment}
            >
              Analysis Results
            </button>
          </ViewRow>

          {/* Filters */}
          {viewMode === 'local' ? (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="type-word text-slate-400">Type:</span>
                <select
                  value={localFilter}
                  onChange={(e) => setLocalFilter(e.target.value as LocalFilterType)}
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white type-body focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">All</option>
                  <option value="alerts">Alerts</option>
                  <option value="lost_found">Lost &amp; Found</option>
                  <option value="intrusions">Intrusions</option>
                  <option value="wildlife">Wildlife</option>
                </select>
              </div>
              <label className="flex items-center gap-2 type-body text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={localUnackOnly}
                  onChange={(e) => setLocalUnackOnly(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
                Unacknowledged only
              </label>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="type-word text-slate-400">Filter:</span>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as FilterSeverity)}
                className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white type-body focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="info">Info</option>
              </select>
            </div>
          )}
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-slate-600 border-t-emerald-500 rounded-full animate-spin" />
          </div>
        ) : activeError ? (
          <div className="text-center py-20">
            <p className="text-red-400">{activeError}</p>
            <button
              onClick={() => (viewMode === 'local' ? loadLocalData() : fetchData())}
              className="mt-4 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
            >
              Try Again
            </button>
          </div>
        ) : viewMode === 'local' ? (
          <div className="space-y-6">
            {/* Export */}
            <section className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="type-entry text-white">Offline Export</h2>
                  <p className="type-word text-slate-400">
                    Download a local-first bundle (settings + alerts + saved frames) for backups or sharing.
                  </p>
                </div>
                <button
                  onClick={exportLocalBundle}
                  disabled={isExportingLocal}
                  className="type-key px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg transition-colors disabled:opacity-50"
                >
                  {isExportingLocal
                    ? 'Exporting…'
                    : exportCompressGzip
                      ? 'Download Bundle (.json.gz)'
                      : 'Download Bundle (.json)'}
                </button>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row gap-4">
                <label
                  className="flex items-center gap-2 type-body text-slate-300 select-none"
                  title="Only include frames that are not yet marked as exported (useful for incremental backups)."
                >
                  <input
                    type="checkbox"
                    checked={exportOnlyUnexportedFrames}
                    onChange={(e) => setExportOnlyUnexportedFrames(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  Only unexported frames (incremental)
                </label>
                <label
                  className="flex items-center gap-2 type-body text-slate-300 select-none"
                  title="Include full stored images (larger download). Disable for lightweight metadata-only exports."
                >
                  <input
                    type="checkbox"
                    checked={exportIncludeFullFrames}
                    onChange={(e) => setExportIncludeFullFrames(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  Include full frames (larger file)
                </label>
                <label
                  className="flex items-center gap-2 type-body text-slate-300 select-none"
                  title="Compress the export using gzip for smaller downloads (requires a modern browser)."
                >
                  <input
                    type="checkbox"
                    checked={exportCompressGzip}
                    onChange={(e) => setExportCompressGzip(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                    disabled={typeof window !== 'undefined' && !('CompressionStream' in window)}
                  />
                  Compress (gzip)
                </label>
                <label
                  className="flex items-center gap-2 type-body text-slate-300 select-none"
                  title="After a successful download, mark included frames as exported so future incremental exports don’t repeat them."
                >
                  <input
                    type="checkbox"
                    checked={exportMarkExported}
                    onChange={(e) => setExportMarkExported(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  Mark frames as exported
                </label>
              </div>

              {typeof window !== 'undefined' && !('CompressionStream' in window) && (
                <div className="mt-2 type-word text-slate-500">
                  Tip: gzip export requires a modern browser (CompressionStream API).
                </div>
              )}

              <div className="mt-3 type-word text-slate-500">
                {isStaticDeployment
                  ? 'This build keeps history on this device. The local timeline works offline.'
                  : 'Local timeline works offline; remote history requires the API.'}
              </div>
            </section>

            {/* Timeline */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  value={localQuery}
                  onChange={(e) => setLocalQuery(e.target.value)}
                  placeholder="Search events, notes, subjects…"
                  className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white type-body focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  aria-label="Search local timeline"
                />
                {localQuery.trim().length > 0 && (
                  <button
                    onClick={() => setLocalQuery('')}
                    className="px-4 py-2 bg-slate-700/50 text-slate-200 rounded-lg hover:bg-slate-700 transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>

              {localTimelineEvents.length === 0 ? (
                <div className="text-center py-20">
                  <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-800 flex items-center justify-center">
                    <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <p className="type-entry text-slate-400">No local events yet</p>
                  <p className="type-body text-slate-500 mt-1">Start monitoring or enable Lost &amp; Found/Security to record events offline</p>
                </div>
              ) : (
                <div role="list" className="space-y-3">
                {localTimelineEvents.map((event) => {
                  const colors = severityColors[event.severity];
                  const eventKey = `${event.type}:${event.id}`;
                  const isExpanded = expandedEventKey === eventKey;
                  const exported = Boolean(event.meta?.exported);

                  const acknowledgeEvent = async () => {
                    try {
                      if (event.type === 'alert') {
                        acknowledgeLocalAlert(event.id);
                        return;
                      }

                      if (event.type === 'wildlife') {
                        useAnimalAlertStore.getState().acknowledgeDetection(event.id);
                        return;
                      }

                      if (event.type === 'lost_found') {
                        await acknowledgeMatchFrame(event.id);
                        localEdits.current += 1;
                        setMatchFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, acknowledged: true } : f));
                        return;
                      }

                      await acknowledgeIntrusionFrame(event.id);
                      localEdits.current += 1;
                      setIntrusionFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, acknowledged: true } : f));
                    } catch {
                      setLocalError('Failed to acknowledge item');
                    }
                  };

                  const toggleDetails = () => {
                    if (isExpanded) {
                      setExpandedEventKey(null);
                      return;
                    }
                    setExpandedEventKey(eventKey);
                    setNotesDraft(String(event.meta?.notes ?? ''));
                  };

                  const saveNotes = async () => {
                    if (!(event.type === 'lost_found' || event.type === 'intrusion')) return;
                    setIsSavingNotes(true);
                    setLocalError(null);

                    try {
                      if (event.type === 'lost_found') {
                        await updateMatchFrameNotes(event.id, notesDraft);
                        localEdits.current += 1;
                        setMatchFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, notes: notesDraft } : f));
                      } else {
                        await updateIntrusionFrameNotes(event.id, notesDraft);
                        localEdits.current += 1;
                        setIntrusionFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, notes: notesDraft } : f));
                      }
                    } catch {
                      setLocalError('Failed to save notes');
                    } finally {
                      setIsSavingNotes(false);
                    }
                  };

                  const markThisExported = async () => {
                    if (!(event.type === 'lost_found' || event.type === 'intrusion')) return;
                    setLocalError(null);

                    try {
                      if (event.type === 'lost_found') {
                        await markMatchFramesExported([event.id]);
                        setMatchFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, exported: true } : f));
                      } else {
                        await markIntrusionFramesExported([event.id]);
                        setIntrusionFrames((prev) => prev.map((f) => f.id === event.id ? { ...f, exported: true } : f));
                      }
                    } catch {
                      setLocalError('Failed to mark exported');
                    }
                  };

                  // A watch alert that keeps a picture: its thumbnail, its kind and level, the date
                  // and the time, and Open picture; the row's own keys stay.
                  const watchAlert = event.type === 'alert' ? localAlertById.get(event.id) : undefined;
                  if (watchAlert && kindOfAlert(watchAlert)) {
                    return (
                      <div key={`${event.type}-${event.id}`} role="listitem" className="alert-history-row" data-history-row="">
                        <PictureBlock alert={watchAlert} form="row" />
                        <div className="alert-history-row__open">
                          <OpenPictureKey alert={watchAlert} withDate />
                        </div>
                        <div className="alert-history-row__foot">
                          <span className="alert-history-row__state">
                            {event.acknowledged ? 'Acknowledged' : 'Unacknowledged'}
                          </span>
                          <KeyRow className="alert-history-row__keys">
                            <button type="button" className="alert-pictures-key" onClick={toggleDetails} aria-expanded={isExpanded}>
                              {isExpanded ? 'Hide' : 'Details'}
                            </button>
                            {!event.acknowledged && (
                              <button type="button" className="alert-pictures-key" onClick={acknowledgeEvent}>
                                Acknowledge
                              </button>
                            )}
                          </KeyRow>
                        </div>
                        {isExpanded && (
                          <div className="alert-history-row__details">
                            <p>Type: {event.type}</p>
                            <p>ID: {event.id}</p>
                            <p>Stream: {String(event.meta?.streamId ?? 'local')}</p>
                          </div>
                        )}
                      </div>
                    );
                  }

                  // A frame an earlier version saved for a Lost & Found check: its thumbnail and the
                  // sighting's question, with no level and no score.
                  const earlierFrame = event.type === 'lost_found';

                  return (
                    <div
                      key={`${event.type}-${event.id}`}
                      role="listitem"
                      className={`p-4 rounded-xl border ${colors.border} ${colors.bg}`}
                      {...(earlierFrame ? { 'data-history-row': '', 'data-earlier-frame': '' } : {})}
                    >
                      <div className="flex items-start gap-4">
                        {event.thumbnailData && (
                          <div className="w-20 h-20 rounded-lg bg-slate-900/50 border border-slate-700 overflow-hidden flex-shrink-0">
                            <img
                              src={event.thumbnailData}
                              alt={earlierFrame ? pictureName(false, event.timestamp) : `${event.title} thumbnail`}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              {!earlierFrame && (
                                <span className={`px-2 py-0.5 type-label rounded ${colors.text} ${colors.bg}`}>
                                  {event.severity.toUpperCase()}
                                </span>
                              )}
                              <span className="type-label text-white truncate">
                                {event.title}
                              </span>
                            </div>
                            <span className="type-word text-slate-500 whitespace-nowrap">
                              {Number.isFinite(event.timestamp) ? formatDate(new Date(event.timestamp).toISOString()) : null}
                            </span>
                          </div>

                          {event.description && (
                            <p className="type-word text-slate-200 mt-1">
                              {event.description}
                            </p>
                          )}

                          <div className="mt-2 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 type-word text-slate-500 truncate">
                              {event.acknowledged ? (
                                <span className="text-emerald-400">✓ Acknowledged</span>
                              ) : (
                                <span>Unacknowledged</span>
                              )}
                              {(event.type === 'lost_found' || event.type === 'intrusion') && (
                                <span className={`px-2 py-0.5 rounded ${exported ? 'bg-emerald-500/10 text-emerald-300' : 'bg-slate-700/30 text-slate-300'}`}>
                                  {exported ? 'Exported' : 'Not exported'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={toggleDetails}
                                className="px-3 py-1.5 type-key bg-slate-700/40 text-slate-200 rounded hover:bg-slate-700 transition-colors"
                              >
                                {isExpanded ? 'Hide' : 'Details'}
                              </button>
                              {!event.acknowledged && (
                                <button
                                  onClick={acknowledgeEvent}
                                  className="px-3 py-1.5 type-key bg-emerald-500/20 text-emerald-400 rounded hover:bg-emerald-500/30 transition-colors"
                                >
                                  Acknowledge
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="mt-3 pt-3 border-t border-slate-700/40 space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 type-word text-slate-400">
                                <div>
                                  <span className="text-slate-500">Type:</span> {event.type}
                                </div>
                                <div>
                                  <span className="text-slate-500">ID:</span> {event.id}
                                </div>
                                {event.type === 'alert' && (
                                  <>
                                    <div>
                                      <span className="text-slate-500">Stream:</span> {String(event.meta?.streamId ?? 'local')}
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Alert Type:</span> {String(event.meta?.alertType ?? 'n/a')}
                                    </div>
                                  </>
                                )}
                                {event.type === 'lost_found' && (
                                  <div>
                                    <span className="text-slate-500">Subject:</span> {String(event.meta?.subjectId ?? 'n/a')}
                                  </div>
                                )}
                                {event.type === 'intrusion' && (
                                  <>
                                    <div>
                                      <span className="text-slate-500">In view:</span> {String(event.meta?.personCount ?? 'n/a')}
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Allowed:</span> {String(event.meta?.allowedCount ?? 'n/a')}
                                    </div>
                                  </>
                                )}
                              </div>

                              {(event.type === 'lost_found' || event.type === 'intrusion') && (
                                <div className="space-y-2">
                                  <label className="block type-body text-slate-400">Notes</label>
                                  <textarea
                                    value={notesDraft}
                                    onChange={(e) => setNotesDraft(e.target.value)}
                                    rows={3}
                                    className="w-full px-3 py-2 bg-slate-900/50 border border-slate-700 rounded-lg text-white type-body focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    placeholder="Add context, what you did, outcomes…"
                                  />
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      onClick={saveNotes}
                                      disabled={isSavingNotes}
                                      className="px-3 py-1.5 type-key bg-emerald-500/20 text-emerald-300 rounded hover:bg-emerald-500/30 transition-colors disabled:opacity-60"
                                    >
                                      {isSavingNotes ? 'Saving…' : 'Save Notes'}
                                    </button>
                                    {!exported && (
                                      <button
                                        onClick={markThisExported}
                                        className="px-3 py-1.5 type-key bg-slate-700/40 text-slate-200 rounded hover:bg-slate-700 transition-colors"
                                      >
                                        Mark Exported
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              )}
            </section>
          </div>
        ) : viewMode === 'alerts' ? (
          <div className="space-y-3">
            {filteredAlerts.length === 0 ? (
              <div className="text-center py-20">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-800 flex items-center justify-center">
                  <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                </div>
                <p className="type-entry text-slate-400">No alerts yet</p>
                <p className="type-body text-slate-500 mt-1">Alerts will appear here when detected</p>
              </div>
            ) : (
              filteredAlerts.map((alert) => {
                const colors = severityColors[alert.severity];

                const handleAcknowledge = async () => {
                  try {
                    await fetch(`/api/alerts/${alert.id}/acknowledge`, { method: 'POST' });
                    setAlerts(prev => prev.map(a =>
                      a.id === alert.id ? { ...a, acknowledged: true, acknowledged_at: new Date().toISOString() } : a
                    ));
                  } catch (err) {
                    console.error('Failed to acknowledge:', err);
                  }
                };

                const handleDelete = async () => {
                  try {
                    await fetch(`/api/alerts/${alert.id}`, { method: 'DELETE' });
                    setAlerts(prev => prev.filter(a => a.id !== alert.id));
                  } catch (err) {
                    console.error('Failed to delete:', err);
                  }
                };

                return (
                  <div
                    key={alert.id}
                    className={`p-4 rounded-xl border ${colors.border} ${colors.bg} group`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`px-2 py-0.5 type-label rounded ${colors.text} ${colors.bg}`}>
                            {alert.severity.toUpperCase()}
                          </span>
                          <span className="type-word text-slate-500">{alert.alert_type}</span>
                        </div>
                        <p className="text-white">{alert.message}</p>
                        <p className="type-word text-slate-500 mt-1">
                          {formatDate(alert.created_at)}
                          {alert.acknowledged && (
                            <span className="ml-2 text-emerald-400">
                              ✓ Acknowledged
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        {!alert.acknowledged && (
                          <button
                            onClick={handleAcknowledge}
                            className="px-3 py-1.5 type-key bg-emerald-500/20 text-emerald-400 rounded hover:bg-emerald-500/30 transition-colors"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          onClick={handleDelete}
                          className="p-1.5 rounded hover:bg-slate-700 text-slate-500 hover:text-red-400 transition-colors"
                          aria-label="Delete alert"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M18 6L6 18M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredAnalysis.length === 0 ? (
              <div className="text-center py-20">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-800 flex items-center justify-center">
                  <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                </div>
                <p className="type-entry text-slate-400">No analysis results yet</p>
                <p className="type-body text-slate-500 mt-1">Start monitoring to see AI analysis</p>
              </div>
            ) : (
              filteredAnalysis.map((result) => {
                const colors = severityColors[result.concern_level];
                return (
                  <div
                    key={result.id}
                    className="p-4 rounded-xl border border-slate-700 bg-slate-800/50"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`px-2 py-0.5 type-label rounded ${colors.text} ${colors.bg}`}>
                            {result.concern_level.toUpperCase()}
                          </span>
                          <span className="type-word text-slate-500">
                            {result.model_used} • {result.processing_time_ms}ms
                          </span>
                        </div>
                        <p className="text-white">{result.description}</p>
                        <p className="type-word text-slate-500 mt-1">
                          {formatDate(result.created_at)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Stats */}
        {!loading && !activeError && (
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/50 text-center">
              <p className="type-numeral text-white">
                {viewMode === 'local'
                  ? localTimelineEvents.length
                  : viewMode === 'alerts'
                    ? alerts.length
                    : analysisResults.length}
              </p>
              <p className="type-word text-slate-400">Total</p>
            </div>
            <div className="p-4 bg-red-500/10 rounded-xl border border-red-500/30 text-center">
              <p className="type-numeral text-red-400">
                {viewMode === 'local'
                  ? localTimelineEvents.filter((e) => e.severity === 'critical' || e.severity === 'high').length
                  : viewMode === 'alerts'
                    ? alerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length
                    : analysisResults.filter((a) => a.concern_level === 'critical' || a.concern_level === 'high').length}
              </p>
              <p className="type-word text-red-400/70">Critical/High</p>
            </div>
            <div className="p-4 bg-yellow-500/10 rounded-xl border border-yellow-500/30 text-center">
              <p className="type-numeral text-yellow-400">
                {viewMode === 'local'
                  ? localTimelineEvents.filter((e) => e.severity === 'medium').length
                  : viewMode === 'alerts'
                    ? alerts.filter((a) => a.severity === 'medium').length
                    : analysisResults.filter((a) => a.concern_level === 'medium').length}
              </p>
              <p className="type-word text-yellow-400/70">Medium</p>
            </div>
            <div className="p-4 bg-green-500/10 rounded-xl border border-green-500/30 text-center">
              <p className="type-numeral text-green-400">
                {viewMode === 'local'
                  ? localTimelineEvents.filter((e) => !e.acknowledged).length
                  : viewMode === 'alerts'
                    ? alerts.filter((a) => !a.acknowledged).length
                    : analysisResults.filter((a) => a.concern_level === 'none' || a.concern_level === 'low').length}
              </p>
              <p className="type-word text-green-400/70">
                {viewMode === 'local'
                  ? 'Unacknowledged'
                  : viewMode === 'alerts'
                    ? 'Pending'
                    : 'Low/None'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
