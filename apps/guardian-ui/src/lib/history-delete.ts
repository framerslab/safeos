/**
 * Deleting what History lists
 *
 * History lists four kinds of entry kept on this device: the watch's alerts
 * (each with its picture), Lost and Found frames an earlier version saved,
 * People frames and Wildlife sightings. A delete names the entries it takes,
 * counted when the person presses the key, so an alert a running watch adds
 * meanwhile stays. The watch's alerts and the frames leave in one transaction
 * of the client store, which tells every tab; the sightings leave the
 * Wildlife store. Settings, pets, sounds and setup are never touched here:
 * Clear all data on Settings, Data on this device does that.
 *
 * @module lib/history-delete
 */

import { useMonitoringStore } from '@/stores/monitoring-store';
import { useAnimalAlertStore } from '@/stores/animal-alert-store';
import { forgetDeletedPictures, recountPictures } from '@/lib/alert-pictures/keeper';

export type HistorySource = 'alert' | 'lost_found' | 'intrusion' | 'wildlife';

/** One entry of History: where it is kept, its id there, and its time (NaN or -Infinity when it has none). */
export interface HistoryEntryRef {
  source: HistorySource;
  id: string;
  timestamp: number;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/** What Clear history deletes: the rows the list shows, those older than a day or a week, or everything. */
export type ClearScope = 'list' | 'day' | 'week' | 'all';

export const keyOf = (entry: Pick<HistoryEntryRef, 'source' | 'id'>): string => `${entry.source}:${entry.id}`;

/** The entries older than `days` days at `now`; an entry with no time counts as older. */
export function olderThan<T extends HistoryEntryRef>(entries: readonly T[], days: number, now: number): T[] {
  const cutoff = now - days * DAY_MS;
  return entries.filter((entry) => !Number.isFinite(entry.timestamp) || entry.timestamp < cutoff);
}

/** The entries a scope takes: `all` is every entry kept, `listed` the rows the list shows. */
export function entriesFor<T extends HistoryEntryRef>(scope: ClearScope, all: readonly T[], listed: readonly T[], now: number): T[] {
  if (scope === 'list') return [...listed];
  if (scope === 'day') return olderThan(all, 1, now);
  if (scope === 'week') return olderThan(all, 7, now);
  return [...all];
}

/** The entries' ids by the store they are kept in. */
export function bySource(entries: readonly HistoryEntryRef[]): {
  alertIds: string[];
  matchFrameIds: string[];
  intrusionFrameIds: string[];
  sightingIds: string[];
} {
  const ids = { alertIds: [] as string[], matchFrameIds: [] as string[], intrusionFrameIds: [] as string[], sightingIds: [] as string[] };
  for (const entry of entries) {
    if (entry.source === 'alert') ids.alertIds.push(entry.id);
    else if (entry.source === 'lost_found') ids.matchFrameIds.push(entry.id);
    else if (entry.source === 'intrusion') ids.intrusionFrameIds.push(entry.id);
    else ids.sightingIds.push(entry.id);
  }
  return ids;
}

/**
 * Deletes the entries from every store History reads, each watch alert with
 * its picture, and tells every tab. Answers which were deleted and which
 * were not; nothing leaves the screen before its store has answered.
 */
export async function deleteEntries<T extends HistoryEntryRef>(entries: readonly T[]): Promise<{ deleted: T[]; failed: T[] }> {
  const deleted: T[] = [];
  const failed: T[] = [];
  const stored = entries.filter((entry) => entry.source !== 'wildlife');
  if (stored.length > 0) {
    const { alertIds, matchFrameIds, intrusionFrameIds } = bySource(stored);
    const answer = await useMonitoringStore.getState().deleteSaved({ alertIds, matchFrameIds, intrusionFrameIds });
    if (answer.result === 'deleted') {
      deleted.push(...stored);
      if (answer.pictureIds.length > 0) await forgetDeletedPictures(answer.pictureIds);
    } else {
      failed.push(...stored);
    }
  }
  const sightings = entries.filter((entry) => entry.source === 'wildlife');
  if (sightings.length > 0) {
    try {
      // False when the browser refused to write the list without them: the saved copy still holds them.
      if (useAnimalAlertStore.getState().deleteDetections(sightings.map((entry) => entry.id)) === false) failed.push(...sightings);
      else deleted.push(...sightings);
    } catch {
      failed.push(...sightings);
    }
  }
  // A People alert or a Wildlife sighting keeps its picture in its own record: the count of kept pictures is read again.
  if (deleted.some((entry) => entry.source === 'intrusion' || entry.source === 'wildlife')) await recountPictures();
  return { deleted, failed };
}

// =============================================================================
// Words
// =============================================================================

export const RELOAD_FIRST = 'Reload this page before deleting.';
export const KEEP_IT = 'Keep it';
export const KEEP_THEM = 'Keep them';
export const keepWords = (count: number): string => (count === 1 ? KEEP_IT : KEEP_THEM);

/** "1 alert" or "3 alerts". */
export const alertsWord = (count: number): string => (count === 1 ? '1 alert' : `${count} alerts`);

/** "Delete 3 alerts", "Delete all 3 alerts" or "Delete 1 alert". */
export const deleteAlertsKey = (count: number, all = false): string =>
  count === 1 ? 'Delete 1 alert' : all ? `Delete all ${count} alerts` : `Delete ${count} alerts`;

/** "Deleting 3 alerts…" */
export const deletingAlerts = (count: number): string => `Deleting ${alertsWord(count)}…`;

/** "Deleted 3 alerts." or "Deleted 1 alert." */
export const deletedAlerts = (count: number): string => `Deleted ${alertsWord(count)}.`;

// One alert, from its row
export const DELETE_ALERT = 'Delete alert';
export const DELETE_RESULT = 'Delete result';
export const DELETING = 'Deleting…';
export const deleteAlertName = (described: string): string => `${DELETE_ALERT}: ${described}`;
export const ONE_WITH_PICTURE = 'Delete this alert and its picture? This cannot be undone.';
export const ONE_ALONE = 'Delete this alert? This cannot be undone.';
export const ONE_ON_SERVER = 'Delete this alert from the server? This cannot be undone.';
export const RESULT_ON_SERVER = 'Delete this analysis result from the server? This cannot be undone.';
export const ONE_FAILED = 'This alert could not be deleted on this device. Press Delete alert to try again.';
export const ONE_FAILED_SERVER = 'This alert could not be deleted on the server. Press Delete alert to try again.';
export const ONE_RESULT_FAILED_SERVER = 'This analysis result could not be deleted on the server. Press Delete result to try again.';
export const ONE_OFFLINE = 'No connection to the server. This alert stays on the server.';
export const SIGN_IN_TO_DELETE = 'Sign in to the server to delete its alerts.';

// Several, from the select state
export const SELECT = 'Select';
export const SELECT_NONE = 'Select none';
export const CANCEL = 'Cancel';
export const TICK_TO_DELETE = 'Tick the alerts to delete.';
export const selectAll = (count: number): string => `Select all ${count}`;
export const selectedWords = (count: number): string => `${count} selected`;
export const tickName = (described: string): string => `Select: ${described}`;
export const deleteSelectedQuestion = (count: number): string =>
  count === 1 ? 'Delete 1 alert and its picture? This cannot be undone.' : `Delete ${count} alerts and their pictures? This cannot be undone.`;
export const deleteSelectedOnServer = (count: number, results = false): string =>
  results
    ? `Delete ${count === 1 ? '1 analysis result' : `${count} analysis results`} from the server? This cannot be undone.`
    : `Delete ${alertsWord(count)} from the server? This cannot be undone.`;
export const deleteResultsKey = (count: number): string => (count === 1 ? 'Delete 1 result' : `Delete ${count} results`);
export const someRefused = (deleted: number, kept: number): string =>
  `Deleted ${alertsWord(deleted)}. ${kept} could not be deleted on this device. They stay ticked. Press ${deleteAlertsKey(kept)} to try again.`;
/** The device refused every ticked alert: they stay ticked, and the select state's key tries again. */
export const noneRefused = (kept: number): string =>
  kept === 1
    ? '1 alert could not be deleted on this device. It stays ticked. Press Delete 1 alert to try again.'
    : `${kept} alerts could not be deleted on this device. They stay ticked. Press ${deleteAlertsKey(kept)} to try again.`;
/** The server refused `kept` of the ticked rows: alerts, or with `results` analysis results, each named by its own key. */
export const someRefusedOnServer = (kept: number, results = false): string => {
  if (results) {
    return kept === 1
      ? '1 analysis result could not be deleted on the server. It stays ticked. Press Delete 1 result to try again.'
      : `${kept} analysis results could not be deleted on the server. They stay ticked. Press ${deleteResultsKey(kept)} to try again.`;
  }
  return kept === 1
    ? '1 alert could not be deleted on the server. It stays ticked. Press Delete 1 alert to try again.'
    : `${kept} alerts could not be deleted on the server. They stay ticked. Press ${deleteAlertsKey(kept)} to try again.`;
};
export const SERVER_OFFLINE = 'No connection to the server. Nothing was deleted.';

// Clear history
export const CLEAR_HISTORY = 'Clear history';
export const CLEAR_LEAD = 'Alerts go with their pictures. This cannot be undone.';
export const NONE = '(none)';
const counted = (count: number): string => (count === 0 ? NONE : `(${count})`);
export const listChoice = (count: number): string => (count === 1 ? 'The alert this list shows' : `The ${count} alerts this list shows`);
export const dayChoice = (count: number): string => `Older than a day ${counted(count)}`;
export const weekChoice = (count: number): string => `Older than a week ${counted(count)}`;
export const allChoice = (count: number): string => `Everything in History ${counted(count)}`;
export const CLEAR_STAYS = 'Settings, pets and sounds stay. To clear them too, open';
export const DATA_ON_THIS_DEVICE = 'Data on this device';
export const clearRefused = (deleted: number, kept: number): string =>
  `Deleted ${alertsWord(deleted)}. ${kept} could not be deleted on this device. Press Clear history to try again.`;
export const CLEAR_FAILED = 'The alerts could not be deleted on this device. Press Clear history to try again.';
/** A full read of the device's stores that the browser refused: nothing is counted, so nothing is offered. */
export const CLEAR_COUNT_FAILED = 'History could not be counted on this device.';
export const TRY_AGAIN = 'Try again';
