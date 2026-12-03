/**
 * Setup's answers
 *
 * The answers setup keeps on the page while it runs, and what a press
 * writes. A first setup writes each answer at its press, straight to this
 * device's stores. A refused write throws nothing: the answers stay on the
 * page for the visit. No press writes the way the dashboard's start reads;
 * only the last key does, and the last key marks setup complete last. A
 * device whose setup is done and that setup sends on to the dashboard writes
 * that way too, for the way the address named, as the dashboard does for a
 * start call's way (/dashboard/?way=<way>). The dashboard's Start watching
 * on a device whose setup is not done records setup with the answer that
 * fits its way (answerForWay).
 *
 * @module lib/setup-answers
 */

import type { Way, WayId } from './app-routes';
import { USE_SETTING, type SetupChoice, type SetupUse } from './setup-steps';
import { readLastWay, rememberWay } from './watch-session';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useCameraStore } from '@/stores/camera-store';
import { useSettingsStore } from '@/stores/settings-store';

export interface SetupAnswers {
  /** The statement stood on step 1 when a key there was pressed. */
  statement: boolean;
  use: SetupUse | null;
  camera: boolean | null;
  microphone: boolean | null;
  /** Use the default camera was pressed. */
  defaultCamera: boolean;
  /** A lost pet is the answer chosen; `use` is the use it stands on. */
  lostFound: boolean;
}

export const NO_ANSWERS: SetupAnswers = {
  statement: false,
  use: null,
  camera: null,
  microphone: null,
  defaultCamera: false,
  lostFound: false,
};

/** The answer shown chosen for these answers: A lost pet while `lostFound`, otherwise the use, or none. */
export function chosenOf(answers: Pick<SetupAnswers, 'use' | 'lostFound'>): SetupChoice | null {
  return answers.lostFound ? 'lost_found' : answers.use;
}

/** What a press on an answer gives: the use it saves, and whether Lost and Found is chosen. A lost pet saves the pet use. */
export function answerFor(choice: SetupChoice): Pick<SetupAnswers, 'use' | 'lostFound'> {
  return choice === 'lost_found' ? { use: 'pet', lostFound: true } : { use: choice, lostFound: false };
}

/**
 * The answer shown chosen when step 2 opens. A device whose saved choice is
 * Lost and Found shows A lost pet over the use it holds, which stays (the pet
 * use where it holds none). Otherwise the use this device holds, whatever the
 * address names. Otherwise A lost pet for Lost and Found's row and An empty
 * place for People's and Wildlife's. Otherwise none. Page state only: nothing is written
 * until a press or the last key.
 */
export function initialChoice(
  saved: SetupUse | null,
  lostFoundSaved: boolean,
  way: Way | null
): Pick<SetupAnswers, 'use' | 'lostFound'> {
  if (lostFoundSaved) return { use: saved ?? 'pet', lostFound: true };
  if (saved) return { use: saved, lostFound: false };
  if (way?.id === 'lost-found') return answerFor('lost_found');
  if (way?.id === 'security' || way?.id === 'wildlife') return answerFor('security');
  return { use: null, lostFound: false };
}

/**
 * The answer the dashboard's Start watching records on a device whose setup
 * is not done, for the way its line names: A lost pet for Lost and Found;
 * otherwise the use a start call named (a use page's call, /dashboard/?way=
 * monitor&use=baby), then the use this device holds, then An empty place
 * for People and Wildlife, as setup shows for their rows, and A pet for
 * Motion and sound, the first answer setup lists. Run setup again changes it.
 */
export function answerForWay(way: WayId, saved: SetupUse | null, named: SetupUse | null = null): Pick<SetupAnswers, 'use' | 'lostFound'> {
  if (way === 'lost-found') return answerFor('lost_found');
  const use = named ?? saved;
  if (use) return { use, lostFound: false };
  return way === 'monitor' ? answerFor('pet') : answerFor('security');
}

function tried(write: () => void): boolean {
  try {
    write();
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes the answers a press gives straight to this device's stores, as a
 * first setup does at each press: the use's setting when the use differs
 * from the one the device holds, then the use, then the saved choice of Lost
 * and Found where the patch gives one. A refused write throws nothing; the
 * answers stay on the page for the visit. True when every write took.
 */
export function writeNow(patch: Partial<SetupAnswers>): boolean {
  const store = useOnboardingStore.getState();
  let took = true;
  if (patch.statement) took = tried(() => store.recordStatement()) && took;
  const use = patch.use;
  if (use) {
    // The settings store holds a refused write for the visit and throws nothing.
    if (use !== useOnboardingStore.getState().selectedScenario) {
      tried(() => useSettingsStore.getState().setActivePreset(USE_SETTING[use]));
    }
    took = tried(() => useOnboardingStore.getState().setScenario(use)) && took;
  }
  if (typeof patch.lostFound === 'boolean') {
    const lostFound = patch.lostFound;
    took = tried(() => useOnboardingStore.getState().setLostFoundChosen(lostFound)) && took;
  }
  if (typeof patch.camera === 'boolean') {
    const camera = patch.camera;
    took = tried(() => store.setCameraPermission(camera)) && took;
  }
  if (typeof patch.microphone === 'boolean') {
    const microphone = patch.microphone;
    took = tried(() => store.setMicrophonePermission(microphone)) && took;
  }
  if (patch.defaultCamera) took = tried(() => useCameraStore.getState().setDeviceId('')) && took;
  return took;
}

export type SetupRun = 'first' | 'again';

/**
 * The way the dashboard's Start watching reads, once setup ends or sends a
 * device whose setup is done on to the dashboard: Lost and Found with no pet
 * when A lost pet is the answer (a way that is Lost and Found with its pet
 * already stays as it is); otherwise the way the address named
 * (/setup/?next=monitor, security or wildlife), so the dashboard starts the
 * way the person came for; otherwise Motion and sound when an earlier finish
 * left Lost and Found with no pet, and the way last watched in every other
 * case. A refused write throws nothing and is held for the visit
 * (lib/visit-store). For a device whose setup is done and that setup sends
 * on, `lostFound` is whether the address is Lost and Found's row, not the
 * saved answer: the person came for the way the row names this time, so
 * Start watching from the home page or People's or Wildlife's row starts that
 * way even when the saved answer is A lost pet, and Lost and Found's row
 * brings Lost and Found back.
 */
export function rememberStart(lostFound: boolean, named: WayId | null): void {
  const last = readLastWay();
  if (lostFound) {
    // A run again after a watch of Lost and Found keeps the pet it watched.
    if (!(last?.way === 'lost-found' && last.pet !== undefined)) rememberWay('lost-found');
  } else if (named !== null && named !== 'lost-found') {
    rememberWay(named);
  } else if (last?.way === 'lost-found' && last.pet === undefined) {
    rememberWay('monitor');
  }
}

/**
 * What the last key writes, each write through the store's own action and in
 * its own try, so a refused write throws nothing: the statement's two flags
 * with their time on a run again (a first setup wrote them at its step-1
 * press and keeps that time); the use, with its Motion and sound setting only
 * when the use differs from `usedBefore`; the camera and the microphone where
 * answered; the saved camera removed when Use the default camera was pressed;
 * the saved choice of Lost and Found on every run; the way the dashboard's
 * start reads (rememberStart, with `named`, the way the address named), so
 * the dashboard starts what setup was for until a watch has run; then
 * isComplete. True when every write of the setup record took and the browser
 * gives the site its storage at all.
 */
export function finishSetup(
  answers: SetupAnswers,
  run: SetupRun,
  usedBefore: SetupUse | null,
  named: WayId | null = null
): boolean {
  let took = true;
  const onboarding = () => useOnboardingStore.getState();
  if (run === 'again' && answers.statement) took = tried(() => onboarding().recordStatement()) && took;
  const use = answers.use;
  if (use) {
    // The settings store holds a refused write for the visit and throws nothing.
    if (use !== usedBefore) tried(() => useSettingsStore.getState().setActivePreset(USE_SETTING[use]));
    took = tried(() => onboarding().setScenario(use)) && took;
  }
  if (answers.camera !== null) {
    const camera = answers.camera;
    took = tried(() => onboarding().setCameraPermission(camera)) && took;
  }
  if (answers.microphone !== null) {
    const microphone = answers.microphone;
    took = tried(() => onboarding().setMicrophonePermission(microphone)) && took;
  }
  if (answers.defaultCamera) took = tried(() => useCameraStore.getState().setDeviceId('')) && took;
  took = tried(() => onboarding().setLostFoundChosen(answers.lostFound)) && took;
  // The way the dashboard's start reads; a refused write is held for the visit.
  tried(() => rememberStart(answers.lostFound, named));
  took = tried(() => onboarding().setComplete(true)) && took;
  return took && storageReached();
}

/**
 * False when the browser gives the site no storage at all. A browser set to
 * keep no data for the site throws on the first read of localStorage itself,
 * so every store keeps its writes for the visit and throws nothing, and no
 * write above can tell.
 */
function storageReached(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage !== null && window.localStorage !== undefined;
  } catch {
    return false;
  }
}
