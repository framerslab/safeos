/**
 * Visits: one entry for each kind while the check keeps naming it within a
 * minute, and how long a visit lasted in words.
 */
import { VISIT_GAP_MS, sortIntoVisits, takeExpired, visitLength, type OpenVisits } from '@/lib/animal-visits';
import type { AnimalDetection, AnimalType } from '@/lib/animal-detection';

const at = (type: AnimalType, timestamp: number, id = `${type}-${timestamp}`): AnimalDetection => ({
  id, type, displayName: type, sizeCategory: 'small', dangerLevel: 'none', confidence: 0.8, bbox: [0, 0, 1, 1], timestamp,
});

describe('sortIntoVisits', () => {
  it('starts a visit on the first sighting of a kind, and continues it while the kind is named within the gap', () => {
    const open: OpenVisits = new Map();
    expect(sortIntoVisits(open, [at('cat', 0)])).toEqual({ started: [at('cat', 0)], continued: [], ended: [] });
    expect(sortIntoVisits(open, [at('cat', 30_000)])).toEqual({ started: [], continued: [{ id: 'cat-0', at: 30_000 }], ended: [] });
    // The gap runs from the last sighting, not from the start.
    expect(sortIntoVisits(open, [at('cat', 30_000 + VISIT_GAP_MS)])).toEqual({ started: [], continued: [{ id: 'cat-0', at: 90_000 }], ended: [] });
  });

  it('starts a new visit once the kind has gone unnamed for longer than the gap, and names the visit it ended with its last time', () => {
    const open: OpenVisits = new Map();
    sortIntoVisits(open, [at('dog', 0)]);
    sortIntoVisits(open, [at('dog', 15_000)]);
    const later = at('dog', 15_000 + VISIT_GAP_MS + 1);
    expect(sortIntoVisits(open, [later])).toEqual({ started: [later], continued: [], ended: [{ id: 'dog-0', at: 15_000 }] });
    expect(open.get('dog')).toEqual({ id: later.id, lastSeen: later.timestamp });
  });

  it('keeps one visit a kind in a check, and a visit of each kind in view', () => {
    const open: OpenVisits = new Map();
    const first = at('cat', 0, 'cat-a');
    const sorted = sortIntoVisits(open, [first, at('cat', 0, 'cat-b'), at('bird', 0)]);
    expect(sorted.started.map(({ id }) => id)).toEqual(['cat-a', 'bird-0']);
    expect(sorted.continued).toEqual([]);
    expect(sorted.ended).toEqual([]);
  });

  it('moves nothing on for a sighting no later than the visit\'s last one', () => {
    const open: OpenVisits = new Map();
    sortIntoVisits(open, [at('cat', 10_000)]);
    expect(sortIntoVisits(open, [at('cat', 10_000)])).toEqual({ started: [], continued: [], ended: [] });
    expect(sortIntoVisits(open, [at('cat', 5_000)])).toEqual({ started: [], continued: [], ended: [] });
    expect(open.get('cat')?.lastSeen).toBe(10_000);
  });
});

describe('takeExpired', () => {
  it('ends each visit whose kind has gone unnamed for longer than the gap, with its last time, and keeps the rest', () => {
    const open: OpenVisits = new Map();
    sortIntoVisits(open, [at('cat', 0), at('dog', 0)]);
    sortIntoVisits(open, [at('cat', 14_000)]);
    sortIntoVisits(open, [at('dog', 30_000)]);
    expect(takeExpired(open, 14_000 + VISIT_GAP_MS)).toEqual([]);
    expect(takeExpired(open, 14_000 + VISIT_GAP_MS + 1)).toEqual([{ id: 'cat-0', at: 14_000 }]);
    expect(Array.from(open.keys())).toEqual(['dog']);
    // The kind seen again after that starts a new visit, and names no ended one.
    expect(sortIntoVisits(open, [at('cat', 80_000)]).ended).toEqual([]);
  });
});

describe('visitLength', () => {
  it('says nothing under a minute, and the minutes rounded from a minute on', () => {
    expect(visitLength(0, undefined)).toBeNull();
    expect(visitLength(0, 59_999)).toBeNull();
    expect(visitLength(0, 60_000)).toBe('About 1 minute');
    expect(visitLength(0, 89_999)).toBe('About 1 minute');
    expect(visitLength(0, 90_000)).toBe('About 2 minutes');
    expect(visitLength(0, 4 * 60_000 + 10_000)).toBe('About 4 minutes');
    expect(visitLength(Number.NaN, 60_000)).toBeNull();
  });
});
