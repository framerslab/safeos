/**
 * Visits
 *
 * The Animals page keeps one entry a visit, never one each second an animal
 * stays in view: a visit of a kind starts when the check names that kind and
 * goes on while the check names it again within a minute. The entry is saved,
 * with its first picture, and the alert sounds once, at the visit's start; a
 * sighting that continues a visit only moves the visit's last time on. Two
 * animals of one kind in view at once are one visit of that kind: the check
 * says cat, never which cat.
 *
 * @module lib/animal-visits
 */

import type { AnimalDetection, AnimalType } from './animal-detection';

/** A visit ends this long after the check last named its kind, in ms. */
export const VISIT_GAP_MS = 60_000;

/**
 * A visit that goes on writes its last time to the stored list once the saved
 * time is this far behind, in ms, never at each check: the list holds every
 * visit's picture, and an old phone checks once a second.
 */
export const VISIT_SAVE_STEP_MS = 10_000;

/** The visit of each kind still going on in this watch: its entry's id and when its kind was last named. */
export type OpenVisits = Map<AnimalType, { id: string; lastSeen: number }>;

export interface SortedSightings {
  /** One sighting a kind whose visit starts now: each is saved and alerts. */
  started: AnimalDetection[];
  /** The visits that go on, with the time of this check's sighting. */
  continued: { id: string; at: number }[];
  /** The visits a new visit of their kind replaced, each with its last time, which may not be written yet. */
  ended: { id: string; at: number }[];
}

/**
 * Sorts one check's sightings into visits that start and visits that go on,
 * and notes the new and moved visits in `open`. The watch keeps `open` for its
 * run and empties it when it stops, so a new watch starts new visits.
 */
export function sortIntoVisits(open: OpenVisits, sightings: readonly AnimalDetection[], gapMs = VISIT_GAP_MS): SortedSightings {
  const started: AnimalDetection[] = [];
  const continued: { id: string; at: number }[] = [];
  const ended: { id: string; at: number }[] = [];
  const seenThisCheck = new Set<AnimalType>();
  for (const sighting of sightings) {
    if (seenThisCheck.has(sighting.type)) continue;
    seenThisCheck.add(sighting.type);
    const visit = open.get(sighting.type);
    if (visit && sighting.timestamp - visit.lastSeen <= gapMs) {
      if (sighting.timestamp > visit.lastSeen) {
        visit.lastSeen = sighting.timestamp;
        continued.push({ id: visit.id, at: sighting.timestamp });
      }
      continue;
    }
    if (visit) ended.push({ id: visit.id, at: visit.lastSeen });
    open.set(sighting.type, { id: sighting.id, lastSeen: sighting.timestamp });
    started.push(sighting);
  }
  return { started, continued, ended };
}

/**
 * Ends the visits whose kind the check has not named for longer than the gap
 * by `now`, found or not: takes them out of `open` and answers each with its
 * last time, so the page writes it even while the watch goes on.
 */
export function takeExpired(open: OpenVisits, now: number, gapMs = VISIT_GAP_MS): { id: string; at: number }[] {
  const ended: { id: string; at: number }[] = [];
  open.forEach((visit, type) => {
    if (now - visit.lastSeen <= gapMs) return;
    ended.push({ id: visit.id, at: visit.lastSeen });
    open.delete(type);
  });
  return ended;
}

/**
 * How long a visit lasted, in words: null under a minute, else "About 1
 * minute", "About 4 minutes", rounded to the nearest minute.
 */
export function visitLength(start: number, lastSeen: number | undefined): string | null {
  if (lastSeen === undefined || !Number.isFinite(lastSeen) || !Number.isFinite(start)) return null;
  const minutes = Math.round((lastSeen - start) / 60_000);
  if (lastSeen - start < 60_000 || minutes < 1) return null;
  return minutes === 1 ? 'About 1 minute' : `About ${minutes} minutes`;
}
