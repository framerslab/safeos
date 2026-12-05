/**
 * History
 *
 * Every alert this device keeps, newest first, in the readable look: the
 * watch's alerts with their pictures, Lost and Found's sightings and the
 * frames an earlier version saved, People's frames and Wildlife's sightings.
 * The page reads top to bottom: the heading; the tabs, only while a server of
 * the person's own is connected; the kept line with Delete all alert
 * pictures; Show and the search field; Select and Clear history; the list;
 * then Download a copy.
 *
 * Every delete asks once, says what goes and how many, and says it cannot be
 * undone. A row leaves only once its store (or the server) has answered.
 *
 * @module app/history/page
 */

'use client';

import React, { useMemo, useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { getApiUrl, isStaticMode, onBackendConfigChanged } from '@/lib/env';
import { isServerSession, useAuthStore } from '@/stores/auth-store';
import { sameServer } from '@/lib/session-address';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { useAnimalAlertStore } from '@/stores/animal-alert-store';
import { cardTime } from '@/lib/alert-event';
import { kindOfAlert } from '@/lib/alert-pictures/rules';
import { dateAtTime, kindWords, levelWords, moreThanWatchAllows, peopleInView, pictureName, sightingQuestion } from '@/lib/alert-pictures/words';
import { petNameOf } from '@/lib/alert-pictures/pet-photo';
import { sweepPicturesByAge } from '@/lib/alert-pictures/keeper';
import { OpenPictureKey, PictureBlock } from '@/components/alert-pictures/PictureBlock';
import { PictureDialogHost } from '@/components/alert-pictures/PictureDialog';
import { KeyRow } from '@/components/alert-pictures/KeyRow';
import { ProblemGlyph } from '@/components/alert-pictures/Glyphs';
import { recordTime } from '@/lib/alert-groups';
import { markSeen, onAlertsChanged, useDeviceAlerts } from '@/lib/device-alerts';
import type { DeviceAlert } from '@/lib/alert-groups';
import { onTabMessage } from '@/lib/tab-channel';
import { useSettingsStore } from '@/stores/settings-store';
import {
  acknowledgeIntrusionFrame,
  acknowledgeMatchFrame,
  getAllSubjectProfiles,
  getDatabaseNotice,
  markIntrusionFramesExported,
  markMatchFramesExported,
  readAllIntrusionFrames,
  readAllMatchFrames,
  readNewestIntrusionFrames,
  readNewestMatchFrames,
  updateIntrusionFrameNotes,
  updateMatchFrameNotes,
  type IntrusionFrameDB,
  type MatchFrameDB,
  type SubjectProfileDB,
} from '@/lib/client-db';
import {
  CANCEL, CLEAR_COUNT_FAILED, CLEAR_FAILED, CLEAR_HISTORY, CLEAR_LEAD, CLEAR_STAYS, DATA_ON_THIS_DEVICE, DELETE_ALERT, DELETE_RESULT,
  DELETING, ONE_ALONE, ONE_FAILED, ONE_FAILED_SERVER, ONE_OFFLINE, ONE_ON_SERVER, ONE_RESULT_FAILED_SERVER, ONE_WITH_PICTURE,
  RELOAD_FIRST, RESULT_ON_SERVER, TRY_AGAIN,
  SELECT, SELECT_NONE, SERVER_OFFLINE, SIGN_IN_TO_DELETE, TICK_TO_DELETE, allChoice, clearRefused, dayChoice,
  deleteAlertsKey, deleteEntries, deleteResultsKey, deleteSelectedOnServer, deleteSelectedQuestion, deletedAlerts, deletingAlerts,
  entriesFor, keepWords, keyOf, listChoice, noneRefused, olderThan, selectAll, selectedWords, someRefused, someRefusedOnServer, tickName,
  weekChoice, type ClearScope, type HistoryEntryRef, type HistorySource,
} from '@/lib/history-delete';
import { DeleteQuestion } from '@/components/history/DeleteQuestion';
import { KeptLine } from '@/components/history/KeptLine';
import { visitLength } from '@/lib/animal-visits';

// =============================================================================
// Types
// =============================================================================

interface ServerAlert {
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
  created_at: string;
}

type ServerView = 'alerts' | 'analysis';
type ViewMode = 'local' | ServerView;
type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

/** What Show lists on "On this device"; kept in the address as ?show=. */
const SHOW_CHOICES = [
  ['all', 'All alerts'],
  ['unacknowledged', 'Unacknowledged'],
  ['motion', 'Motion'],
  ['sound', 'Sound'],
  ['picture-change', 'Picture change'],
  ['lost-found', 'Lost and Found'],
  ['people', 'People'],
  ['wildlife', 'Animals'],
] as const;
type Show = (typeof SHOW_CHOICES)[number][0];
const SHOW_NONE: Record<Show, string> = {
  all: '', unacknowledged: 'unacknowledged', motion: 'Motion', sound: 'Sound', 'picture-change': 'Picture change',
  'lost-found': 'Lost and Found', people: 'People', wildlife: 'Animals',
};
const SERVER_SHOW = [
  ['all', 'All alerts'], ['unacknowledged', 'Unacknowledged'], ['critical', 'Critical'], ['high', 'High'],
  ['medium', 'Medium'], ['low', 'Low'], ['info', 'Info'],
] as const;
type ServerShow = (typeof SERVER_SHOW)[number][0];

interface LocalEvent extends HistoryEntryRef {
  key: string;
  acknowledged: boolean;
  severity: Severity;
  /** The row's kind in words: "Motion", "People", "Animals", or a sighting's question. */
  kind: string;
  /** Lost and Found rows carry no level. */
  level: string;
  description: string;
  show: Exclude<Show, 'all' | 'unacknowledged'> | null;
  hasPicture: boolean;
  thumbnailData?: string;
  notes?: string;
  exported?: boolean;
}

/** A server tab's row. */
interface ServerRow {
  key: string;
  id: string;
  acknowledged: boolean;
  severity: Severity;
  kind: string;
  description: string;
  timestamp: number;
}

const historyServerAddress = () => isStaticMode() ? null : getApiUrl();

function historySessionToken(state: ReturnType<typeof useAuthStore.getState>, address: string | null): string | null {
  return sameServer(state.sessionServerUrl, address) && isServerSession(state.sessionToken)
    ? state.sessionToken : null;
}

/** The tabs' order, for the arrow keys. */
const VIEW_TABS = [['local', 'On this device'], ['alerts', 'Server alerts'], ['analysis', 'Server analysis']] as const;

const timeWords = (at: number) => (Number.isFinite(at) ? dateAtTime(at) : '');
/** "Motion, Low, Nov 28, 2026 at 4:38:42 AM": what a row's keys and tick box are named for. */
const describe = (row: { kind: string; level: string; timestamp: number }) =>
  [row.kind, row.level, timeWords(row.timestamp)].filter(Boolean).join(', ');

const readShow = (): Show => {
  if (typeof window === 'undefined') return 'all';
  const value = new URLSearchParams(window.location.search).get('show');
  return (SHOW_CHOICES.find(([choice]) => choice === value)?.[0] ?? 'all') as Show;
};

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

  const [viewMode, setViewMode] = useState<ViewMode>('local');
  const serverAddress = useSyncExternalStore(onBackendConfigChanged, historyServerAddress, () => null);
  const serverToken = useAuthStore((state) => historySessionToken(state, serverAddress));
  const serverConnection = useMemo(() => ({ address: serverAddress, token: serverToken }), [serverAddress, serverToken]);
  const activeServer = useRef(serverConnection);
  const serverAbort = useRef<AbortController | null>(null);
  const hasServer = serverAddress !== null;
  const [serverShow, setServerShow] = useState<ServerShow>('all');
  const [serverAlerts, setServerAlerts] = useState<ServerAlert[]>([]);
  const [analysisResults, setAnalysisResults] = useState<AnalysisResult[]>([]);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const savedAlerts = useMonitoringStore((s) => s.alerts);
  const localAlerts = useMemo(() => (picturesSwept ? savedAlerts : []), [picturesSwept, savedAlerts]);
  const localAlertById = useMemo(() => new Map(localAlerts.map((alert) => [alert.id, alert])), [localAlerts]);
  const acknowledgeLocalAlert = useMonitoringStore((s) => s.acknowledgeAlert);
  const sightings = useAnimalAlertStore((s) => s.detectionHistory);
  const exportSettingsJson = useSettingsStore((s) => s.exportSettings);

  const [localLoading, setLocalLoading] = useState(true);
  const [localError, setLocalError] = useState(false);
  const [show, setShowState] = useState<Show>('all');
  const [query, setQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [matchFrames, setMatchFrames] = useState<MatchFrameDB[]>([]);
  const [intrusionFrames, setIntrusionFrames] = useState<IntrusionFrameDB[]>([]);
  const [subjects, setSubjects] = useState<SubjectProfileDB[]>([]);

  // Deleting
  const [notice, setNotice] = useState<string | null>(null);
  const blocked = notice !== null;
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState<{ key?: string; words: string } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [asking, setAsking] = useState<
    | { kind: 'one'; key: string }
    | { kind: 'selected'; keys: string[] }
    | null
  >(null);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const deletingNow = useRef<{ server: boolean; view: ViewMode } | null>(null);
  /** The tab on screen now, for a delete that settles after the person moved to another tab. */
  const viewNow = useRef<ViewMode>(viewMode);
  useEffect(() => { viewNow.current = viewMode; }, [viewMode]);
  const [clearing, setClearing] = useState(false);
  const [clearScope, setClearScope] = useState<ClearScope>('all');
  // What the device holds, read in full as the panel opens, and the time its age choices count at.
  const [kept, setKept] = useState<{ entries: HistoryEntryRef[]; at: number } | 'failed' | null>(null);
  const clearOpening = useRef(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const selectKey = useRef<HTMLButtonElement>(null);
  const selectAllKey = useRef<HTMLButtonElement>(null);
  const clearKey = useRef<HTMLButtonElement>(null);
  const legendRef = useRef<HTMLLegendElement>(null);
  const askedFrom = useRef<HTMLElement | null>(null);

  const [exportIncludeFullFrames, setExportIncludeFullFrames] = useState(false);
  const [exportOnlyUnexportedFrames, setExportOnlyUnexportedFrames] = useState(true);
  const [exportCompressGzip, setExportCompressGzip] = useState(false);
  const [exportMarkExported, setExportMarkExported] = useState(true);
  const [isExportingLocal, setIsExportingLocal] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [canCompress, setCanCompress] = useState(false);

  useEffect(() => {
    setShowState(readShow());
    setCanCompress(typeof window !== 'undefined' && 'CompressionStream' in window);
    setNotice(getDatabaseNotice());
    const onNotice = (event: Event) => setNotice(String((event as CustomEvent).detail ?? '') || getDatabaseNotice());
    window.addEventListener('safeos:database-status', onNotice);
    return () => window.removeEventListener('safeos:database-status', onNotice);
  }, []);

  const setShow = (next: Show) => {
    setShowState(next);
    const url = new URL(window.location.href);
    if (next === 'all') url.searchParams.delete('show');
    else url.searchParams.set('show', next);
    window.history.replaceState(window.history.state, '', url.toString());
  };

  // Quiet: another tab saved or marked an alert, and the list takes it in
  // place, with no loading shapes over it. A read that began before an edit
  // this page saved (a mark, a note) could hold the frames as they were
  // before it, so its answer is set aside and the frames are read again.
  const localEdits = useRef(0);
  const [localReady, setLocalReady] = useState(false);
  const loadLocalData = useCallback(async (quiet = false) => {
    if (!quiet) setLocalLoading(true);
    setLocalError(false);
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
    } catch {
      setLocalError(true);
    } finally {
      if (!quiet) setLocalLoading(false);
    }
  }, []);

  useEffect(() => onAlertsChanged(() => { void loadLocalData(true); }), [loadLocalData]);

  // Opening History marks the alerts that were new when it opened as seen,
  // once for each opening: an alert that arrives while it is open stays new,
  // even while its list is still being read, so a tab left on History never
  // silences a running watch. The device's alerts are "On this device", so
  // History opens there when the device holds new alerts, and marks them once
  // that list has been read; a list that could not be read marks nothing.
  const { status: alertsStatus, newAlerts, readAgain } = useDeviceAlerts();
  const toMark = useRef<DeviceAlert[] | null>(null);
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
    const view = new URLSearchParams(window.location.search).get('view');
    if (historyServerAddress() !== null && (view === 'alerts' || view === 'analysis')) setViewMode(view);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    serverAbort.current = controller;
    return () => controller.abort();
  }, [serverConnection]);

  // Drop the previous server's rows and actions when the address or signed-in session changes.
  useEffect(() => {
    if (activeServer.current === serverConnection) return;
    activeServer.current = serverConnection;
    setServerAlerts([]);
    setAnalysisResults([]);
    setServerError(null);
    setServerLoading(false);
    if (deletingNow.current?.server) {
      deletingNow.current = null;
      setDeleting(null);
    }
    if (viewMode !== 'local') {
      setAsking(null);
      setSelecting(false);
      setTicked(new Set());
      setProblem(null);
      setStatus('');
      askedFrom.current = null;
      if (!hasServer) setViewMode('local');
    }
  }, [serverConnection, hasServer, viewMode]);

  // Read shared settings again before each request or response, even if the tab has yet to hear
  // the change. Every request uses the destination and session captured together for these rows.
  const serverIsCurrent = useCallback(() => activeServer.current === serverConnection
    && historyServerAddress() === serverAddress
    && historySessionToken(useAuthStore.getState(), serverAddress) === serverToken
    && serverAbort.current?.signal.aborted === false, [serverConnection, serverAddress, serverToken]);

  const serverFetch = useCallback((path: string, method = 'GET') => {
    if (serverAddress === null || !serverIsCurrent()) return;
    return fetch(`${serverAddress}${path}`, {
      method,
      redirect: 'error',
      signal: serverAbort.current?.signal,
      ...(serverToken ? { headers: { 'X-Session-Token': serverToken } } : {}),
    });
  }, [serverAddress, serverToken, serverIsCurrent]);

  // Each read of a server tab is numbered: only the newest is shown, so a read for a tab the person
  // left never puts its rows or its error over the tab they are on. A row the server deleted moves
  // the deletes' count on: a read that began before it may still hold the row, and is set aside.
  const serverReads = useRef(0);
  const serverDeletes = useRef<Record<ServerView, number>>({ alerts: 0, analysis: 0 });
  const fetchServer = useCallback(async (mode: ViewMode) => {
    if (mode === 'local' || !serverIsCurrent()) return;
    const read = ++serverReads.current;
    const deletes = serverDeletes.current[mode];
    const current = () => read === serverReads.current && serverIsCurrent();
    setServerLoading(true);
    setServerError(null);
    try {
      const response = await serverFetch(mode === 'alerts' ? '/api/alerts?limit=100' : '/api/analysis?limit=100');
      if (!current() || !response) return;
      if (response.status === 401) {
        setServerError('Sign in to the server to see its alerts.');
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (!current() || deletes !== serverDeletes.current[mode]) return;
      if (mode === 'alerts') setServerAlerts(data.alerts ?? data.data ?? []);
      else setAnalysisResults(data.results ?? data.data ?? []);
    } catch {
      if (!current()) return;
      setServerError(typeof navigator !== 'undefined' && !navigator.onLine
        ? 'No connection to the server. Its alerts show again once you are online.'
        : 'The server’s alerts could not be read.');
    } finally {
      if (current()) setServerLoading(false);
    }
  }, [serverFetch, serverIsCurrent]);

  useEffect(() => {
    if (viewMode === 'local') {
      serverReads.current += 1;
      void loadLocalData();
    } else void fetchServer(viewMode);
  }, [viewMode, loadLocalData, fetchServer]);

  const subjectNameById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  // Every entry kept on this device that the list reads, newest first.
  const allLocal = useMemo<LocalEvent[]>(() => {
    const events: LocalEvent[] = [];
    for (const alert of localAlerts) {
      // A card whose event repeated is listed at its newest alert. A time
      // that does not parse is read by the alerts' own rule, and a card with
      // none is listed after every dated one.
      const shown = Date.parse(cardTime(alert) ?? '');
      const timestamp = Number.isFinite(shown) ? shown : recordTime(alert) ?? Number.NEGATIVE_INFINITY;
      const kind = kindOfAlert(alert);
      const sighting = kind === 'sighting';
      events.push({
        source: 'alert', id: alert.id, key: keyOf({ source: 'alert', id: alert.id }), timestamp,
        acknowledged: alert.acknowledged,
        severity: (alert.severity as Severity) || 'info',
        kind: sighting ? sightingQuestion(petNameOf(alert), alert.subjectKind) : kind ? kindWords(kind) : alert.message,
        level: sighting ? '' : levelWords(alert.severity),
        description: '',
        show: sighting ? 'lost-found' : kind === 'motion' ? 'motion' : kind === 'sound' ? 'sound' : kind === 'picture-change' ? 'picture-change' : null,
        hasPicture: Boolean(alert.pictureId),
      });
    }
    // Frames an earlier version saved for each check: their own picture beside the sighting's
    // question. The score each was saved with stays as data and is not shown.
    for (const frame of matchFrames) {
      events.push({
        source: 'lost_found', id: frame.id, key: keyOf({ source: 'lost_found', id: frame.id }), timestamp: frame.timestamp,
        acknowledged: frame.acknowledged, severity: 'info',
        kind: sightingQuestion(petNameOf({ subjectName: subjectNameById.get(frame.subjectId) })), level: '', description: '',
        show: 'lost-found', hasPicture: Boolean(frame.thumbnailData), thumbnailData: frame.thumbnailData,
        notes: frame.notes, exported: frame.exported,
      });
    }
    for (const frame of intrusionFrames) {
      const excess = Math.max(0, (frame.personCount ?? 0) - (frame.allowedCount ?? 0));
      const severity: Severity = excess >= 2 ? 'critical' : excess >= 1 ? 'high' : 'medium';
      events.push({
        source: 'intrusion', id: frame.id, key: keyOf({ source: 'intrusion', id: frame.id }), timestamp: frame.timestamp,
        acknowledged: frame.acknowledged, severity, kind: 'People', level: levelWords(severity),
        description: `${peopleInView(frame.personCount ?? 0)}.${excess > 0 ? ` ${moreThanWatchAllows}` : ''}`,
        show: 'people', hasPicture: Boolean(frame.thumbnailData), thumbnailData: frame.thumbnailData || undefined,
        notes: frame.notes, exported: frame.exported,
      });
    }
    for (const sighting of sightings) {
      const animal = sighting.type === 'unknown_animal' ? 'animal' : sighting.type;
      // Every kind is listed at one level and shows no level word: nothing rates how dangerous an
      // animal is. A visit of a minute or more says how long it stayed.
      const severity: Severity = 'low';
      const stayed = visitLength(sighting.timestamp, sighting.lastSeen);
      events.push({
        source: 'wildlife', id: sighting.id, key: keyOf({ source: 'wildlife', id: sighting.id }), timestamp: sighting.timestamp,
        acknowledged: sighting.acknowledged, severity, kind: 'Animals', level: '',
        description: `Looks like ${/^[aeiou]/.test(animal) ? 'an' : 'a'} ${animal}${stayed ? `. In view ${stayed.toLowerCase()}` : ''}`,
        show: 'wildlife', hasPicture: Boolean(sighting.frameData), thumbnailData: sighting.frameData,
      });
    }
    events.sort((a, b) => b.timestamp - a.timestamp);
    return events;
  }, [intrusionFrames, localAlerts, matchFrames, sightings, subjectNameById]);

  const shownLocal = useMemo(() => {
    const byShow = show === 'all' ? allLocal
      : show === 'unacknowledged' ? allLocal.filter((e) => !e.acknowledged)
        : allLocal.filter((e) => e.show === show);
    const words = query.trim().toLowerCase();
    if (!words) return byShow;
    return byShow.filter((e) => [e.kind, e.level, e.description, e.notes ?? ''].join(' ').toLowerCase().includes(words));
  }, [allLocal, query, show]);

  const serverRows = useMemo<ServerRow[]>(() => {
    const rows: ServerRow[] = viewMode === 'alerts'
      ? serverAlerts.map((a) => ({
        key: `server:${a.id}`, id: a.id, acknowledged: a.acknowledged, severity: a.severity,
        kind: a.alert_type ? a.alert_type.charAt(0).toUpperCase() + a.alert_type.slice(1) : 'Alert',
        description: a.message, timestamp: Date.parse(a.created_at),
      }))
      : analysisResults.map((r) => ({
        key: `analysis:${r.id}`, id: r.id, acknowledged: true,
        severity: (r.concern_level === 'none' ? 'info' : r.concern_level) as Severity,
        kind: 'Analysis', description: r.description, timestamp: Date.parse(r.created_at),
      }));
    return rows.filter((row) => serverShow === 'all' ? true
      : serverShow === 'unacknowledged' ? !row.acknowledged : row.severity === serverShow);
  }, [analysisResults, serverAlerts, serverShow, viewMode]);

  // The rows the tab shows, by key: what Select all ticks and the bar deletes.
  const shownKeys = useMemo(
    () => (viewMode === 'local' ? shownLocal.map((e) => e.key) : serverRows.map((r) => r.key)),
    [serverRows, shownLocal, viewMode],
  );

  // A Show choice or a search that empties the list ends the select state; a
  // row that left stops being ticked.
  useEffect(() => {
    if (!selecting) return;
    if (shownKeys.length === 0) {
      setSelecting(false);
      setTicked(new Set());
      return;
    }
    setTicked((before) => {
      const still = new Set([...before].filter((key) => shownKeys.includes(key)));
      return still.size === before.size ? before : still;
    });
  }, [selecting, shownKeys]);

  // ---------------------------------------------------------------------------
  // Deleting
  // ---------------------------------------------------------------------------

  const say = (words: string) => {
    setStatus(words);
    setProblem(null);
  };

  /** True while the person is on `view` and, for a server tab, the server and session it showed are
   *  still the ones saved: a frame that comes after another tab saved another address moves nothing. */
  const stillOn = (view: ViewMode) => viewNow.current === view && (view === 'local' || serverIsCurrent());

  /**
   * Focus after a row left: the first control of the row that took its place, or the status line.
   * Nothing moves when the person has gone to another tab, or another server, by the next frame.
   */
  const focusAfter = (index: number, view: ViewMode) => {
    requestAnimationFrame(() => {
      if (!stillOn(view)) return;
      const rows = document.querySelectorAll<HTMLElement>('[data-history-list] > [role="listitem"]');
      const row = rows[Math.min(index, rows.length - 1)];
      const control = row?.querySelector<HTMLElement>('button:not([disabled]):not([aria-disabled="true"]), a[href]');
      (control ?? statusRef.current)?.focus();
    });
  };

  const deleteLocal = async <T extends HistoryEntryRef>(entries: T[]) => {
    const answer = await deleteEntries(entries);
    const gone = new Set(answer.deleted.map((e) => keyOf(e)));
    // The list follows at once; the quiet read that the stores' news starts confirms it.
    localEdits.current += 1;
    setMatchFrames((prev) => prev.filter((f) => !gone.has(keyOf({ source: 'lost_found', id: f.id }))));
    setIntrusionFrames((prev) => prev.filter((f) => !gone.has(keyOf({ source: 'intrusion', id: f.id }))));
    return answer;
  };

  /** One server row, deleted on the server: answers deleted, refused, sign-in or offline. */
  const deleteOnServer = async (row: ServerRow): Promise<'deleted' | 'failed' | 'sign-in' | 'offline' | 'cancelled'> => {
    try {
      const response = await serverFetch(`/api/${viewMode === 'alerts' ? 'alerts' : 'analysis'}/${encodeURIComponent(row.id)}`, 'DELETE');
      if (!response || !serverIsCurrent()) return 'cancelled';
      if (response.status === 401) return 'sign-in';
      return response.ok ? 'deleted' : 'failed';
    } catch {
      return serverIsCurrent() ? 'offline' : 'cancelled';
    }
  };

  const dropServerRows = (mode: ServerView, keys: Set<string>) => {
    if (keys.size === 0) return;
    serverDeletes.current[mode] += 1;
    if (mode === 'alerts') setServerAlerts((prev) => prev.filter((a) => !keys.has(`server:${a.id}`)));
    else setAnalysisResults((prev) => prev.filter((r) => !keys.has(`analysis:${r.id}`)));
  };

  /** Focus back on the key that asked, where it stands; the status line when it left. Nothing moves
   *  when the person has gone to another tab, or another server, by the next frame. */
  const focusAsker = (view: ViewMode = viewMode) => requestAnimationFrame(() => {
    if (!stillOn(view)) return;
    const from = askedFrom.current;
    (from?.isConnected ? from : statusRef.current)?.focus();
  });

  // One delete at a time: while one is on its way every other deleting key is inactive.
  const startDeleting = (keys: string[]) => {
    if (deletingNow.current) return null;
    const operation = { server: viewMode !== 'local', view: viewMode };
    deletingNow.current = operation;
    setDeleting(keys);
    return operation;
  };
  const doneDeleting = (operation: NonNullable<typeof deletingNow.current>) => {
    if (deletingNow.current !== operation) return;
    deletingNow.current = null;
    setDeleting(null);
  };

  const deleteOne = async (key: string) => {
    setAsking(null);
    // A reload notice that came while the question was open: nothing is deleted on this device.
    if (blocked && viewMode === 'local') {
      focusAsker();
      return;
    }
    const index = shownKeys.indexOf(key);
    const operation = startDeleting([key]);
    if (!operation) return;
    try {
      if (viewMode === 'local') {
        const entry = allLocal.find((e) => e.key === key);
        if (!entry) return;
        const answer = await deleteLocal([entry]);
        if (answer.failed.length > 0) {
          setProblem({ key, words: ONE_FAILED });
          focusAsker();
          return;
        }
      } else {
        const row = serverRows.find((r) => r.key === key);
        if (!row) return;
        const answer = await deleteOnServer(row);
        if (answer === 'cancelled' || !serverIsCurrent()) return;
        // The person moved to another tab: a deleted row leaves its list quietly, and focus and the
        // words stay with the tab on screen.
        if (viewNow.current !== operation.view) {
          if (answer === 'deleted') dropServerRows(viewMode, new Set([key]));
          return;
        }
        if (answer !== 'deleted') {
          setProblem({
            key,
            words: answer === 'sign-in' ? SIGN_IN_TO_DELETE : answer === 'offline' ? ONE_OFFLINE
              : viewMode === 'analysis' ? ONE_RESULT_FAILED_SERVER : ONE_FAILED_SERVER,
          });
          focusAsker();
          return;
        }
        dropServerRows(viewMode, new Set([key]));
      }
      say(deletedAlerts(1));
      focusAfter(index, operation.view);
    } finally {
      doneDeleting(operation);
    }
  };

  const deleteTicked = async (keys: string[]) => {
    setAsking(null);
    // A reload notice that came while the question was open: nothing is deleted on this device.
    if (blocked && viewMode === 'local') {
      focusAsker();
      return;
    }
    const operation = startDeleting(keys);
    if (!operation) return;
    try {
      if (viewMode === 'local') {
        const entries = allLocal.filter((e) => keys.includes(e.key));
        const answer = await deleteLocal(entries);
        if (answer.failed.length > 0) {
          setTicked(new Set(answer.failed.map((e) => e.key)));
          setProblem({ words: answer.deleted.length === 0 ? noneRefused(answer.failed.length) : someRefused(answer.deleted.length, answer.failed.length) });
          return;
        }
        say(deletedAlerts(answer.deleted.length));
      } else {
        const rows = serverRows.filter((r) => keys.includes(r.key));
        const gone = new Set<string>();
        const refused: string[] = [];
        let reason: 'failed' | 'sign-in' | 'offline' = 'failed';
        for (const row of rows) {
          const answer = await deleteOnServer(row);
          if (answer === 'cancelled' || !serverIsCurrent()) return;
          if (answer === 'deleted') gone.add(row.key);
          else { refused.push(row.key); reason = answer; }
        }
        dropServerRows(viewMode, gone);
        if (viewNow.current !== operation.view) return;
        if (refused.length > 0) {
          setTicked(new Set(refused));
          setStatus(gone.size > 0 ? deletedAlerts(gone.size) : '');
          setProblem({ words: reason === 'sign-in' ? SIGN_IN_TO_DELETE : reason === 'offline' && gone.size === 0 ? SERVER_OFFLINE : someRefusedOnServer(refused.length, viewMode === 'analysis') });
          return;
        }
        say(deletedAlerts(gone.size));
      }
      setSelecting(false);
      setTicked(new Set());
      requestAnimationFrame(() => { if (stillOn(operation.view)) statusRef.current?.focus(); });
    } finally {
      doneDeleting(operation);
    }
  };

  // Clear history: every entry kept on this device, read in full when the panel opens. The frames
  // come from that read, never from the list, which holds the newest 250 and may hold a frame
  // another tab deleted since; the watch's alerts and the sightings come from their stores. A read
  // the browser refuses counts nothing, and a read for a panel that has closed since is set aside.
  const countClear = async () => {
    const opening = ++clearOpening.current;
    setKept(null);
    const alertsAndSightings: HistoryEntryRef[] = allLocal
      .filter((e) => e.source === 'alert' || e.source === 'wildlife')
      .map(({ source, id, timestamp }) => ({ source, id, timestamp }));
    try {
      const [matches, intrusions] = await Promise.all([readAllMatchFrames(), readAllIntrusionFrames()]);
      if (opening !== clearOpening.current) return;
      setKept({
        entries: [
          ...alertsAndSightings,
          ...matches.map((f) => ({ source: 'lost_found' as HistorySource, id: f.id, timestamp: f.timestamp })),
          ...intrusions.map((f) => ({ source: 'intrusion' as HistorySource, id: f.id, timestamp: f.timestamp })),
        ],
        at: Date.now(),
      });
    } catch {
      if (opening !== clearOpening.current) return;
      setKept('failed');
    }
  };
  const openClear = () => {
    if (blocked) return;
    setClearing(true);
    const filtered = show !== 'all' || query.trim().length > 0;
    setClearScope(filtered && shownLocal.length > 0 ? 'list' : 'all');
    requestAnimationFrame(() => legendRef.current?.focus());
    void countClear();
  };
  const closeClear = () => {
    clearOpening.current += 1;
    setClearing(false);
    requestAnimationFrame(() => clearKey.current?.focus());
  };
  const counted = kept !== null && kept !== 'failed' ? kept : null;
  // The age choices count at the time the panel read the device, and Delete deletes those.
  const clearCounts = counted ? {
    list: shownLocal.length,
    day: olderThan(counted.entries, 1, counted.at).length,
    week: olderThan(counted.entries, 7, counted.at).length,
    all: counted.entries.length,
  } : null;
  const runClear = async () => {
    if (!counted || blocked || deleting) return;
    const entries = entriesFor<HistoryEntryRef>(clearScope, counted.entries, shownLocal, counted.at);
    if (entries.length === 0) return;
    const operation = startDeleting(entries.map(keyOf));
    if (!operation) return;
    try {
      const answer = await deleteLocal(entries);
      setClearing(false);
      if (answer.failed.length > 0) {
        setProblem({ words: answer.deleted.length === 0 ? CLEAR_FAILED : clearRefused(answer.deleted.length, answer.failed.length) });
      } else {
        say(deletedAlerts(answer.deleted.length));
      }
      requestAnimationFrame(() => statusRef.current?.focus());
    } finally {
      doneDeleting(operation);
    }
  };

  // ---------------------------------------------------------------------------
  // The download
  // ---------------------------------------------------------------------------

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
    setExportFailed(false);
    try {
      const settings = JSON.parse(exportSettingsJson());
      const date = new Date().toISOString().slice(0, 10);
      const selectedMatchFrames = exportOnlyUnexportedFrames ? matchFrames.filter((f) => !f.exported) : matchFrames;
      const selectedIntrusionFrames = exportOnlyUnexportedFrames ? intrusionFrames.filter((f) => !f.exported) : intrusionFrames;
      const matchExport = exportIncludeFullFrames ? selectedMatchFrames : selectedMatchFrames.map(({ frameData, ...rest }) => rest);
      const intrusionExport = exportIncludeFullFrames ? selectedIntrusionFrames : selectedIntrusionFrames.map(({ frameData, ...rest }) => rest);
      // Wildlife's sightings, under the same picture and incremental choices.
      const selectedSightings = exportOnlyUnexportedFrames ? sightings.filter((s) => !s.exported) : sightings;
      const sightingExport = exportIncludeFullFrames ? selectedSightings : selectedSightings.map(({ frameData, ...rest }) => rest);
      const payload = {
        version: 1,
        generatedAt: new Date().toISOString(),
        settings,
        alerts: savedAlerts,
        lostFound: { subjects, matchFrames: matchExport },
        security: { intrusionFrames: intrusionExport },
        wildlife: { sightings: sightingExport },
      };
      const json = JSON.stringify(payload, null, 2);
      if (exportCompressGzip && canCompress) {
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
        const matchIdSet = new Set(matchIds);
        const intrusionIdSet = new Set(intrusionIds);
        if (matchIds.length > 0) setMatchFrames((prev) => prev.map((f) => (matchIdSet.has(f.id) ? { ...f, exported: true } : f)));
        if (intrusionIds.length > 0) setIntrusionFrames((prev) => prev.map((f) => (intrusionIdSet.has(f.id) ? { ...f, exported: true } : f)));
      }
    } catch {
      setExportFailed(true);
    } finally {
      setIsExportingLocal(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Rows
  // ---------------------------------------------------------------------------

  const toggle = (key: string) => setTicked((before) => {
    const next = new Set(before);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const askOne = (key: string, from: HTMLElement) => {
    if ((blocked && viewMode === 'local') || deleting !== null) return;
    askedFrom.current = from;
    setAsking({ kind: 'one', key });
  };

  const deleteKey = (key: string, described: string) => {
    const busy = deleting?.includes(key) ?? false;
    // While a delete is on its way, every deleting key waits for it.
    const inactive = (blocked && viewMode === 'local') || deleting !== null;
    return (
      <button
        type="button"
        className="alert-pictures-key"
        aria-label={busy ? undefined : `${viewMode === 'analysis' ? DELETE_RESULT : DELETE_ALERT}: ${described}`}
        aria-disabled={inactive ? 'true' : undefined}
        aria-describedby={blocked && viewMode === 'local' ? 'history-reload-first' : undefined}
        onClick={(event) => { if (!inactive) askOne(key, event.currentTarget); }}
      >
        {busy ? DELETING : viewMode === 'analysis' ? DELETE_RESULT : DELETE_ALERT}
      </button>
    );
  };

  const tickBox = (key: string, described: string) => (
    <label className="history-row__tick" onClick={(event) => event.stopPropagation()}>
      <input type="checkbox" className="look-tick" checked={ticked.has(key)} onChange={() => toggle(key)} aria-label={tickName(described)} />
    </label>
  );

  const rowProblem = (key: string) => (problem?.key === key ? (
    <p className="history-problem" role="alert"><ProblemGlyph /><span>{problem.words}</span></p>
  ) : null);

  const acknowledgeEvent = async (event: LocalEvent) => {
    try {
      if (event.source === 'alert') { acknowledgeLocalAlert(event.id); return; }
      if (event.source === 'wildlife') { useAnimalAlertStore.getState().acknowledgeDetection(event.id); return; }
      if (event.source === 'lost_found') {
        await acknowledgeMatchFrame(event.id);
        localEdits.current += 1;
        setMatchFrames((prev) => prev.map((f) => (f.id === event.id ? { ...f, acknowledged: true } : f)));
        return;
      }
      await acknowledgeIntrusionFrame(event.id);
      localEdits.current += 1;
      setIntrusionFrames((prev) => prev.map((f) => (f.id === event.id ? { ...f, acknowledged: true } : f)));
    } catch {
      setProblem({ key: event.key, words: 'This alert could not be marked as acknowledged. Press Acknowledge to try again.' });
    }
  };

  const saveNotes = async (event: LocalEvent) => {
    setIsSavingNotes(true);
    try {
      if (event.source === 'lost_found') {
        await updateMatchFrameNotes(event.id, notesDraft);
        localEdits.current += 1;
        setMatchFrames((prev) => prev.map((f) => (f.id === event.id ? { ...f, notes: notesDraft } : f)));
      } else {
        await updateIntrusionFrameNotes(event.id, notesDraft);
        localEdits.current += 1;
        setIntrusionFrames((prev) => prev.map((f) => (f.id === event.id ? { ...f, notes: notesDraft } : f)));
      }
    } catch {
      setProblem({ key: event.key, words: 'The note could not be saved. Press Save the note to try again.' });
    } finally {
      setIsSavingNotes(false);
    }
  };

  const localRow = (event: LocalEvent) => {
    const described = describe(event);
    const watchAlert = event.source === 'alert' ? localAlertById.get(event.id) : undefined;
    const pictured = Boolean(watchAlert && kindOfAlert(watchAlert));
    const withNotes = event.source === 'lost_found' || event.source === 'intrusion';
    const expanded = expandedKey === event.key;
    const pressRow = selecting ? () => toggle(event.key) : undefined;
    return (
      <li
        key={event.key}
        role="listitem"
        className="history-row"
        data-history-row=""
        data-ticked={selecting && ticked.has(event.key) ? '' : undefined}
        data-acknowledged={event.acknowledged ? '' : undefined}
        data-keys={selecting ? undefined : (event.acknowledged ? 0 : 1) + 1 + (withNotes ? 1 : 0)}
        {...(event.source === 'lost_found' ? { 'data-earlier-frame': '' } : {})}
        onClick={pressRow}
      >
        {selecting && tickBox(event.key, described)}
        <div className="history-row__main">
          {pictured && watchAlert ? (
            <PictureBlock alert={watchAlert} form="row" />
          ) : (
            <div className="history-row__frame">
              {event.thumbnailData ? (
                <img
                  className="history-row__tile"
                  src={event.thumbnailData}
                  alt={event.source === 'lost_found' ? pictureName(false, event.timestamp) : `What the camera saw at ${timeWords(event.timestamp)}.`}
                  loading="lazy"
                />
              ) : null}
              <div className="history-row__words">
                <p><span className="history-row__kind">{event.kind}</span>{event.level && <span className="history-row__level"> {event.level}</span>}</p>
                {Number.isFinite(event.timestamp) && <p className="history-row__time">{timeWords(event.timestamp)}</p>}
                {event.description && <p className="history-row__description">{event.description}</p>}
              </div>
            </div>
          )}
        </div>
        {!selecting && pictured && watchAlert && (
          <div className="history-row__open"><OpenPictureKey alert={watchAlert} withDate /></div>
        )}
        <p className="history-row__state">{event.acknowledged ? 'Acknowledged' : 'Unacknowledged'}</p>
        {!selecting && (
          <KeyRow className="history-row__keys">
            {!event.acknowledged && (
              <button type="button" className="alert-pictures-key" onClick={() => void acknowledgeEvent(event)}>Acknowledge</button>
            )}
            {deleteKey(event.key, described)}
            {withNotes && (
              <button
                type="button"
                className="alert-pictures-key"
                aria-expanded={expanded}
                onClick={() => {
                  setExpandedKey(expanded ? null : event.key);
                  setNotesDraft(event.notes ?? '');
                }}
              >
                {expanded ? 'Hide details' : 'Details'}
              </button>
            )}
          </KeyRow>
        )}
        {rowProblem(event.key)}
        {expanded && withNotes && !selecting && (
          <div className="history-row__details">
            <label className="history-label" htmlFor={`notes-${event.key}`}>Notes</label>
            <textarea id={`notes-${event.key}`} className="history-field" rows={3} value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} />
            <p className="history-quiet">{event.exported ? 'In a downloaded file.' : 'Not in a downloaded file yet.'}</p>
            <button type="button" className="alert-pictures-key" disabled={isSavingNotes} onClick={() => void saveNotes(event)}>
              {isSavingNotes ? 'Saving…' : 'Save the note'}
            </button>
          </div>
        )}
      </li>
    );
  };

  const serverRow = (row: ServerRow) => {
    const level = levelWords(row.severity);
    const described = [row.kind, level, timeWords(row.timestamp)].filter(Boolean).join(', ');
    const acknowledge = async () => {
      try {
        const response = await serverFetch(`/api/alerts/${encodeURIComponent(row.id)}/acknowledge`, 'POST');
        if (!response || !serverIsCurrent()) return;
        if (!response.ok) throw new Error(String(response.status));
        setServerAlerts((prev) => prev.map((a) => (a.id === row.id ? { ...a, acknowledged: true, acknowledged_at: new Date().toISOString() } : a)));
      } catch {
        if (!serverIsCurrent()) return;
        setProblem({ key: row.key, words: 'This alert could not be marked as acknowledged on the server. Press Acknowledge to try again.' });
      }
    };
    return (
      <li
        key={row.key}
        role="listitem"
        className="history-row"
        data-history-row=""
        data-acknowledged={viewMode === 'alerts' && row.acknowledged ? '' : undefined}
        data-keys={selecting ? undefined : (viewMode === 'alerts' && !row.acknowledged ? 1 : 0) + 1}
        data-stateless={viewMode === 'alerts' ? undefined : ''}
        onClick={selecting ? () => toggle(row.key) : undefined}
      >
        {selecting && tickBox(row.key, described)}
        <div className="history-row__main">
          <div className="history-row__words">
            <p><span className="history-row__kind">{row.kind}</span><span className="history-row__level"> {level}</span></p>
            {Number.isFinite(row.timestamp) && <p className="history-row__time">{timeWords(row.timestamp)}</p>}
            {row.description && <p className="history-row__description">{row.description}</p>}
          </div>
        </div>
        {viewMode === 'alerts' && <p className="history-row__state">{row.acknowledged ? 'Acknowledged' : 'Unacknowledged'}</p>}
        {!selecting && (
          <KeyRow className="history-row__keys">
            {viewMode === 'alerts' && !row.acknowledged && (
              <button type="button" className="alert-pictures-key" onClick={() => void acknowledge()}>Acknowledge</button>
            )}
            {deleteKey(row.key, described)}
          </KeyRow>
        )}
        {rowProblem(row.key)}
      </li>
    );
  };

  // ---------------------------------------------------------------------------
  // The page
  // ---------------------------------------------------------------------------

  const local = viewMode === 'local';
  const loading = local ? localLoading || !picturesSwept : serverLoading;
  const empty = local && !loading && !localError && allLocal.length === 0;
  const rowsShown = local ? shownLocal.length : serverRows.length;
  const allTicked = selecting && rowsShown > 0 && shownKeys.every((key) => ticked.has(key));
  const tickedKeys = shownKeys.filter((key) => ticked.has(key));
  const searching = query.trim().length > 0;

  const askedEntry = asking?.kind === 'one' ? allLocal.find((e) => e.key === asking.key) : undefined;
  const oneQuestion = !local ? (viewMode === 'analysis' ? RESULT_ON_SERVER : ONE_ON_SERVER)
    : askedEntry && (askedEntry.source !== 'alert' || askedEntry.hasPicture) ? ONE_WITH_PICTURE : ONE_ALONE;

  const keep = () => {
    setAsking(null);
    const from = askedFrom.current;
    requestAnimationFrame(() => from?.focus());
  };

  const moveBetweenTabs = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const to = event.key === 'ArrowRight' ? (at + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (at - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    tabs[to].focus();
  };

  // The reload notice closes a question on this device: its delete would act on nothing.
  useEffect(() => {
    if (!blocked || viewMode !== 'local' || asking === null) return;
    setAsking(null);
    const from = askedFrom.current;
    requestAnimationFrame(() => from?.focus());
  }, [blocked, viewMode, asking]);

  return (
    <div className="history-page">
      {/* An alert's picture, opened large over History */}
      <PictureDialogHost />
      <div className="history-column">
        <h1 className="history-heading">History</h1>

        {/* One Tab stop: the arrow keys, Home and End move between the tabs, and Enter or Space opens one. */}
        {hasServer && (
          <KeyRow className="alert-pictures-keys--start">
            <div role="tablist" aria-label="History" className="history-tabs" onKeyDown={moveBetweenTabs}>
              {VIEW_TABS.map(([mode, words]) => (
                <button
                  key={mode}
                  id={`history-tab-${mode}`}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === mode}
                  aria-controls="history-panel"
                  tabIndex={viewMode === mode ? 0 : -1}
                  className="history-tab"
                  onClick={() => { setViewMode(mode); setSelecting(false); setTicked(new Set()); setClearing(false); setProblem(null); }}
                >
                  {words}
                </button>
              ))}
            </div>
          </KeyRow>
        )}

        <div
          className="history-panel"
          {...(hasServer ? { id: 'history-panel', role: 'tabpanel', 'aria-labelledby': `history-tab-${viewMode}` } : {})}
        >
        {notice && <p id="history-reload-first" className="history-problem"><ProblemGlyph /><span>{RELOAD_FIRST}</span></p>}

        {local && !loading && !localError && allLocal.length > 0 && <KeptLine alerts={allLocal.length} blocked={blocked} />}

        <p ref={statusRef} tabIndex={-1} className="history-status" role="status" aria-live="polite" data-history-status="">{status}</p>
        {problem && !problem.key && (
          <p className="history-problem" role="alert"><ProblemGlyph /><span>{problem.words}</span></p>
        )}

        {!empty && !loading && !(local && localError) && (
          <div className="history-tools">
            <div className="history-tools__find">
              <div className="history-show">
                <label htmlFor="history-show" className="history-label">Show</label>
                {local ? (
                  <select id="history-show" className="history-field history-select" value={show} onChange={(e) => setShow(e.target.value as Show)}>
                    {SHOW_CHOICES.map(([value, words]) => <option key={value} value={value}>{words}</option>)}
                  </select>
                ) : (
                  <select id="history-show" className="history-field history-select" value={serverShow} onChange={(e) => setServerShow(e.target.value as ServerShow)}>
                    {SERVER_SHOW.map(([value, words]) => <option key={value} value={value}>{words}</option>)}
                  </select>
                )}
              </div>
              {local && (
                <div className="history-search">
                  <input
                    type="search"
                    name="q"
                    className="history-field"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search alerts and notes…"
                    aria-label="Search alerts and notes"
                    autoComplete="off"
                  />
                  {searching && (
                    <button type="button" className="alert-pictures-key" onClick={() => setQuery('')}>Clear search</button>
                  )}
                </div>
              )}
            </div>
            {!clearing && (rowsShown > 0 || (local && allLocal.length > 0)) && (
              <div className="history-tools__keys" data-tools-row="">
                {selecting ? (
                  <>
                    <button
                      ref={selectAllKey}
                      type="button"
                      className="alert-pictures-key"
                      onClick={() => setTicked(allTicked ? new Set() : new Set(shownKeys))}
                    >
                      {allTicked ? SELECT_NONE : selectAll(rowsShown)}
                    </button>
                    <button
                      type="button"
                      className="alert-pictures-key"
                      onClick={() => {
                        setSelecting(false);
                        setTicked(new Set());
                        requestAnimationFrame(() => selectKey.current?.focus());
                      }}
                    >
                      {CANCEL}
                    </button>
                  </>
                ) : (
                  <>
                    {/* Select ticks the rows the list shows; Clear history deletes what the device holds, also under a Show choice that lists none. */}
                    {rowsShown > 0 && (
                      <button
                        ref={selectKey}
                        type="button"
                        className="alert-pictures-key"
                        onClick={() => {
                          setSelecting(true);
                          setProblem(null);
                          // Focus moves to Select all as the select state starts.
                          requestAnimationFrame(() => selectAllKey.current?.focus());
                        }}
                      >
                        {SELECT}
                      </button>
                    )}
                    {local && (
                      <button
                        ref={clearKey}
                        type="button"
                        className="alert-pictures-key"
                        aria-disabled={blocked ? 'true' : undefined}
                        aria-describedby={blocked ? 'history-reload-first' : undefined}
                        onClick={() => void openClear()}
                      >
                        {CLEAR_HISTORY}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {clearing && local && (
          <fieldset className="history-clear" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeClear(); } }}>
            <legend ref={legendRef} tabIndex={-1} className="history-clear__legend">{CLEAR_HISTORY}</legend>
            <p className="history-clear__lead">{CLEAR_LEAD}</p>
            {kept === 'failed' ? (
              <>
                <p className="history-problem" role="alert"><ProblemGlyph /><span>{CLEAR_COUNT_FAILED}</span></p>
                <div className="history-clear__keys">
                  <button type="button" className="alert-pictures-key" onClick={() => void countClear()}>{TRY_AGAIN}</button>
                  <button type="button" className="alert-pictures-key" onClick={closeClear}>{CANCEL}</button>
                </div>
              </>
            ) : clearCounts === null ? (
              <p className="history-quiet" role="status">Counting the alerts…</p>
            ) : (
              <>
                <div className="history-clear__choices">
                  {([
                    // The list's rows, while a Show choice or a search lists some, and while chosen: a scope
                    // that is chosen never leaves the screen.
                    ...(((show !== 'all' || searching) && clearCounts.list > 0) || clearScope === 'list'
                      ? [['list', listChoice(clearCounts.list), clearCounts.list]] : []),
                    ['day', dayChoice(clearCounts.day), clearCounts.day],
                    ['week', weekChoice(clearCounts.week), clearCounts.week],
                    ['all', allChoice(clearCounts.all), clearCounts.all],
                  ] as Array<[ClearScope, string, number]>).map(([scope, words, count]) => (
                    <label key={scope} className="history-clear__choice" data-none={count === 0 ? '' : undefined}>
                      <input
                        type="radio"
                        name="history-clear"
                        value={scope}
                        checked={clearScope === scope}
                        disabled={count === 0}
                        onChange={() => setClearScope(scope)}
                      />
                      <span>{words}</span>
                    </label>
                  ))}
                </div>
                <div className="history-clear__keys">
                  {(() => {
                    const count = clearCounts[clearScope];
                    return (
                      <button
                        type="button"
                        className="alert-pictures-key"
                        aria-disabled={blocked || deleting !== null || count === 0 ? 'true' : undefined}
                        aria-describedby={blocked ? 'history-reload-first' : undefined}
                        onClick={() => void runClear()}
                      >
                        {deleting ? deletingAlerts(deleting.length) : deleteAlertsKey(count, clearScope === 'all')}
                      </button>
                    );
                  })()}
                  <button type="button" className="alert-pictures-key" onClick={closeClear}>{CANCEL}</button>
                </div>
              </>
            )}
            <p className="history-quiet">
              {CLEAR_STAYS} <Link href="/settings/data/" className="history-link">{DATA_ON_THIS_DEVICE}</Link>.
            </p>
          </fieldset>
        )}

        {loading ? (
          <div className="history-loading" aria-busy="true">
            <p className="history-quiet" role="status">Reading History…</p>
            {[0, 1, 2].map((n) => (
              <div key={n} className="history-loading__row" aria-hidden="true">
                <span className="history-loading__tile" />
                <span className="history-loading__lines"><span /><span /></span>
              </div>
            ))}
          </div>
        ) : local && localError ? (
          <div className="history-state">
            <p className="history-problem" role="status"><ProblemGlyph /><span>History could not be read on this device.</span></p>
            <button type="button" className="alert-pictures-key" onClick={() => void loadLocalData()}>Try again</button>
          </div>
        ) : !local && serverError ? (
          <div className="history-state">
            <p className="history-problem" role="status"><ProblemGlyph /><span>{serverError}</span></p>
            {serverError.startsWith('Sign in') ? (
              <Link href="/settings/server/" className="history-link">Server settings</Link>
            ) : (
              <button type="button" className="alert-pictures-key" onClick={() => void fetchServer(viewMode)}>Try again</button>
            )}
          </div>
        ) : empty ? (
          <div className="history-empty">
            <svg className="history-empty__clock" viewBox="0 0 48 48" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false">
              <circle cx="24" cy="24" r="20" />
              <path d="M24 12v12l8 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h2 className="history-empty__title">History is empty</h2>
            <p className="history-empty__line">Alerts show here when a watch on this device raises one.</p>
            <Link href="/dashboard/" className="history-link">Ways to watch</Link>
          </div>
        ) : rowsShown === 0 ? (
          <div className="history-state">
            {local && searching ? (
              <>
                <p className="history-empty__line history-break">No alert or note contains “{query.trim()}”.</p>
                <button type="button" className="alert-pictures-key" onClick={() => setQuery('')}>Clear search</button>
              </>
            ) : local ? (
              <>
                <p className="history-empty__line">No {SHOW_NONE[show]} alerts in History.</p>
                <button type="button" className="alert-pictures-key" onClick={() => setShow('all')}>Show all alerts</button>
              </>
            ) : (
              <p className="history-empty__line">The server holds no alerts here.</p>
            )}
          </div>
        ) : (
          <ul role="list" className="history-list" data-history-list="" data-selecting={selecting ? '' : undefined}>
            {local ? shownLocal.map(localRow) : serverRows.map(serverRow)}
          </ul>
        )}

        {local && !loading && !localError && (
          <section className="history-download" aria-labelledby="history-download">
            <h2 id="history-download" className="history-download__heading">Download a copy</h2>
            <div className="history-download__choices">
              <label className="history-check">
                <input type="checkbox" className="look-tick" checked={exportOnlyUnexportedFrames} onChange={(e) => setExportOnlyUnexportedFrames(e.target.checked)} />
                <span>Only saved pictures and sightings not downloaded before</span>
              </label>
              <label className="history-check">
                <input type="checkbox" className="look-tick" checked={exportIncludeFullFrames} onChange={(e) => setExportIncludeFullFrames(e.target.checked)} />
                <span>Include full-size pictures (a larger file)</span>
              </label>
              {canCompress && (
                <label className="history-check">
                  <input type="checkbox" className="look-tick" checked={exportCompressGzip} onChange={(e) => setExportCompressGzip(e.target.checked)} />
                  <span>Compress the file (gzip)</span>
                </label>
              )}
              <label className="history-check">
                <input type="checkbox" className="look-tick" checked={exportMarkExported} onChange={(e) => setExportMarkExported(e.target.checked)} />
                <span>Mark what the file holds as downloaded</span>
              </label>
            </div>
            {exportFailed && (
              <p className="history-problem" role="alert"><ProblemGlyph /><span>The file could not be made. Press Download the file to try again.</span></p>
            )}
            {/* The words say what the file holds, on the key's line. */}
            <div className="history-download__go">
              <p className="history-quiet">A file of this device’s settings, alerts and saved pictures, to keep as a backup.</p>
              <button type="button" className="alert-pictures-key" disabled={isExportingLocal} onClick={() => void exportLocalBundle()}>
                {isExportingLocal ? 'Making the file…' : 'Download the file'}
              </button>
            </div>
          </section>
        )}
        </div>
      </div>

      {selecting && (
        <div className="history-bar" data-select-bar="">
          <div className="history-bar__inner">
            {tickedKeys.length === 0 ? (
              <p className="history-bar__words" role="status">{TICK_TO_DELETE}</p>
            ) : (
              <>
                <p className="history-bar__words" role="status">{selectedWords(tickedKeys.length)}</p>
                <button
                  type="button"
                  className="alert-pictures-key history-bar__key"
                  aria-disabled={(blocked && local) || deleting !== null ? 'true' : undefined}
                  aria-describedby={blocked && local ? 'history-reload-first' : undefined}
                  onClick={(event) => {
                    if ((blocked && local) || deleting !== null) return;
                    askedFrom.current = event.currentTarget;
                    setAsking({ kind: 'selected', keys: tickedKeys });
                  }}
                >
                  {deleting !== null ? deletingAlerts(deleting.length)
                    : viewMode === 'analysis' ? deleteResultsKey(tickedKeys.length) : deleteAlertsKey(tickedKeys.length)}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {asking?.kind === 'one' && (
        <DeleteQuestion
          question={oneQuestion}
          deleteWords={viewMode === 'analysis' ? DELETE_RESULT : DELETE_ALERT}
          keepWords={keepWords(1)}
          onDelete={() => void deleteOne(asking.key)}
          onKeep={keep}
        />
      )}
      {asking?.kind === 'selected' && (
        <DeleteQuestion
          question={local ? deleteSelectedQuestion(asking.keys.length) : deleteSelectedOnServer(asking.keys.length, viewMode === 'analysis')}
          deleteWords={viewMode === 'analysis' ? deleteResultsKey(asking.keys.length) : deleteAlertsKey(asking.keys.length)}
          keepWords={keepWords(asking.keys.length)}
          onDelete={() => void deleteTicked(asking.keys)}
          onKeep={keep}
        />
      )}
    </div>
  );
}
