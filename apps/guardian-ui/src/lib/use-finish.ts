/**
 * The last key of setup: a press with no use names what is missing; a press
 * with a use writes setup's record, with the way the address named for the
 * dashboard's Start watching, then ends the camera and opens the dashboard,
 * the app's hub, whatever row opened setup, in place of setup in the
 * browser's history: from step 2 the browser first returns to step 1's entry,
 * and the dashboard takes that entry's place (lib/setup-history, leaveSetup).
 * When the browser refuses to store the record, the first press says so and
 * the second opens the dashboard for this visit.
 *
 * @module lib/use-finish
 */

'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Way } from './app-routes';
import { finishSetup, type SetupAnswers, type SetupRun } from './setup-answers';
import { leaveSetup } from './setup-history';
import type { SetupUse } from './setup-steps';

export type LastKeyState = 'rest' | 'opening' | 'unsaved';

export interface FinishOptions {
  answers: SetupAnswers;
  run: SetupRun;
  /** The use this device held when setup opened, read once; null when none. */
  usedBefore: SetupUse | null;
  /** The way the address named (/setup/?next=<way>); null when none. The dashboard's start uses it. */
  way: Way | null;
  /** Ends every track of setup's camera; runs before the destination opens. */
  closeCamera: () => void;
  /** A press with no use chosen. */
  onMissingUse: () => void;
  /** A press with a use chosen, before anything is written, so setup sends nobody on by itself. */
  onFinished: () => void;
}

/** Where the last key goes, whatever row opened setup: the dashboard. */
export const FINISH_HREF = '/dashboard/';

/** The last key's press: one write and the dashboard opened once, however many presses. */
export function useFinish(options: FinishOptions): { state: LastKeyState; press: () => void } {
  const router = useRouter();
  const [state, setState] = useState<LastKeyState>('rest');
  const stage = useRef<LastKeyState>('rest');
  const latest = useRef(options);
  latest.current = options;

  const press = useCallback(() => {
    if (stage.current === 'opening') return;
    const { answers, run, usedBefore, way, closeCamera, onMissingUse, onFinished } = latest.current;
    if (answers.use === null) {
      onMissingUse();
      return;
    }
    onFinished();
    const took = finishSetup(answers, run, usedBefore, way?.id ?? null);
    if (stage.current === 'rest' && !took) {
      stage.current = 'unsaved';
      setState('unsaved');
      return;
    }
    stage.current = 'opening';
    setState('opening');
    closeCamera();
    leaveSetup(() => router.replace(FINISH_HREF));
  }, [router]);

  return { state, press };
}
