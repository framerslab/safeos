/**
 * Monitoring Store
 *
 * Zustand store for monitoring state management.
 *
 * @module stores/monitoring-store
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getLocalDataGeneration, isCurrentLocalData, readLocalClearMarker, pendingClearStamp, type ClearStamp } from '../lib/local-data-generation';
import { cacheAlert, updateCachedAlert, repeatCachedAlert, getCachedMonitoringAlerts, deleteCachedMonitoringAlert, clearCachedMonitoringAlerts, deleteHistoryRecords, MAX_MONITORING_ALERTS, type HistoryRecords } from '../lib/client-db';
import type { AlertKind } from '../lib/alert-pictures/rules';
import { guardedStorage } from '../lib/storage-full';
import { raisedByThisWatch, watchRaised } from '../lib/watch-sound';

// =============================================================================
// Types
// =============================================================================

/**
 * Names a fresh card for a repeat whose event's card another tab cleared or acknowledged.
 * `staleId` is the card the repeat found cleared or acknowledged.
 */
export type FreshCard = (staleId: string) => { id: string; createdAt: string };

export interface Alert {
  id: string;
  savedBeforeUpgrade?: boolean;
  streamId: string;
  alertType?: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  message: string;
  thumbnailUrl?: string;
  /** When the alert was raised: for a monitor event's card, when the event began. */
  createdAt?: string;
  /** For a monitor event's card, the time of its newest alert. */
  timestamp?: string;
  acknowledged: boolean;
  /** How many times the event alerted again after its card was made. */
  repeats?: number;
  /** The kind of picture the alert keeps; alerts saved before pictures have none. */
  kind?: AlertKind;
  /** The id of the alert's picture set: the frame of the moment, its box and its close-up. */
  pictureId?: string;
  /** The name of the zone that set the alert off, where zones are set. */
  zone?: string;
  /** A Lost and Found sighting's pet and its four scores, kept as data. */
  subjectId?: string;
  subjectName?: string;
  /** For a dog or a cat, the kind whose box the detection model drew where the sighting came into view. */
  subjectKind?: 'dog' | 'cat';
  details?: { colorMatch: number; dominantMatch: number; edgeMatch: number; sizeMatch: number };
}

export type MonitoringScenario = 'pet' | 'baby' | 'elderly' | 'security';

export interface StreamInfo {
  id: string;
  scenario: 'pet' | 'baby' | 'elderly' | 'security';
  status: 'active' | 'paused' | 'ended';
  startedAt: string;
  motionScore?: number;
  audioLevel?: number;
}

export interface MonitoringSettings {
  motionSensitivity: number; // 0-100
  audioSensitivity: number; // 0-100
  analysisInterval: number; // seconds
  enableMotionDetection: boolean;
  enableAudioDetection: boolean;
  enableCryDetection: boolean;
  muted: boolean;
}

export interface MonitoringState {
  // Connection state
  isConnected: boolean;
  
  // Stream state
  isStreaming: boolean;
  streamId: string | null;
  scenario: 'pet' | 'baby' | 'elderly' | 'security' | null;
  streams: StreamInfo[];

  // Real-time metrics
  motionScore: number;
  audioLevel: number;
  hasCrying: boolean;

  // Alerts
  alerts: Alert[];
  /** Whether the saved alerts have been read once, either way. Never saved. */
  alertsRead: boolean;
  /** Whether the last read of the saved alerts failed: the list is not known to be empty. Never saved. */
  alertsReadFailed: boolean;

  // Settings
  settings: MonitoringSettings;

  // Session timer (for pet/baby/elderly modes only)
  sessionExpiresAt: number | null;
  sessionDurationHours: number;
  sessionStartedAt: number | null;

  // Actions
  setConnected: (connected: boolean) => void;
  setStreaming: (streaming: boolean) => void;
  setStreamId: (id: string | null) => void;
  setScenario: (scenario: 'pet' | 'baby' | 'elderly' | 'security' | null) => void;
  setMotionScore: (score: number) => void;
  setAudioLevel: (level: number) => void;
  setHasCrying: (crying: boolean) => void;
  /**
   * Shows an alert and saves it. With `fresh`, the alert is a repeat written onto its event's card:
   * when another tab has cleared, removed or acknowledged that card, the card is left as stored and
   * the alert goes on the fresh card `fresh` names.
   */
  /**
   * `raised: false` lists an alert the running watch did not raise (a late alert of a watch that
   * has ended): it stays silent. A repeat's fresh card sounds only when the card it replaces does.
   */
  addAlert: (alert: Alert, options?: { fresh?: FreshCard; raised?: boolean }) => void;
  removeAlert: (id: string) => void;
  /**
   * History's delete: the named alerts (each with its picture) and frames leave the store in one
   * write, queued behind this tab's earlier saves. The alerts leave the list only once the write
   * has answered; a refused write leaves them shown and answers failed.
   */
  deleteSaved: (records: HistoryRecords) => Promise<{ result: 'deleted'; pictureIds: string[] } | { result: 'failed' }>;
  acknowledgeAlert: (id: string) => void;
  clearAlerts: () => void;
  hydrateAlerts: () => Promise<void>;
  addStream: (stream: StreamInfo) => void;
  removeStream: (id: string) => void;
  updateStream: (id: string, update: Partial<StreamInfo>) => void;
  updateSettings: (settings: Partial<MonitoringSettings>) => void;
  
  // Session timer actions
  startSession: (durationHours?: number) => void;
  endSession: () => void;
  extendSession: (additionalHours: number) => void;
  isSessionExpired: () => boolean;
  getSessionRemaining: () => number;
  
  reset: () => void;
}

// =============================================================================
// Initial State
// =============================================================================

const DEFAULT_SETTINGS: MonitoringSettings = {
  motionSensitivity: 50,
  audioSensitivity: 50,
  analysisInterval: 30,
  enableMotionDetection: true,
  enableAudioDetection: true,
  enableCryDetection: true,
  muted: false,
};

// =============================================================================
// Store
// =============================================================================

// Serialize writes so a quick acknowledge, dismiss or clear cannot be undone by
// an earlier save that is still waiting for IndexedDB to open.
let alertWrites: Promise<void> = Promise.resolve();
let alertRevision = 0;
// How a save writes: `create` writes the whole alert; `update` (an acknowledgement of a saved
// alert) never creates a record; `repeat` writes onto its event's card only while that card is
// stored and not acknowledged.
type SaveMode = 'create' | 'update' | 'repeat';
// Saves that failed and wait for the next history read, by alert id. `stamp` names the last clear
// the tab knew of when the save failed; `mode` is kept for the retry, and `fresh` for a repeat's.
// `repeats` is how many repeats a waiting repeat adds to the stored count: one, and one more for
// each later repeat whose save joined it.
type Waiting = { alert: Alert; stamp: ClearStamp; mode: SaveMode; fresh?: FreshCard; repeats?: number };
const unsavedAlerts = new Map<string, Waiting>();
/**
 * A repeat saved with the waiting save of its card. A waiting create carries the card and the
 * repeats it counts, so the repeat counts one more than that, whatever a newer repeat shows on
 * screen; a waiting repeat carries the repeats it adds, and this one adds one more.
 */
function joinWaiting(alert: Alert, waiting: Waiting): { alert: Alert; repeats: number } {
  if (waiting.mode === 'create') return { alert: { ...alert, repeats: (waiting.alert.repeats ?? 0) + 1 }, repeats: 1 };
  if (waiting.mode === 'repeat') return { alert, repeats: (waiting.repeats ?? 1) + 1 };
  return { alert, repeats: 1 };
}
// The fresh card each stale card was replaced by, so a repeat queued behind it goes on that card,
// and an acknowledgement of the repeat as it showed acknowledges that card. `stamp` is the clear
// boundary the fresh card was saved under: a repeat redirected to it is saved under it too.
type Replacement = { id: string; createdAt: string; stamp: ClearStamp };
const replacements = new Map<string, Replacement>();
function latestReplacement(id: string): Replacement | undefined {
  let found = replacements.get(id);
  while (found && replacements.has(found.id)) found = replacements.get(found.id);
  return found;
}
// Counts this tab's Clear all. A write queued before one is written, as the clear runs after
// it and removes what it saved, but it changes nothing on the emptied list. Should the clear fail,
// what it wrote stays, and a save of it that failed waits for its retry.
let localClears = 0;
const timeOf = (alert: Alert | undefined) => Date.parse(alert?.timestamp || alert?.createdAt || '') || 0;
/** Shows `card` in place of the card of its id, unless the card shown holds a newer reading. */
function showUnlessNewer(card: Alert): void {
  useMonitoringStore.setState((state) => {
    const shown = state.alerts.find((a) => a.id === card.id);
    if (shown && timeOf(shown) > timeOf(card)) return state;
    return { alerts: boundedAlerts([card, ...state.alerts.filter((a) => a.id !== card.id)]) };
  });
}
function writeAlerts(write: () => Promise<void>, revise = true) {
  if (revise) alertRevision++;
  const generation = getLocalDataGeneration();
  alertWrites = alertWrites.then(async () => {
    if (isCurrentLocalData(generation)) await write();
  }).catch((error) => {
    console.warn('[Monitoring] Could not save alert history:', error);
  });
}
// Alerts arrive from a connected server and from saved history; a severity the
// panels have no style for is mapped to a known one instead of breaking the page.
const SEVERITIES: ReadonlyArray<Alert['severity']> = ['info', 'low', 'medium', 'high', 'critical'];
function knownSeverity(severity: unknown): Alert['severity'] {
  if (SEVERITIES.includes(severity as Alert['severity'])) return severity as Alert['severity'];
  return severity === 'emergency' ? 'critical' : 'medium';
}
/** The list a tab shows: alerts saved before the upgrade stay, the rest keep the monitoring limit. */
function boundedAlerts(alerts: Alert[]): Alert[] {
  const candidates = alerts.filter(alert => !alert.savedBeforeUpgrade).sort((a, b) =>
    Number(b.acknowledged) - Number(a.acknowledged) ||
    (a.createdAt || a.timestamp || '').localeCompare(b.createdAt || b.timestamp || '') ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const removed = new Set(candidates.slice(0, Math.max(0, candidates.length - MAX_MONITORING_ALERTS)).map(a => a.id));
  return alerts.filter(alert => !removed.has(alert.id));
}
/**
 * One try at saving. `marker` is the clear marker noted when the alert or the acknowledgement was
 * queued. `stamp` is given for the retry of a pending save and left out for a first save, which
 * always writes. `clears` is this tab's count of Clear all when the save was queued: a save queued
 * before a Clear all writes and keeps a failed save waiting, and shows nothing. A repeat adds
 * `repeats` to the stored count.
 */
async function saveAlert(
  alert: Alert, mode: SaveMode, marker: string, stamp?: ClearStamp, fresh?: FreshCard, clears = localClears, repeats = 1,
): Promise<void> {
  const shows = () => clears === localClears;
  if (mode === 'repeat' && !stamp) {
    // A repeat queued behind one that found the card cleared or acknowledged goes on the card
    // that replaced it, as that card's next repeat, under the clear boundary that card was saved
    // under: a clear in another tab since then cancels it.
    const replacement = latestReplacement(alert.id);
    if (replacement) {
      const current = useMonitoringStore.getState().alerts.find((a) => a.id === replacement.id);
      const moved: Alert = {
        ...alert, id: replacement.id, createdAt: replacement.createdAt,
        repeats: (current?.repeats ?? 0) + 1, savedBeforeUpgrade: undefined,
      };
      if (raisedByThisWatch(alert.id)) watchRaised(replacement.id);
      // The fresh card's own save failed and waits: the repeat goes with that save, and counts
      // from it.
      const waiting = unsavedAlerts.get(moved.id);
      if (waiting) {
        const joined = joinWaiting(moved, waiting);
        if (shows()) showUnlessNewer(joined.alert);
        return saveAlert(joined.alert, waiting.mode, waiting.stamp.marker, waiting.stamp, fresh, clears, joined.repeats);
      }
      if (shows()) showUnlessNewer(moved);
      return saveAlert(moved, 'repeat', marker, replacement.stamp, fresh, clears);
    }
    // The card's own save failed and waits: there is no stored card to check, so the repeat is
    // saved the way that save will be, under its stamp, and counts from it.
    const pending = unsavedAlerts.get(alert.id);
    if (pending) {
      const joined = joinWaiting(alert, pending);
      return saveAlert(joined.alert, pending.mode, pending.stamp.marker, pending.stamp, fresh, clears, joined.repeats);
    }
  }
  const generation = getLocalDataGeneration();
  const record = { ...alert, monitoring: true, createdAt: alert.createdAt || alert.timestamp || new Date().toISOString() };
  const saved: { result?: string } = {};
  const outcome:
    | { kind: 'saved' | 'gone' | 'cancelled' | 'failed' }
    | { kind: 'updated'; repeats?: number }
    | { kind: 'stale'; stored: Alert | null; generation: string } =
    mode === 'repeat'
      ? await repeatCachedAlert(record, stamp, repeats)
      : mode === 'update'
        ? { kind: await updateCachedAlert(record, stamp) }
        : { kind: !(await cacheAlert(record, stamp, saved)) ? 'failed' : saved.result === 'cancelled' ? 'cancelled' : 'saved' };
  if (!isCurrentLocalData(generation)) return;
  if (outcome.kind === 'failed') {
    unsavedAlerts.set(alert.id, { alert, mode, fresh, ...(mode === 'repeat' ? { repeats } : {}),
      stamp: stamp && stamp.generation !== null ? stamp : pendingClearStamp(stamp ? stamp.marker : marker) });
    const kept = new Set(boundedAlerts([...unsavedAlerts.values()].map((entry) => entry.alert)).map((a) => a.id));
    for (const id of [...unsavedAlerts.keys()]) if (!kept.has(id)) unsavedAlerts.delete(id);
    return;
  }
  unsavedAlerts.delete(alert.id);
  if (outcome.kind === 'stale' && fresh) {
    await showOnFreshCard(alert, outcome.stored, marker, fresh, { marker, generation: outcome.generation }, clears, repeats);
    return;
  }
  if (!shows()) return;
  // The record this acknowledgement was for is no longer stored: nothing was written.
  if (outcome.kind === 'gone') useMonitoringStore.setState((state) => ({ alerts: state.alerts.filter((a) => a.id !== alert.id) }));
  // A clear came after the save's stamp: the alert is not shown either.
  if (outcome.kind === 'cancelled' && mode !== 'update') {
    useMonitoringStore.setState((state) => ({ alerts: state.alerts.filter((a) => a.id !== alert.id) }));
  }
  // The card shows the count the save made, and the saved reading unless it shows a newer one.
  if (outcome.kind === 'updated' && mode === 'repeat' && typeof outcome.repeats === 'number') {
    const repeats = outcome.repeats;
    useMonitoringStore.setState((state) => ({
      alerts: state.alerts.map((a) => a.id !== alert.id ? a
        : timeOf(a) > timeOf(alert) ? { ...a, repeats: Math.max(a.repeats ?? 0, repeats) }
          // An acknowledgement made on screen since the repeat was queued stays; its own save follows.
          : { ...a, ...alert, acknowledged: a.acknowledged, repeats }),
    }));
  }
}

/**
 * Another tab cleared, removed or acknowledged the card a repeat was for. The card is shown as it
 * is stored, or left out when it is gone, and the repeat goes on a fresh card of its own: it starts
 * at the repeat's time and counts no repeats. `occurrences` is how many alerts the save carries:
 * repeats whose saves failed go on the fresh card together, the first as the card and the rest as
 * its repeats.
 */
async function showOnFreshCard(
  alert: Alert, stored: Alert | null, marker: string, fresh: FreshCard, stamp: ClearStamp, clears: number,
  occurrences = 1,
): Promise<void> {
  const { id, createdAt } = fresh(alert.id);
  replacements.set(alert.id, { id, createdAt, stamp });
  // The repeat sounds on its fresh card when the running watch raised the card it replaces; a
  // watch that has ended forgot that card, so its fresh card stays silent.
  if (raisedByThisWatch(alert.id)) watchRaised(id);
  const card: Alert = {
    ...alert, id, createdAt, timestamp: alert.timestamp || createdAt,
    repeats: occurrences > 1 ? occurrences - 1 : undefined, savedBeforeUpgrade: undefined,
  };
  const kept = stored ? { ...stored, severity: knownSeverity(stored.severity) } : null;
  // Queued before this tab's Clear all: the fresh card is saved, and the clear after it removes it.
  if (clears === localClears) useMonitoringStore.setState((state) => ({
    alerts: boundedAlerts([card, ...state.alerts.flatMap((a) =>
      a.id === card.id ? [] : a.id !== alert.id ? [a] : kept ? [kept] : [])]),
  }));
  // Saved under the clear generation the stale card was read with: a clear in another tab since
  // then cancels it.
  await saveAlert(card, 'create', marker, stamp, undefined, clears);
}

export const useMonitoringStore = create<MonitoringState>()(
  persist(
    (set, get) => ({
      // Initial state
      isConnected: false,
      isStreaming: false,
      streamId: null,
      scenario: null,
      streams: [],
      motionScore: 0,
      audioLevel: 0,
      hasCrying: false,
      alerts: [],
      alertsRead: false,
      alertsReadFailed: false,
      settings: DEFAULT_SETTINGS,

      // Session timer state
      sessionExpiresAt: null,
      sessionDurationHours: 24,
      sessionStartedAt: null,

      // Actions
      setConnected: (connected) => set({ isConnected: connected }),
      
      setStreaming: (streaming) => set({ isStreaming: streaming }),

      setStreamId: (id) => set({ streamId: id }),

      setScenario: (scenario) => set({ scenario }),

      setMotionScore: (score) => set({ motionScore: score }),

      setAudioLevel: (level) => set({ audioLevel: level }),

      setHasCrying: (crying) => set({ hasCrying: crying }),

      addAlert: (alert, options) => {
        const dated = {
          ...alert,
          savedBeforeUpgrade: get().alerts.find(a => a.id === alert.id)?.savedBeforeUpgrade,
          severity: knownSeverity(alert.severity),
          createdAt: alert.createdAt || alert.timestamp || new Date().toISOString(),
        };
        // An alert added here was raised in this tab; one read from the device's saved list was not,
        // nor a late alert of a watch that has ended.
        if (options?.raised !== false) watchRaised(dated.id);
        set((state) => ({ alerts: boundedAlerts([dated, ...state.alerts.filter(a => a.id !== dated.id)]) }));
        // The marker is noted when the save is queued, not when it runs.
        const marker = readLocalClearMarker();
        const fresh = options?.fresh;
        const clears = localClears;
        writeAlerts(() => saveAlert(dated, fresh ? 'repeat' : 'create', marker, undefined, fresh, clears));
      },

      removeAlert: (id) => {
        set((state) => ({ alerts: state.alerts.filter(a => a.id !== id) }));
        writeAlerts(async () => {
          unsavedAlerts.delete(id);
          await deleteCachedMonitoringAlert(id);
        });
      },

      deleteSaved: (records) => new Promise((resolve) => {
        alertRevision++;
        const generation = getLocalDataGeneration();
        alertWrites = alertWrites.then(async () => {
          // A Clear all data since the press has already taken them.
          if (!isCurrentLocalData(generation)) {
            resolve({ result: 'failed' });
            return;
          }
          try {
            // The pictures the listed alerts show, also of an alert whose own save failed and so is held in memory alone.
            const asked = new Set(records.alertIds);
            const alertPictures = get().alerts
              .filter((alert) => asked.has(alert.id) && typeof alert.pictureId === 'string')
              .map((alert) => ({ alertId: alert.id, pictureId: alert.pictureId as string, ...(alert.kind ? { kind: alert.kind } : {}) }));
            const pictureIds = await deleteHistoryRecords({ ...records, alertPictures: [...(records.alertPictures ?? []), ...alertPictures] });
            const gone = new Set(records.alertIds);
            for (const id of gone) unsavedAlerts.delete(id);
            // A deleted card takes no more repeats: the event's next repeat starts a card of its own.
            for (const [stale, fresh] of [...replacements]) {
              if (gone.has(stale) || gone.has(fresh.id)) replacements.delete(stale);
            }
            set((state) => ({ alerts: state.alerts.filter(a => !gone.has(a.id)) }));
            resolve({ result: 'deleted', pictureIds });
          } catch (error) {
            console.warn('[Monitoring] Could not delete alert history:', error);
            resolve({ result: 'failed' });
          }
        });
      }),

      acknowledgeAlert: (id) => {
        set((state) => ({ alerts: state.alerts.map(a => a.id === id ? { ...a, acknowledged: true } : a) }));
        const alert = get().alerts.find(a => a.id === id);
        if (alert) {
          const marker = readLocalClearMarker();
          const clears = localClears;
          writeAlerts(() => {
            // The repeat acknowledged as it showed went on a fresh card: that card is the one
            // acknowledged, and the card it replaced keeps what is stored. Queued before this
            // tab's Clear all, the acknowledgement is written and changes nothing on screen.
            // A Clear all in this tab since it was queued has emptied the list. The fresh card is
            // acknowledged as it was saved: the clear removes it, or it stays acknowledged should
            // the clear fail.
            const replacement = latestReplacement(id);
            const cleared = replacement && clears !== localClears
              ? unsavedAlerts.get(replacement.id)?.alert ?? ({ id: replacement.id } as Alert)
              : undefined;
            const target = replacement
              ? get().alerts.find(a => a.id === replacement.id) ?? cleared
              : alert;
            if (!target) return Promise.resolve();
            const acknowledged = { ...target, acknowledged: true };
            if (replacement && clears === localClears) {
              set((state) => ({ alerts: state.alerts.map(a => a.id === acknowledged.id ? acknowledged : a) }));
            }
            // A save that still waits is retried with the acknowledgement, under the stamp it has.
            // Any other alert is a saved one: only its acknowledgement is written, so the saved
            // record keeps its count and reading, and it is never created again.
            const pending = unsavedAlerts.get(acknowledged.id);
            return pending
              ? saveAlert(acknowledged, pending.mode, pending.stamp.marker, pending.stamp, pending.fresh, clears, pending.repeats)
              : saveAlert({ id: acknowledged.id, acknowledged: true } as Alert, 'update', marker, undefined, undefined, clears);
          });
        }
      },

      clearAlerts: () => {
        localClears++;
        set({ alerts: [] });
        // The saves queued before the clear have run. Those that failed and wait are dropped once
        // the clear is written: a clear that fails leaves them for their retry.
        writeAlerts(async () => {
          await clearCachedMonitoringAlerts();
          unsavedAlerts.clear();
          // The fresh cards the clear removed take no more repeats: a repeat after it goes on a
          // card of its own.
          replacements.clear();
        });
      },

      hydrateAlerts: async () => {
        // Read before the wait, so an alert queued during it makes this read run again.
        const revision = alertRevision;
        const retries = [...unsavedAlerts.values()];
        if (retries.length) writeAlerts(async () => {
          for (const entry of retries) {
            // A queued clear or acknowledgement may have replaced this pending save.
            if (unsavedAlerts.get(entry.alert.id) === entry) {
              await saveAlert(entry.alert, entry.mode, entry.stamp.marker, entry.stamp, entry.fresh, localClears, entry.repeats);
            }
          }
        }, false);
        await alertWrites;
        let saved: Alert[];
        try {
          saved = (await getCachedMonitoringAlerts())
            .map((alert: Alert) => ({ ...alert, severity: knownSeverity(alert.severity) }));
        } catch (error) {
          // Unavailable storage is not an empty history. Keep the list on screen.
          console.warn('[Monitoring] Could not read alert history:', error);
          set(state => ({ alerts: boundedAlerts(state.alerts), alertsRead: true, alertsReadFailed: true }));
          return;
        }
        if (revision !== alertRevision) return get().hydrateAlerts();
        // A waiting acknowledgement carries the acknowledgement alone: it shows on its saved card,
        // and one whose card is gone shows nothing until its retry says so.
        const savedById = new Map(saved.map((alert) => [alert.id, alert]));
        const pending = [...unsavedAlerts.values()].flatMap((entry) => {
          if (entry.mode !== 'update') return [entry.alert];
          const card = savedById.get(entry.alert.id);
          return card ? [{ ...card, ...entry.alert }] : [];
        });
        const pendingIds = new Set(pending.map(alert => alert.id));
        set({ alerts: boundedAlerts([...pending, ...saved.filter(alert => !pendingIds.has(alert.id))]), alertsRead: true, alertsReadFailed: false });
      },

      addStream: (stream) =>
        set((state) => ({
          streams: [...state.streams, stream],
        })),

      removeStream: (id) =>
        set((state) => ({
          streams: state.streams.filter((s) => s.id !== id),
        })),

      updateStream: (id, update) =>
        set((state) => ({
          streams: state.streams.map((s) =>
            s.id === id ? { ...s, ...update } : s
          ),
        })),

      updateSettings: (update) =>
        set((state) => ({
          settings: { ...state.settings, ...update },
        })),

      // Session timer actions
      startSession: (durationHours = 24) => {
        const { scenario } = get();
        // Only apply timer to monitoring modes, not security or lost-found
        if (scenario === 'security') return;
        
        const clampedHours = Math.max(1, Math.min(24, durationHours));
        const now = Date.now();
        const expiresAt = now + clampedHours * 60 * 60 * 1000;
        
        set({
          sessionStartedAt: now,
          sessionExpiresAt: expiresAt,
          sessionDurationHours: clampedHours,
        });
      },

      endSession: () => {
        set({
          sessionStartedAt: null,
          sessionExpiresAt: null,
        });
      },

      extendSession: (additionalHours) => {
        const { sessionExpiresAt } = get();
        if (!sessionExpiresAt) return;

        const now = Date.now();
        const currentRemaining = sessionExpiresAt - now;
        const additionalMs = additionalHours * 60 * 60 * 1000;
        const maxDurationMs = 24 * 60 * 60 * 1000;
        
        const newRemaining = Math.min(maxDurationMs, currentRemaining + additionalMs);
        
        set({
          sessionExpiresAt: now + newRemaining,
        });
      },

      isSessionExpired: () => {
        const { sessionExpiresAt, scenario } = get();
        // Security mode never expires
        if (scenario === 'security') return false;
        if (!sessionExpiresAt) return false;
        return Date.now() >= sessionExpiresAt;
      },

      getSessionRemaining: () => {
        const { sessionExpiresAt } = get();
        if (!sessionExpiresAt) return 0;
        return Math.max(0, sessionExpiresAt - Date.now());
      },

      reset: () => {
        unsavedAlerts.clear();
        writeAlerts(async () => {
          unsavedAlerts.clear();
          await clearCachedMonitoringAlerts();
        });
        set({
          isConnected: false,
          isStreaming: false,
          streamId: null,
          scenario: null,
          streams: [],
          motionScore: 0,
          audioLevel: 0,
          hasCrying: false,
          alerts: [],
          alertsReadFailed: false,
          settings: DEFAULT_SETTINGS,
          sessionExpiresAt: null,
          sessionDurationHours: 24,
          sessionStartedAt: null,
        });
      },
    }),
    {
      name: 'safeos-monitoring',
      // Every app page reads the saved alerts into this store as it opens. A
      // browser that refuses storage keeps the list for the visit, and the
      // refused write is never thrown out of the read.
      storage: createJSONStorage(() => guardedStorage),
      partialize: (state) => ({
        settings: state.settings,
        // Don't persist real-time data
      }),
    }
  )
);

// =============================================================================
// Selectors (for performance optimization)
// =============================================================================

export const selectIsStreaming = (state: MonitoringState) => state.isStreaming;
export const selectStreamId = (state: MonitoringState) => state.streamId;
export const selectScenario = (state: MonitoringState) => state.scenario;
export const selectAlerts = (state: MonitoringState) => state.alerts;
export const selectUnacknowledgedAlerts = (state: MonitoringState) =>
  state.alerts.filter((a) => !a.acknowledged);
export const selectSettings = (state: MonitoringState) => state.settings;
export const selectMotionScore = (state: MonitoringState) => state.motionScore;
export const selectAudioLevel = (state: MonitoringState) => state.audioLevel;

export default useMonitoringStore;
