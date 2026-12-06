/**
 * Start watching
 *
 * The dashboard's key starts the way last watched, and Motion and sound
 * before any watch on this device. Once a start call opened the dashboard
 * with a way (/dashboard/?way=<way>, takeStartWay), or setup ended or sent a
 * set-up device on from a way's row (/setup/?next=<way>), it starts that
 * way. Once setup
 * ended with a lost pet and before any watch, it starts Lost and Found for
 * the first saved pet, and with none saved it opens the Lost and Found page,
 * where the photos are added. It opens the camera while the dashboard is
 * on screen, so the dashboard can say why the camera did not open, and holds
 * the open camera for the way's page, which takes it with no second request
 * (lib/camera-handoff). The tab holds the device's one watch from before the
 * camera is asked for (lib/tab-channel).
 *
 * @module lib/start-watch
 */

import { WAYS, wayFromParam, type WayId } from './app-routes';
import { cameraProblem, openCamera } from './camera-constraints';
import { closeCamera, dropStart, holdStart } from './camera-handoff';
import type { SubjectProfileDB } from './client-db';
import { modelOnDevice } from './model-on-device';
import { rememberStart } from './setup-answers';
import { SETUP_CHOICES, type SetupUse } from './setup-steps';
import { claimWatch } from './tab-channel';
import type { LastWay } from './watch-session';
import { useCameraStore } from '@/stores/camera-store';

/** What a start call named: its way and, from a use page, the use its Start watching records before setup. */
export interface StartCall {
  way: WayId;
  use: SetupUse | null;
}

/** Where the use a use page's call named waits for the press, for this tab. */
const START_USE_KEY = 'safeos-start-use';

function writeStartUse(use: SetupUse | null): void {
  try {
    if (use) window.sessionStorage.setItem(START_USE_KEY, use);
    else window.sessionStorage.removeItem(START_USE_KEY);
  } catch {
    // A refused write: the use lasts until the page is loaded again.
  }
}

/** The use a use page's call named in this tab and no press has recorded yet, or null. */
export function readStartUse(): SetupUse | null {
  let kept: string | null = null;
  try {
    kept = window.sessionStorage.getItem(START_USE_KEY);
  } catch {
    return null;
  }
  return SETUP_CHOICES.find((choice): choice is SetupUse => choice !== 'lost_found' && choice === kept) ?? null;
}

/** Setup is recorded: the named use has done its work. */
export function forgetStartUse(): void {
  writeStartUse(null);
}

/**
 * The way a start call named (/dashboard/?way=<way>, with `&use=<use>` from
 * a use page), taken once as the dashboard opens. The way is remembered as
 * the way Start watching uses, as setup remembers the way its address names
 * (rememberStart: Lost and Found keeps the pet it last watched); a refused
 * write throws nothing and is held for the visit. The use is kept for this
 * tab until a press records it (readStartUse), so a reload before the press
 * keeps it; a call that names no use clears it. The query leaves the
 * address in place, with no reload and no new history entry. A value that
 * names no way, or no use, is dropped and counts for nothing. Returns what
 * the call named, or null.
 */
export function takeStartWay(): StartCall | null {
  if (typeof window === 'undefined') return null;
  let url: URL;
  try {
    url = new URL(window.location.href);
  } catch {
    return null;
  }
  if (!url.searchParams.has('way') && !url.searchParams.has('use')) return null;
  const way = wayFromParam(url.searchParams.get('way'));
  const asked = url.searchParams.get('use');
  const use = SETUP_CHOICES.find((choice): choice is SetupUse => choice !== 'lost_found' && choice === asked) ?? null;
  url.searchParams.delete('way');
  url.searchParams.delete('use');
  try {
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // An address that cannot change keeps its query; the page stays as it is.
  }
  if (!way) return null;
  try {
    rememberStart(way.id === 'lost-found', way.id);
  } catch {
    // The page names the way for this visit all the same.
  }
  writeStartUse(use);
  return { way: way.id, use };
}

/** What Start watching uses. */
export interface StartChoice {
  way: WayId;
  /** Lost and Found: the pet the watch looks for. */
  pet?: SubjectProfileDB;
}

/**
 * The way last watched. Lost and Found only while its pet is saved and is a
 * subject of the kind pet or other; in every other case Motion and sound.
 * A Lost and Found way that names no pet is setup's answer before any watch
 * has run: it takes the first subject of the kind pet in the order the
 * subjects are given (the device's saved subjects, newest first), as the
 * watch's Watch for takes one (lib/next-way, petForWatch): a thing saved as
 * an object is the watch's only once chosen. With none saved it stays Lost
 * and Found with no pet, which the line and the key say.
 */
export function startChoice(last: LastWay | null, subjects: SubjectProfileDB[]): StartChoice {
  if (!last || last.way === 'monitor') return { way: 'monitor' };
  if (last.way === 'lost-found') {
    const pets = subjects.filter((subject) => subject.type === 'pet' || subject.type === 'other');
    if (last.pet === undefined) {
      const newest = pets.find((subject) => subject.type === 'pet');
      return newest ? { way: 'lost-found', pet: newest } : { way: 'lost-found' };
    }
    const pet = pets.find((subject) => subject.id === last.pet);
    return pet ? { way: 'lost-found', pet } : { way: 'monitor' };
  }
  return { way: last.way };
}

/** When a subject was saved; a date that does not parse counts as the earliest. */
const savedAt = (subject: SubjectProfileDB) => {
  const at = Date.parse(subject.createdAt);
  return Number.isFinite(at) ? at : -Infinity;
};

/**
 * The pet the Lost and Found row shows: the pet last watched while it is
 * saved, else the pet saved most recently, else none. A subject of the kind
 * person is never one.
 */
export function rowPet(last: LastWay | null, subjects: SubjectProfileDB[]): SubjectProfileDB | null {
  const pets = subjects.filter((subject) => subject.type !== 'person');
  const petId = last?.way === 'lost-found' ? last.pet : undefined;
  const watched = petId ? pets.find((pet) => pet.id === petId) : undefined;
  if (watched) return watched;
  let newest: SubjectProfileDB | null = null;
  for (const pet of pets) {
    if (!newest || savedAt(pet) > savedAt(newest)) newest = pet;
  }
  return newest;
}

const nameOf = (way: WayId) => WAYS.find((one) => one.id === way)?.name ?? 'Motion and sound';

/** "Start watching uses Lost and Found, for Mittens."; with no pet saved, "Start watching uses Lost and Found. Add your pet’s photos first." */
export function startLine(choice: StartChoice): string {
  if (choice.way === 'lost-found') {
    return choice.pet
      ? `Start watching uses ${nameOf('lost-found')}, for ${choice.pet.name}.`
      : `Start watching uses ${nameOf('lost-found')}. Add your pet’s photos first.`;
  }
  return `Start watching uses ${nameOf(choice.way)}.`;
}

/** The address the press opens: /monitor/ for Motion and sound and for Lost and Found with its pet, the Lost and Found page while no pet is saved, else the way's own page. */
export function startAddress(choice: StartChoice): string {
  if (choice.way === 'lost-found' && !choice.pet) return '/lost-found/';
  return choice.way === 'security' ? '/security/' : choice.way === 'wildlife' ? '/monitor/?way=animals' : '/monitor/';
}

export type StartOutcome = 'opened' | 'needs-model' | 'needs-pet' | 'blocked' | 'in-use' | 'failed' | 'stopped';

/**
 * Opens the camera while the dashboard is on screen and hands it to the way's
 * page. People and Wildlife with no detection model on this device open their
 * page at its own question and ask for no camera. The tab holds the device's
 * watch (`claimWatch`) from before the camera is asked for; another tab that
 * takes over meanwhile ends the start: 'stopped', its camera closed and
 * nothing opened.
 */
export async function startWatch(choice: StartChoice, go: (address: string) => void): Promise<StartOutcome> {
  // Lost and Found with no pet saved opens its page, where the photos are
  // added, and asks for no camera.
  if (choice.way === 'lost-found' && !choice.pet) {
    go(startAddress(choice));
    return 'needs-pet';
  }
  const needsModel = choice.way === 'security' || choice.way === 'wildlife';
  if (needsModel && !(await modelOnDevice())) {
    go(startAddress(choice));
    return 'needs-model';
  }
  // This tab holds the device's watch from here, before the camera is asked
  // for; another tab that takes over meanwhile ends this start.
  let stopped = false;
  const release = claimWatch(choice.way, () => {
    stopped = true;
    dropStart();
    release();
  });
  // Motion and sound listens, and Lost and Found's check runs beside it.
  const listens = !needsModel;
  let camera: MediaStream;
  try {
    camera = await openCamera({
      deviceId: listens ? useCameraStore.getState().deviceId : '',
      audio: listens,
      wanted: () => !stopped,
    });
  } catch (error) {
    release();
    return stopped ? 'stopped' : cameraProblem(error);
  }
  if (stopped) {
    closeCamera(camera);
    return 'stopped';
  }
  holdStart(choice.pet ? { way: choice.way, pet: choice.pet.id } : { way: choice.way }, camera, release);
  go(startAddress(choice));
  return 'opened';
}
