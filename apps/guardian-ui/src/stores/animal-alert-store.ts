/**
 * Animal Alert Store
 * 
 * Zustand store for animal/wildlife detection settings
 * and detection history management.
 * 
 * @module stores/animal-alert-store
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mergeFrameSettings } from './merge-frame-settings';
import type { AnimalDetection, AnimalType, SizeCategory, DangerLevel } from '../lib/animal-detection';
import { guardedStorage, lastReadRefused, lastWriteRefused } from '../lib/storage-full';
import { alertsChanged } from '../lib/tab-channel';
import { MAX_WILDLIFE_SIGHTINGS } from '../lib/storage-limits';
import { VISIT_SAVE_STEP_MS } from '../lib/animal-visits';

// =============================================================================
// Types
// =============================================================================

export type AlertMode = 'voice' | 'sound' | 'both' | 'silent';

export interface AnimalAlertSettings {
  // Enable/disable by size
  largeAnimalAlertEnabled: boolean;
  smallAnimalAlertEnabled: boolean;
  mediumAnimalAlertEnabled: boolean;
  /** When absent, use the saved choices by size. */
  soundingKinds?: AnimalType[];
  
  // Enable/disable by danger level
  dangerAlertEnabled: boolean;
  cautionAlertEnabled: boolean;
  
  // Alert modes
  alertMode: AlertMode;
  alertVolume: number;
  voiceRate: number;
  
  // Detection settings
  confidenceThreshold: number;
  motionThreshold: number;
  
  // Notifications
  browserNotifications: boolean;
  flashScreen: boolean;
  
  // Recording: whether a sighting keeps its picture is Keep alert pictures' choice (lib/alert-pictures/keeper).
  maxStoredFrames: number;
}

export const DEFAULT_ANIMAL_SETTINGS: AnimalAlertSettings = {
  largeAnimalAlertEnabled: true,
  smallAnimalAlertEnabled: true,
  mediumAnimalAlertEnabled: true,
  dangerAlertEnabled: true,
  cautionAlertEnabled: true,
  alertMode: 'sound',
  alertVolume: 80,
  voiceRate: 1.0,
  confidenceThreshold: 0.5,
  motionThreshold: 15,
  browserNotifications: true,
  flashScreen: true,
  maxStoredFrames: MAX_WILDLIFE_SIGHTINGS,
};

export interface DetectionHistoryEntry extends AnimalDetection {
  acknowledged: boolean;
  notes: string;
  exported: boolean;
  /**
   * The last time, in ms, the check named this kind during the visit the
   * entry stands for; absent until it names it again. One entry stands for
   * one visit (lib/animal-visits), and its timestamp is the visit's start.
   */
  lastSeen?: number;
}

export interface AnimalAlertState {
  // Settings
  settings: AnimalAlertSettings;
  
  // Runtime state
  isMonitoring: boolean;
  lastDetectionTime: number | null;
  currentDetections: AnimalDetection[];
  
  // History
  detectionHistory: DetectionHistoryEntry[];
  totalDetections: number;
  /** When a tab last cleared History, in ms; 0 when none has. Saved with the list, in the same write. */
  historyClearedAt: number;
  
  // Filters for UI
  sizeFilter: SizeCategory[];
  dangerFilter: DangerLevel[];
  
  // Actions
  updateSettings: (settings: Partial<AnimalAlertSettings>) => void;
  
  setMonitoring: (monitoring: boolean) => void;
  
  addDetection: (detection: AnimalDetection) => void;
  addDetections: (detections: AnimalDetection[]) => void;
  clearCurrentDetections: () => void;
  /**
   * Moves each named visit's last time on to the time given, in every tab; an earlier time changes
   * nothing. A visit is written only once its saved time is VISIT_SAVE_STEP_MS
   * behind, or at once with `force` (a visit that ended, or the watch's end). Answers the ids of
   * the visits whose entry the list no longer holds (trimmed to the list's limit, or deleted or
   * cleared while the animal stays), so the page can keep a new one.
   */
  extendVisits: (updates: { id: string; at: number }[], options?: { force?: boolean }) => string[];
  
  acknowledgeDetection: (id: string) => void;
  acknowledgeDetections: (ids: string[]) => void;
  updateDetectionNotes: (id: string, notes: string) => void;
  /** Marks sightings as put in a downloaded bundle, so an incremental bundle leaves them out. */
  markDetectionsExported: (ids: string[]) => void;
  deleteDetection: (id: string) => void;
  /** Deletes the named sightings, in every tab. */
  /** False when the browser refused to write the list without them: they stay, as the saved copy holds them. */
  deleteDetections: (ids: string[]) => boolean;
  clearHistory: () => void;
  /**
   * Deletes the pictures of the sightings seen at or before `olderThan` (every sighting's when it is
   * null), as the browser holds them for every tab; each sighting stays with its time and animal.
   * `stillChosen` false deletes nothing. Answers how many went, or `failed` when the browser refused
   * to write the list without them: they stay, as the saved copy holds them.
   */
  dropPictures: (olderThan: number | null, stillChosen?: () => boolean) => number | 'failed';
  /** How many sightings keep a picture, as the browser holds them for every tab. */
  countPictures: () => number;
  
  setSizeFilter: (sizes: SizeCategory[]) => void;
  setDangerFilter: (levels: DangerLevel[]) => void;
  
  getFilteredHistory: () => DetectionHistoryEntry[];
  getLargeAnimalCount: () => number;
  getMediumAnimalCount: () => number;
  getSmallAnimalCount: () => number;
  getDangerousCount: () => number;
  
  reset: () => void;
}

// =============================================================================
// Store
// =============================================================================

const STORE_NAME = 'safeos-animal-alerts';

/** The sightings as the last write of any tab left them; null when storage cannot be read. */
function storedSightings(): DetectionHistoryEntry[] | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE_NAME) ?? 'null') as {
      state?: { detectionHistory?: unknown };
    } | null;
    const list = saved?.state?.detectionHistory;
    return Array.isArray(list)
      ? list.filter((entry): entry is DetectionHistoryEntry => typeof entry?.id === 'string')
      : [];
  } catch {
    return null;
  }
}

const seenAt = (entry: DetectionHistoryEntry) => (Number.isFinite(entry.timestamp) ? entry.timestamp : 0);

/**
 * When a tab last cleared History, as the stored list records it; null when
 * none has or storage cannot be read. A sighting a tab could not save before
 * then went with the rest, so no tab's later write brings it back. The time is
 * saved with the cleared list, in the same write, so storage never holds the
 * one without the other.
 */
function storedClearedAt(): number | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE_NAME) ?? 'null') as {
      state?: { historyClearedAt?: unknown };
    } | null;
    const at = saved?.state?.historyClearedAt;
    return typeof at === 'number' && Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

// The sightings this tab saved that storage has not held yet: the last
// write has not been read back, or storage refused it on a device out of
// room. Each leaves the list once storage holds it.
const unstored = new Set<string>();

/** Notes this tab's new sightings, and lets go of each that storage holds now. */
function noteStored(added: string[] = []): void {
  added.forEach((id) => unstored.add(id));
  const stored = storedSightings();
  if (stored) stored.forEach((entry) => unstored.delete(entry.id));
}

/**
 * Every open tab writes the one stored list: the watching tab saves a visit
 * and moves its last time on while the animal stays, and any tab marks sightings
 * seen or deletes them. A tab's copy can be seconds old, so each write starts
 * from the list as stored, joined by id with the tab's own copy: a sighting
 * is seen when either side has seen it, and a sighting the stored list lacks
 * is kept only while this tab saved it and storage has not held it (a device
 * out of room holds this visit's sightings that storage refused). So no
 * tab's write takes back what another saved, marked or deleted.
 */
function withStored(own: DetectionHistoryEntry[]): DetectionHistoryEntry[] {
  const stored = storedSightings();
  if (!stored) return own;
  const mine = new Map(own.map((entry) => [entry.id, entry]));
  const byId = new Map<string, DetectionHistoryEntry>();
  for (const entry of stored) {
    const kept = mine.get(entry.id);
    if (!kept) {
      byId.set(entry.id, entry);
      continue;
    }
    // A visit's last time only moves on, so the later of the two stands: a write storage refused
    // never takes it back.
    const lastSeen = Math.max(entry.lastSeen ?? entry.timestamp, kept.lastSeen ?? kept.timestamp);
    byId.set(entry.id, {
      ...entry,
      acknowledged: entry.acknowledged === true || kept.acknowledged,
      ...(lastSeen > entry.timestamp ? { lastSeen } : {}),
    });
  }
  const cleared = storedClearedAt();
  for (const entry of own) {
    if (byId.has(entry.id) || !unstored.has(entry.id)) continue;
    // Seen before another tab cleared History, it went with the rest.
    if (cleared !== null && seenAt(entry) <= cleared) continue;
    byId.set(entry.id, entry);
  }
  // A sighting this tab no longer holds, or one a clear took, is no longer waited on.
  for (const id of Array.from(unstored)) if (!mine.has(id) || !byId.has(id)) unstored.delete(id);
  return Array.from(byId.values()).sort((a, b) => seenAt(b) - seenAt(a));
}

// The list this tab last wrote or read from storage, by reference. A write
// whose list is still that one changes no sighting (the store persists its
// whole state after every action, a live sighting cleared or the watch
// stopped too), so storage keeps the list as stored, which another tab may
// have changed since: this tab's copy never takes back another tab's mark or
// delete.
let historyWritten: DetectionHistoryEntry[] | null = null;
function historyToWrite(own: DetectionHistoryEntry[]): DetectionHistoryEntry[] {
  if (own === historyWritten) return storedSightings() ?? own;
  historyWritten = own;
  return own;
}

export const useAnimalAlertStore = create<AnimalAlertState>()<[['zustand/persist', Partial<AnimalAlertState>]]>((setMemory, getMemory, store) =>
  persist<AnimalAlertState, [], [], Partial<AnimalAlertState>>(
    (set, get) => ({
      // Initial state
      settings: DEFAULT_ANIMAL_SETTINGS,
      isMonitoring: false,
      lastDetectionTime: null,
      currentDetections: [],
      detectionHistory: [],
      totalDetections: 0,
      historyClearedAt: 0,
      sizeFilter: ['small', 'medium', 'large'],
      dangerFilter: ['none', 'low', 'medium', 'high', 'extreme'],

      // Settings actions
      updateSettings: (update) =>
        set((state) => ({
          settings: { ...state.settings, ...update },
        })),

      // Monitoring actions
      setMonitoring: (monitoring) => set({ isMonitoring: monitoring }),

      // Detection actions
      addDetection: (detection) => {
        const { settings, detectionHistory } = get();
        
        const entry: DetectionHistoryEntry = {
          ...detection,
          acknowledged: false,
          notes: '',
          exported: false,
        };
        
        // Limit history size
        const newHistory = [entry, ...withStored(detectionHistory)].slice(0, settings.maxStoredFrames);
        
        set({
          currentDetections: [...get().currentDetections, detection],
          detectionHistory: newHistory,
          lastDetectionTime: Date.now(),
          totalDetections: get().totalDetections + 1,
        });
        noteStored([entry.id]);
        alertsChanged();
      },

      addDetections: (detections) => {
        const { settings, detectionHistory } = get();
        
        const entries: DetectionHistoryEntry[] = detections.map(d => ({
          ...d,
          acknowledged: false,
          notes: '',
          exported: false,
        }));
        
        const newHistory = [...entries, ...withStored(detectionHistory)].slice(0, settings.maxStoredFrames);
        
        set({
          currentDetections: [...get().currentDetections, ...detections],
          detectionHistory: newHistory,
          lastDetectionTime: Date.now(),
          totalDetections: get().totalDetections + detections.length,
        });
        noteStored(entries.map((entry) => entry.id));
        alertsChanged();
      },

      clearCurrentDetections: () => set({ currentDetections: [] }),

      extendVisits: (updates, options) => {
        if (updates.length === 0) return [];
        const own = get().detectionHistory;
        const mine = new Map(own.map((d) => [d.id, d]));
        // A visit is written once its saved last time is a step behind, or when this tab no longer
        // holds its entry; the stored list is read only then.
        const due = options?.force ? updates : updates.filter(({ id, at }) => {
          const d = mine.get(id);
          return !d || at - (d.lastSeen ?? d.timestamp) >= VISIT_SAVE_STEP_MS;
        });
        if (due.length === 0) return [];
        const until = new Map(due.map(({ id, at }) => [id, at]));
        let moved = false;
        const list = withStored(own).map((d) => {
          const at = until.get(d.id);
          if (at === undefined || at <= (d.lastSeen ?? d.timestamp)) return d;
          moved = true;
          return { ...d, lastSeen: at };
        });
        const held = new Set(list.map((d) => d.id));
        const gone = due.filter(({ id }) => !held.has(id)).map(({ id }) => id);
        if (moved) {
          set({ detectionHistory: list });
          alertsChanged();
        }
        return gone;
      },

      // History actions
      acknowledgeDetection: (id) => {
        set((state) => ({
          detectionHistory: withStored(state.detectionHistory).map((d) =>
            d.id === id ? { ...d, acknowledged: true } : d
          ),
        }));
        alertsChanged();
      },

      acknowledgeDetections: (ids) => {
        set((state) => {
          const marked = new Set(ids);
          return { detectionHistory: withStored(state.detectionHistory).map((d) => (marked.has(d.id) ? { ...d, acknowledged: true } : d)) };
        });
        alertsChanged();
      },

      updateDetectionNotes: (id, notes) =>
        set((state) => ({
          detectionHistory: withStored(state.detectionHistory).map((d) =>
            d.id === id ? { ...d, notes } : d
          ),
        })),

      markDetectionsExported: (ids) => {
        const put = new Set(ids);
        set((state) => ({
          detectionHistory: withStored(state.detectionHistory).map((d) => (put.has(d.id) ? { ...d, exported: true } : d)),
        }));
      },

      deleteDetection: (id) => {
        set((state) => ({
          detectionHistory: withStored(state.detectionHistory).filter((d) => d.id !== id),
        }));
        alertsChanged();
      },

      deleteDetections: (ids) => {
        const gone = new Set(ids);
        const before = get().detectionHistory;
        set((state) => ({
          detectionHistory: withStored(state.detectionHistory).filter((d) => !gone.has(d.id)),
        }));
        // The saved copy still holds them, and the next read would bring them back: they stay.
        if (lastWriteRefused(STORE_NAME)) {
          // Treat the restored list as already read: the next ordinary write still starts from storage.
          historyWritten = before;
          setMemory({ detectionHistory: before });
          return false;
        }
        alertsChanged();
        return true;
      },

      clearHistory: () => {
        set({ detectionHistory: [], totalDetections: 0, historyClearedAt: Date.now() });
        alertsChanged();
      },

      dropPictures: (olderThan, stillChosen = () => true) => {
        const before = get().detectionHistory;
        const list = withStored(before);
        const gone = new Set(
          list.filter((d) => Boolean(d.frameData) && (olderThan === null || seenAt(d) <= olderThan)).map((d) => d.id),
        );
        if (gone.size === 0 || !stillChosen()) return 0;
        set({
          detectionHistory: list.map((d) => {
            if (!gone.has(d.id)) return d;
            const kept = { ...d };
            delete kept.frameData;
            return kept;
          }),
        });
        // The saved copy still holds them, and the next read would bring them back: they stay.
        if (lastWriteRefused(STORE_NAME)) {
          historyWritten = before;
          setMemory({ detectionHistory: before });
          return 'failed';
        }
        alertsChanged();
        return gone.size;
      },

      countPictures: () => withStored(get().detectionHistory).filter((d) => Boolean(d.frameData)).length,

      // Filter actions
      setSizeFilter: (sizeFilter) => set({ sizeFilter }),
      setDangerFilter: (dangerFilter) => set({ dangerFilter }),

      // Selectors
      getFilteredHistory: () => {
        const { detectionHistory, sizeFilter, dangerFilter } = get();
        return detectionHistory.filter(
          (d) => sizeFilter.includes(d.sizeCategory) && dangerFilter.includes(d.dangerLevel)
        );
      },

      getLargeAnimalCount: () => {
        const { detectionHistory } = get();
        return detectionHistory.filter((d) => d.sizeCategory === 'large').length;
      },

      getMediumAnimalCount: () => {
        const { detectionHistory } = get();
        return detectionHistory.filter((d) => d.sizeCategory === 'medium').length;
      },

      getSmallAnimalCount: () => {
        const { detectionHistory } = get();
        return detectionHistory.filter((d) => d.sizeCategory === 'small').length;
      },

      getDangerousCount: () => {
        const { detectionHistory } = get();
        return detectionHistory.filter(
          (d) => d.dangerLevel === 'high' || d.dangerLevel === 'extreme'
        ).length;
      },

      // Reset
      reset: () =>
        set({
          isMonitoring: false,
          lastDetectionTime: null,
          currentDetections: [],
        }),
    }),
    {
      name: STORE_NAME,
      merge: mergeFrameSettings,
      // A full device keeps the sighting for the visit and the alert goes on.
      // A sighting read from storage again calls none of the actions above,
      // so two tabs never answer each other without end.
      storage: createJSONStorage(() => guardedStorage),
      onRehydrateStorage: () => (state) => {
        if (state) historyWritten = state.detectionHistory;
      },
      partialize: (state) => ({
        settings: state.settings,
        detectionHistory: historyToWrite(state.detectionHistory),
        totalDetections: state.totalDetections,
        // The newest clear any tab saved: a tab that has not heard of another's clear keeps it.
        historyClearedAt: Math.max(state.historyClearedAt || 0, storedClearedAt() ?? 0),
        sizeFilter: state.sizeFilter,
        dangerFilter: state.dangerFilter,
      }),
    }
  )(setMemory, getMemory, store)
);

// =============================================================================
// Selectors
// =============================================================================

export const selectSettings = (state: AnimalAlertState) => state.settings;
export const selectIsMonitoring = (state: AnimalAlertState) => state.isMonitoring;
export const selectCurrentDetections = (state: AnimalAlertState) => state.currentDetections;
export const selectDetectionHistory = (state: AnimalAlertState) => state.detectionHistory;

export const selectUnacknowledgedCount = (state: AnimalAlertState) =>
  state.detectionHistory.filter((d) => !d.acknowledged).length;

export const selectRecentDetections = (state: AnimalAlertState, limit = 10) =>
  state.detectionHistory.slice(0, limit);

export const selectDangerousDetections = (state: AnimalAlertState) =>
  state.detectionHistory.filter(
    (d) => d.dangerLevel === 'high' || d.dangerLevel === 'extreme'
  );

export const selectLargeAnimals = (state: AnimalAlertState) =>
  state.detectionHistory.filter((d) => d.sizeCategory === 'large');

export const selectSmallAnimals = (state: AnimalAlertState) =>
  state.detectionHistory.filter((d) => d.sizeCategory === 'small');

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Check if detection should trigger alert based on settings
 */
export function shouldAlert(
  detection: AnimalDetection,
  settings: AnimalAlertSettings
): boolean {
  // Check size-based settings
  if (detection.sizeCategory === 'large' && !settings.largeAnimalAlertEnabled) {
    return false;
  }
  if (detection.sizeCategory === 'small' && !settings.smallAnimalAlertEnabled) {
    return false;
  }
  if (detection.sizeCategory === 'medium' && !settings.mediumAnimalAlertEnabled) {
    return false;
  }
  
  // No setting reads a danger level: nothing rates how dangerous an animal
  // is, and a danger switch an earlier version saved has no control left to
  // turn it back on.
  return true;
}

/**
 * Get alert priority for detection
 */
export function getAlertPriority(detection: AnimalDetection): number {
  const dangerWeight: Record<DangerLevel, number> = {
    extreme: 100,
    high: 80,
    medium: 50,
    low: 20,
    none: 0,
  };
  
  const sizeWeight: Record<SizeCategory, number> = {
    large: 30,
    medium: 20,
    small: 10,
  };
  
  return dangerWeight[detection.dangerLevel] + sizeWeight[detection.sizeCategory];
}

/**
 * Sort detections by priority
 */
export function sortByPriority(detections: AnimalDetection[]): AnimalDetection[] {
  return [...detections].sort((a, b) => getAlertPriority(b) - getAlertPriority(a));
}

export default useAnimalAlertStore;


export const animalVisitsReadFailed = () => lastReadRefused(STORE_NAME);
