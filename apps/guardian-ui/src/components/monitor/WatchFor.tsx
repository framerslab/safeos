'use client';

/**
 * Watch for: Motion and sound, or Lost and Found
 *
 * The watch's first choice, above its camera and its settings. Motion and
 * sound sounds an alert when something moves or makes a sound. Lost and Found
 * also compares what the camera sees with a saved pet's photos, by colour and
 * shape, while the watch runs. The choice is setup's own Lost & Found choice
 * (lostFoundChosen in the onboarding store), so setup and the watch show the
 * same one; the pet is kept as chosenPetId in the Lost & Found store. Both are
 * this device's.
 *
 * useWatchFor reads the saved pets from this device's database and keeps the
 * Lost & Found store's comparison in step with the watch: it compares while
 * the watch runs with Lost and Found chosen and a pet saved, and stops when
 * Motion and sound is chosen, with no restart of the camera. When another tab
 * clears all local data (Clear All Local Data, or a sign-out), the pets read
 * here are that cleared device's: they are dropped, the comparison ends, and
 * the pets are read again.
 *
 * @module components/monitor/WatchFor
 */

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { LostFoundComparison, type ComparisonStatus } from './LostFoundComparison';
import { KeyRow } from '../KeyRow';
import { useOnboardingStore } from '../../stores/onboarding-store';
import { DEFAULT_SETTINGS, useLostFoundStore, type SubjectProfile } from '../../stores/lost-found-store';
import { readSavedPets, type SubjectProfileDB } from '../../lib/client-db';
import { ACCOUNT_CLEAR_MARKER_KEY, readAccountClearMarker } from '../../lib/local-data-generation';
import type { VisualFingerprint } from '../../lib/visual-fingerprint';
import { boxedKind } from '../../lib/lost-found-frame-guide';
import { possessive } from '../../lib/alert-pictures/words';

// =============================================================================
// Words
// =============================================================================

export type WatchWay = 'motion_sound' | 'lost_found';

const TITLES: Record<WatchWay, string> = {
  motion_sound: 'Motion and sound | SafeOS',
  lost_found: 'Lost and Found | SafeOS',
};

const ANIMALS_LINE = 'Names 10 kinds of animal and keeps one entry a visit.';
const MOTION_OFF_LINE = 'Turned off with Animals. Turn it on to keep movement and sound alerts too.';
const MOTION_LINE = 'Sounds an alert on this device when something moves or makes a sound.';
const LIMITS_LINE = 'It can alert on an animal that looks alike. It works best in daylight, with a pet whose colours stand out.';
const NO_PET_LINE = 'Save a few photos of your pet to compare with what the camera sees.';
const READ_FAILED = 'Saved pets could not be read on this device. Reload the page to try again.';
/** The frame's line while Lost and Found is chosen with no pet saved. */
export const NO_PET_FRAME_LINE = 'Without a saved pet, it watches for motion and sound.';

export { possessive };
const comparesLine = (name: string) =>
  `Compares what the camera sees with ${possessive(name)} photos, by colour and shape.`;
const photoCount = (count: number) => (count === 1 ? '1 photo' : `${count} photos`);
const savedPhoto = (name: string, index: number, count: number) => `${name}, saved photo ${index} of ${count}`;
const clock = () => new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date());

// =============================================================================
// State
// =============================================================================

type PetsRead = 'loading' | 'ready' | 'failed';

export interface WatchFor {
  /** What the watch runs as: Motion and sound until the stored choice is read, and while the saved pets cannot be read. */
  way: WatchWay;
  /** The stored choice, which the error row answers to. */
  lostFoundChosen: boolean;
  chooseWay: (way: WatchWay) => void;
  motion: boolean;
  animals: boolean;
  growLouder: boolean;
  motionTurnedOff: boolean;
  toggleMotion: () => void;
  toggleAnimals: () => void;
  declineAnimals: () => void;
  toggleLostFound: () => void;
  toggleGrowLouder: () => void;
  pets: SubjectProfileDB[];
  petsRead: PetsRead;
  /** The pet the watch compares with: the one chosen, or the newest saved. */
  pet: SubjectProfileDB | null;
  choosePet: (id: string) => void;
  /** The pet's photos are being compared with the camera's picture. */
  comparing: boolean;
  /** The sentence read once from the polite status. */
  status: string;
  /**
   * Photos added to a pet were saved (Add Photos). The pets read here take the
   * saved pet by its id, whichever pet is the watch's by then.
   */
  photosSaved: (saved: SubjectProfileDB) => void;
  /**
   * The account marker the pets were read under. A photo or a match of one of
   * them is saved only while local storage holds this same marker: a clear of
   * all local data in another tab writes a new one, before this watch hears of it.
   */
  petsMarker: () => string;
}

const toSubject = (pet: SubjectProfileDB): SubjectProfile => ({
  id: pet.id,
  name: pet.name,
  type: pet.type,
  ...(pet.petKind ? { petKind: pet.petKind } : {}),
  description: pet.description,
  fingerprint: pet.fingerprint as VisualFingerprint,
  referenceImages: pet.referenceImages,
  createdAt: pet.createdAt,
  lastActiveAt: pet.lastActiveAt,
  matchCount: pet.matchCount,
});

/**
 * The watch's Watch for. `watching` is true from Start Monitoring until the
 * watch stops.
 */
export function useWatchFor(watching: boolean): WatchFor {
  // The stored choice is this browser's; the page's first render, before it
  // is read, matches the built page, with Motion and sound.
  const [mounted, setMounted] = useState(false);
  const [animals, setAnimals] = useState(false);
  const [motionChosen, setMotion] = useState(true);
  const [growLouder, setGrowLouder] = useState(true);
  const [motionTurnedOff, setMotionTurnedOff] = useState(false);
  // Set while Motion and sound is off because Animals turned it off; Not now
  // gives it back. Starting the watch clears only the line, not this.
  const restoreMotionRef = useRef(false);
  const [suppressStoredPet, setSuppressStoredPet] = useState(false);
  const [checkChanges, setCheckChanges] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const animalsEntry = params.get('way') === 'animals';
    setAnimals(animalsEntry || params.get('animals') === '1');
    setMotion(params.has('motion') ? params.get('motion') === '1' : !animalsEntry);
    setGrowLouder(params.has('grow') ? params.get('grow') === '1' : !animalsEntry);
    setSuppressStoredPet(animalsEntry);
    setMounted(true);
  }, []);
  useEffect(() => {
    if (watching) setMotionTurnedOff(false);
  }, [watching]);

  const lostFoundStored = useOnboardingStore((state) => state.lostFoundChosen);
  const setLostFoundChosen = useOnboardingStore((state) => state.setLostFoundChosen);
  const chosenPetId = useLostFoundStore((state) => state.chosenPetId);
  const activeSubject = useLostFoundStore((state) => state.activeSubject);
  const activeSubjectId = activeSubject?.id ?? null;
  const setActiveSubject = useLostFoundStore((state) => state.setActiveSubject);

  const [pets, setPets] = useState<SubjectProfileDB[]>([]);
  const [petsRead, setPetsRead] = useState<PetsRead>('loading');
  // Counts the clears of all local data this watch has heard of; each one reads the pets again.
  const [clears, setClears] = useState(0);
  const readUnderRef = useRef(readAccountClearMarker());
  useEffect(() => {
    let current = true;
    const readUnder = readAccountClearMarker();
    readSavedPets()
      .then((saved) => {
        if (!current) return;
        // Pets read before a clear of all local data that has landed since are
        // the cleared device's: they are not shown, and the pets are read again.
        if (readAccountClearMarker() !== readUnder) {
          setClears((count) => count + 1);
          return;
        }
        readUnderRef.current = readUnder;
        setPets(saved);
        setPetsRead('ready');
      })
      .catch(() => {
        if (current) setPetsRead('failed');
      });
    return () => {
      current = false;
    };
  }, [clears]);

  // Another tab cleared all local data (Clear All Local Data, or a sign-out):
  // the account marker's storage event tells this one. The pets held here and
  // the Lost & Found store's pet, its matches and its saved subjects are the
  // cleared device's, so they go in one step and the comparison ends with
  // them; a read of the pets on its way is void, and they are read again.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== ACCOUNT_CLEAR_MARKER_KEY) return;
      setPets([]);
      setPetsRead('loading');
      setClears((count) => count + 1);
      useLostFoundStore.getState().reset();
      useLostFoundStore.setState({ subjects: [], settings: DEFAULT_SETTINGS });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Photos added to the pet on the watch (Add Photos while it compares) go to
  // the Lost & Found store's pet and to its saved record. The pets read here
  // take them as well, so the pet's count, Choose a pet and a later choice of
  // the pet keep them. Photos saved to a pet that is not the watch's by then
  // (another pet chosen while they were added) come through photosSaved.
  useEffect(() => {
    if (!activeSubject) return;
    setPets((saved) => {
      const index = saved.findIndex((record) => record.id === activeSubject.id);
      if (index === -1) return saved;
      const record = saved[index];
      if (record.referenceImages === activeSubject.referenceImages && record.fingerprint === activeSubject.fingerprint) {
        return saved;
      }
      const next = [...saved];
      next[index] = {
        ...record,
        referenceImages: activeSubject.referenceImages,
        fingerprint: activeSubject.fingerprint,
        lastActiveAt: activeSubject.lastActiveAt,
      };
      return next;
    });
  }, [activeSubject]);

  const lostFoundChosen = mounted && !suppressStoredPet && lostFoundStored;
  const way: WatchWay = lostFoundChosen && petsRead !== 'failed' ? 'lost_found' : 'motion_sound';
  const lostFound = way === 'lost_found';
  const motion = motionChosen || (!animals && !lostFound);
  // The pet chosen here or on the Lost & Found page; until one is, the newest
  // saved pet. A thing saved there is the watch's only once it is chosen.
  const pet = pets.find((saved) => saved.id === chosenPetId) ?? pets.find((saved) => saved.type === 'pet') ?? null;

  // The comparison reads the pet from the Lost & Found store.
  useEffect(() => {
    if (way !== 'lost_found' || !pet || activeSubjectId === pet.id) return;
    setActiveSubject(toSubject(pet));
  }, [way, pet, activeSubjectId, setActiveSubject]);

  // It compares while the watch runs with Lost and Found and a pet.
  const comparing = watching && way === 'lost_found' && pet !== null;
  useEffect(() => {
    const store = useLostFoundStore.getState();
    if (comparing && store.activeSubject) {
      if (!store.isWatching) store.startWatching();
    } else if (!comparing && store.isWatching) {
      store.stopWatching();
    }
  }, [comparing, activeSubjectId]);
  // Leaving the watch ends its comparison with it.
  useEffect(
    () => () => {
      const store = useLostFoundStore.getState();
      if (store.isWatching) store.stopWatching();
    },
    []
  );

  // Said once when the comparison starts, changes pet or stops during a watch.
  const [status, setStatus] = useState('');
  const comparedRef = useRef<string | null>(null);
  const comparedName = comparing && pet ? pet.name : null;
  useEffect(() => {
    if (comparedName === comparedRef.current) return;
    if (comparedName) setStatus(`Comparing with ${possessive(comparedName)} photos from ${clock()}.`);
    else setStatus(watching ? `Stopped comparing at ${clock()}.` : '');
    comparedRef.current = comparedName;
  }, [comparedName, watching]);

  // The page's title names the way.
  useEffect(() => {
    const before = document.title;
    document.title = animals && !motion && !lostFound ? 'Animals | SafeOS' : TITLES[way];
    return () => {
      document.title = before;
    };
  }, [way, animals, motion, lostFound]);

  // Set by a choice the person makes on Watch for; one made before the
  // address is read stands over what the address names.
  const choseRef = useRef(false);
  // Counts the choices made on Watch for, so a choice that leaves the way and
  // the pet as they stand is still written where the address names otherwise.
  const [choices, setChoices] = useState(0);
  const chooseWay = useCallback(
    (next: WatchWay) => {
      choseRef.current = true;
      setChoices((count) => count + 1);
      setSuppressStoredPet(false);
      setLostFoundChosen(next === 'lost_found');
    },
    [setLostFoundChosen]
  );
  const toggleMotion = () => {
    if (motion && !animals && !lostFound) return;
    setMotion(!motion);
    setMotionTurnedOff(false);
    restoreMotionRef.current = false;
    setCheckChanges((count) => count + 1);
  };
  const toggleAnimals = () => {
    if (animals && !motion && !lostFound) return;
    if (!animals && motion) {
      setMotion(false);
      setMotionTurnedOff(true);
      restoreMotionRef.current = true;
    }
    setAnimals(!animals);
    setCheckChanges((count) => count + 1);
  };
  const declineAnimals = () => {
    // Not now gives back the Motion and sound check that turning Animals on took away.
    if (restoreMotionRef.current || (!lostFound && !motion)) setMotion(true);
    setAnimals(false);
    setMotionTurnedOff(false);
    restoreMotionRef.current = false;
    setCheckChanges((count) => count + 1);
  };
  const toggleLostFound = () => {
    if (lostFound && !motion && !animals) return;
    chooseWay(lostFound ? 'motion_sound' : 'lost_found');
    setCheckChanges((count) => count + 1);
  };
  const toggleGrowLouder = () => {
    setGrowLouder(!growLouder);
    setCheckChanges((count) => count + 1);
  };
  const choosePet = useCallback(
    (id: string) => {
      const chosen = pets.find((saved) => saved.id === id);
      if (!chosen) return;
      choseRef.current = true;
      setChoices((count) => count + 1);
      setActiveSubject(toSubject(chosen));
    },
    [pets, setActiveSubject]
  );

  // The address names the way and the pet (`?way=lost-found&pet=<id>` or
  // `?way=monitor`), so a bookmark or a reload opens the same watch. It is
  // read once, after the saved pets are read: a pet it names is chosen when
  // it is a saved pet, and no way named keeps the stored choice. A choice
  // made on Watch for while the pets were read stands, and is written to the
  // address in place of what it named.
  const [addressRead, setAddressRead] = useState(false);
  const writtenRef = useRef<string | null>(null);
  useEffect(() => {
    if (addressRead || petsRead === 'loading') return;
    const params = new URLSearchParams(window.location.search);
    const named = params.get('way');
    if (choseRef.current) {
      // What the address names, or nothing a choice can equal, so the choice
      // is written either way.
      if (named === 'lost-found') writtenRef.current = `lost-found:${params.get('pet') ?? ''}`;
      else if (named === 'monitor') writtenRef.current = 'monitor';
      else writtenRef.current = '';
    } else if (named === 'lost-found') {
      setLostFoundChosen(true);
      const petId = params.get('pet');
      const saved = petId ? pets.find((held) => held.id === petId) : undefined;
      if (saved) setActiveSubject(toSubject(saved));
    } else if (named === 'monitor') {
      setLostFoundChosen(false);
    }
    setAddressRead(true);
  }, [addressRead, petsRead, pets, setLostFoundChosen, setActiveSubject]);

  // Each change of way or pet afterwards writes the address in place, other
  // parameters kept, and so does a choice on Watch for that differs from
  // what the address names (Motion and sound chosen while Lost and Found,
  // named there, cannot run because the pets could not be read).
  const petId = pet?.id ?? null;
  const choicesSeenRef = useRef(0);
  useEffect(() => {
    if (!addressRead) return;
    const named = lostFound ? `lost-found:${petId ?? ''}` : animals ? 'animals' : 'monitor';
    const chose = choices !== choicesSeenRef.current;
    choicesSeenRef.current = choices;
    const params = new URLSearchParams(window.location.search);
    const inAddress = params.get('way') === 'lost-found'
      ? `lost-found:${params.get('pet') ?? ''}`
      : params.get('way') === 'monitor' || params.get('way') === 'animals' ? params.get('way') : null;
    const unchanged = writtenRef.current === null || writtenRef.current === named;
    if (!checkChanges && unchanged && !(chose && inAddress !== null && inAddress !== named)) {
      writtenRef.current = named;
      return;
    }
    writtenRef.current = named;
    params.delete('way');
    params.delete('pet');
    const addressWay = lostFound ? 'lost-found' : animals ? 'animals' : 'monitor';
    params.set('way', addressWay);
    if (lostFound && petId) params.set('pet', petId);
    if (animals && lostFound) params.set('animals', '1');
    else params.delete('animals');
    if (motion !== (addressWay !== 'animals')) params.set('motion', motion ? '1' : '0');
    else params.delete('motion');
    if (growLouder !== (addressWay !== 'animals')) params.set('grow', growLouder ? '1' : '0');
    else params.delete('grow');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`);
  }, [addressRead, lostFound, petId, choices, animals, motion, growLouder, checkChanges]);

  const photosSaved = useCallback((saved: SubjectProfileDB) => {
    setPets((held) => held.map((record) => (record.id === saved.id ? saved : record)));
  }, []);

  const petsMarker = useCallback(() => readUnderRef.current, []);

  return {
    way, lostFoundChosen, chooseWay, pets, petsRead, pet, choosePet, comparing, status, photosSaved, petsMarker,
    motion, animals, growLouder, motionTurnedOff, toggleMotion, toggleAnimals, declineAnimals, toggleLostFound, toggleGrowLouder,
  };
}

const WIDE = '(min-width: 1024px)';
const PHONE = '(max-width: 47.99em)';

function useWatchWidth(media: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(media).matches
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(media);
    const update = () => setMatches(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [media]);
  return matches;
}

/**
 * True from 1024 px, where the pet card heads the right column. Read at once
 * in the browser: the pet shows only after the page has read the stored
 * choice, so the first render matches the built page either way.
 */
export function useWideWatch(): boolean {
  return useWatchWidth(WIDE);
}

/**
 * True under 48em, the phone's one column, where the camera menu steps under
 * the alert list while the watch runs. No watch runs on the first render, so
 * it matches the built page either way.
 */
export function usePhoneWatch(): boolean {
  return useWatchWidth(PHONE);
}

// =============================================================================
// Glyphs
// =============================================================================

function CheckGlyph() {
  return (
    <svg className="watch-for__check" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProblemGlyph() {
  return (
    <svg className="watch-pet__problem" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M6 1l5.5 10h-11z" fill="currentColor" />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** The pet's empty photo square: the track colour with a paw outline. */
function EmptyPhoto() {
  return (
    <span className="watch-pet__photo watch-pet__photo--empty" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <ellipse cx="12" cy="16" rx="4.5" ry="3.5" />
        <ellipse cx="6" cy="10.5" rx="1.8" ry="2.3" />
        <ellipse cx="18" cy="10.5" rx="1.8" ry="2.3" />
        <ellipse cx="9.3" cy="6" rx="1.8" ry="2.3" />
        <ellipse cx="14.7" cy="6" rx="1.8" ry="2.3" />
      </svg>
    </span>
  );
}

// =============================================================================
// The chooser
// =============================================================================

interface ChooserProps {
  watchFor: WatchFor;
  end?: ReactNode;
  afterBar?: ReactNode;
  animalOptions?: ReactNode;
  comparisonStatus?: ComparisonStatus;
}

export function WatchSwitch({ name, line, on, only, toggle }: {
  name: string;
  line?: string;
  on: boolean;
  only?: boolean;
  toggle: () => void;
}) {
  const nameId = useId();
  const lineId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-disabled={only || undefined}
      aria-labelledby={nameId}
      aria-describedby={line || only ? lineId : undefined}
      className="watch-switch"
      onClick={only ? undefined : toggle}
    >
      <span>
        <span id={nameId} className="watch-switch__name">{name}</span>
        {(line || only) && <span id={lineId} className="watch-switch__line">
          {line && <span>{line}</span>}
          {only && <span className="watch-switch__only">One check stays on.</span>}
        </span>}
      </span>
      <span className="watch-switch__track" aria-hidden="true" />
    </button>
  );
}

export function WatchForChooser({ watchFor, end, afterBar, animalOptions, comparisonStatus }: ChooserProps) {
  const { way, pet, petsRead, lostFoundChosen, status, motion, animals, growLouder, motionTurnedOff } = watchFor;
  const lost = way === 'lost_found';
  const only = Number(motion) + Number(animals) + Number(lost) === 1;
  return (
    <section aria-labelledby="watch-for-heading" className="watch-for">
      <div className="watch-for__top">
        <KeyRow className="watch-bar">
          <h2 id="watch-for-heading" className="watch-for__heading">Watch for</h2>
          {end && <span className="watch-bar__end">{end}</span>}
        </KeyRow>
        {afterBar}
      </div>
      <div className="watch-for__configuration">
        <div role="group" aria-labelledby="watch-for-heading" className="watch-for__options watch-for__checks">
          <div className="watch-for__check-row">
            <WatchSwitch name="Motion and sound" line={motionTurnedOff ? MOTION_OFF_LINE : MOTION_LINE}
              on={motion} only={only && motion} toggle={watchFor.toggleMotion} />
            {motion && animals && (
              <div className="watch-for__nested">
                <WatchSwitch name="Grow louder until seen" on={growLouder} toggle={watchFor.toggleGrowLouder}
                  line={growLouder
                    ? 'A movement or sound left unseen grows louder, and at Emergency it sounds even while alerts are muted.'
                    : 'Each movement or sound is kept with its picture and sounds once.'} />
              </div>
            )}
          </div>
          <div className="watch-for__check-row">
            <WatchSwitch name="Animals" line={ANIMALS_LINE} on={animals} only={only && animals} toggle={watchFor.toggleAnimals} />
            {animals && animalOptions}
          </div>
          <div className="watch-for__check-row">
            <WatchSwitch name="Lost and Found" line={pet ? comparesLine(pet.name) : 'Compares what the camera sees with your pet’s photos, by colour and shape.'}
              on={lost} only={only && lost} toggle={watchFor.toggleLostFound} />
            {lost && <WatchForPet watchFor={watchFor} layout="row" comparisonStatus={comparisonStatus} />}
            {petsRead === 'failed' && lostFoundChosen && <p className="watch-pet__failed">{READ_FAILED}</p>}
          </div>
        </div>
        <div className="watch-for__limits">
          <p>It sees only where there is light enough for the camera, and the alert sounds on this device.</p>
          {animals && <p>Animals names 10 kinds and never which animal of a kind.</p>}
          {lost && <p>{LIMITS_LINE}</p>}
          <Link href="/faq/" className="link-row">What it cannot do</Link>
        </div>
        <div role="status" aria-live="polite" className="sr-only">{motionTurnedOff ? 'Motion and sound turned off' : status}</div>
      </div>
    </section>
  );
}

// =============================================================================
// The pet
// =============================================================================

interface PetProps {
  watchFor: WatchFor;
  /** The row under the chooser below 1024 px, the card heading the right column from 1024 px. */
  layout: 'row' | 'card';
  comparisonStatus?: ComparisonStatus;
}

/**
 * The pet the watch compares with: its first saved photo, its name, its count
 * of photos and Change pet, with the limits line; or "No pet saved" and Add a
 * pet; or "Loading saved pets…" while they are read.
 */
export function WatchForPet({ watchFor, layout, comparisonStatus = 'loading' }: PetProps) {
  const { pet, pets, petsRead, choosePet } = watchFor;
  const [choosing, setChoosing] = useState(false);
  const changeRef = useRef<HTMLButtonElement | null>(null);
  const className = `watch-pet watch-pet--${layout}`;

  const close = useCallback(() => {
    setChoosing(false);
    // Focus returns to Change pet once the dialog has gone.
    window.requestAnimationFrame(() => changeRef.current?.focus());
  }, []);

  if (petsRead === 'failed') return null;

  if (petsRead === 'loading') {
    return (
      <div className={className}>
        <div className="watch-pet__main">
          <EmptyPhoto />
          <p className="watch-pet__line">Loading saved pets{'…'}</p>
        </div>
      </div>
    );
  }

  if (!pet) {
    return (
      <div className={className}>
        <div className="watch-pet__main">
          <EmptyPhoto />
          <div className="watch-pet__words">
            <p className="watch-pet__name">No pet saved</p>
            <p className="watch-pet__line">{NO_PET_LINE}</p>
          </div>
        </div>
        <Link href="/lost-found/" className="watch-key watch-pet__key">Add a pet</Link>
      </div>
    );
  }

  const photos = pet.referenceImages;
  const kind = pet.compareByKind ? boxedKind(pet.petKind) : null;
  return (
    <div className={className}>
      <div className="watch-pet__main">
        {photos[0] ? (
          <img className="watch-pet__photo" src={photos[0]} alt={`${possessive(pet.name)} first saved photo`} />
        ) : (
          <EmptyPhoto />
        )}
        <div className="watch-pet__words">
          <p className="watch-pet__name" translate="no">{pet.name}</p>
          <p className="watch-pet__count">{photoCount(photos.length)}</p>
          {layout === 'card' && (
            <button ref={changeRef} type="button" className="watch-key watch-pet__key" onClick={() => setChoosing(true)}>
              Change pet
            </button>
          )}
        </div>
        {layout === 'row' && (
          <button ref={changeRef} type="button" className="watch-key watch-pet__key" onClick={() => setChoosing(true)}>
            Change pet
          </button>
        )}
      </div>
      {layout === 'card' && photos.length > 1 && (
        <div className="watch-pet__more">
          {photos.slice(1).map((photo, i) => (
            <img key={i} src={photo} alt={savedPhoto(pet.name, i + 2, photos.length)} />
          ))}
        </div>
      )}
      {pet.type === 'pet' && (
        <LostFoundComparison
          key={pet.id}
          pet={pet}
          petsMarker={watchFor.petsMarker}
          onSaved={watchFor.photosSaved}
          status={comparisonStatus}
        />
      )}
      <p className="watch-pet__limits">
        {kind && `A ${kind} the model does not name, as in low light, brings no possible sighting.`}
      </p>
      {choosing && (
        <ChoosePet pets={pets} chosenId={pet.id} onChoose={choosePet} onClose={close} />
      )}
    </div>
  );
}

// =============================================================================
// Choose a pet
// =============================================================================

interface ChoosePetProps {
  pets: SubjectProfileDB[];
  chosenId: string;
  onChoose: (id: string) => void;
  onClose: () => void;
}

/**
 * The dialog "Choose a pet": each saved pet with its photo, its name and its
 * count, the chosen one checked. A press chooses and closes; the arrow keys
 * move the choice; Escape and Close close it with no change. Focus is held
 * inside it, from the chosen pet, until it closes.
 */
function ChoosePet({ pets, chosenId, onChoose, onClose }: ChoosePetProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  // The arrow keys move the checked pet here; a press chooses it for the
  // watch and closes, and Escape or Close leave the watch's pet as it was.
  const [picked, setPicked] = useState(chosenId);
  const byArrow = useRef(false);

  useEffect(() => {
    const chosen = dialogRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')
      ?? dialogRef.current?.querySelector<HTMLInputElement>('input[type="radio"]');
    chosen?.focus();
  }, []);

  const holdFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const stops = [...dialogRef.current.querySelectorAll<HTMLElement>('button, a[href], input[type="radio"]:checked')];
    if (stops.length === 0) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="watch-dialog__scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="choose-pet-heading"
        className="watch-dialog"
        onKeyDown={holdFocus}
      >
        <div className="watch-dialog__head">
          <h2 id="choose-pet-heading" className="watch-dialog__heading">Choose a pet</h2>
          <button type="button" className="watch-key watch-key--square" aria-label="Close" onClick={onClose}>
            <CloseGlyph />
          </button>
        </div>
        <div role="radiogroup" aria-labelledby="choose-pet-heading" className="watch-dialog__list">
          {pets.map((saved) => {
            const chosen = saved.id === picked;
            const count = saved.referenceImages.length;
            return (
              <label key={saved.id} className="watch-dialog__pet" data-chosen={chosen ? 'true' : undefined}>
                <input
                  type="radio"
                  name="choose-pet"
                  aria-label={saved.name}
                  checked={chosen}
                  onChange={() => setPicked(saved.id)}
                  onKeyDown={(event) => {
                    byArrow.current = event.key.startsWith('Arrow');
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      onChoose(saved.id);
                      onClose();
                    }
                  }}
                  onKeyUp={() => {
                    byArrow.current = false;
                  }}
                  onClick={() => {
                    if (byArrow.current) return;
                    onChoose(saved.id);
                    onClose();
                  }}
                />
                {saved.referenceImages[0] ? (
                  <img className="watch-dialog__photo" src={saved.referenceImages[0]} alt={savedPhoto(saved.name, 1, count)} />
                ) : (
                  <EmptyPhoto />
                )}
                <span className="watch-dialog__words">
                  <span className="watch-dialog__name" translate="no">{saved.name}</span>
                  <span className="watch-dialog__count">{photoCount(count)}</span>
                </span>
                {chosen && <CheckGlyph />}
              </label>
            );
          })}
        </div>
        <div className="watch-dialog__foot">
          <Link href="/lost-found/" className="watch-key">Add a pet</Link>
        </div>
      </div>
    </div>
  );
}
