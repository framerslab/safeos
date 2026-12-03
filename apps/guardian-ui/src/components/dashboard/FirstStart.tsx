/**
 * A new device's Start watching
 *
 * On a device whose setup is not done the dashboard's key reads Start
 * watching and does setup's camera step in place. A press records the
 * statement that stands under the key, as setup's Turn on the camera does,
 * and asks for the camera and the microphone with setup's own request
 * (lib/use-camera-request). Once the camera is allowed, setup's camera is
 * closed and setup is recorded with the answer that fits the way the line
 * names, or the use a use page's call named (answerForWay); the dashboard
 * then starts that way as Start watching does on a set-up device. A second
 * press while the browser asks is let go. A refusal, or a camera that does not start, says
 * what setup says then, with its way on (FailureWays) and Open setup with the
 * way named; the key then reads Try again. A browser with no camera request
 * gets no key, only the sentence and Open setup, where setup goes on without
 * the camera. A camera the browser opens with no press (one allowed in the
 * site's settings after a block) is closed: only a press starts a watch.
 *
 * @module components/dashboard/FirstStart
 */

'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FailureWays } from '@/components/setup/FailureWays';
import type { WayId } from '@/lib/app-routes';
import { FAILURE_WORDS } from '@/lib/setup-camera';
import { answerForWay, finishSetup, NO_ANSWERS, writeNow } from '@/lib/setup-answers';
import { forgetStartUse } from '@/lib/start-watch';
import type { SetupUse } from '@/lib/setup-steps';
import { useCameraRequest, type Asking } from '@/lib/use-camera-request';
import { useCameraStore } from '@/stores/camera-store';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { ProblemMark } from './Drawn';

export interface FirstStartProps {
  /** The way the dashboard's line names. */
  way: WayId;
  /** The use a start call named (a use page's call), recorded as setup's answer; null when none. */
  use: SetupUse | null;
  /** The dashboard's own sentences for this state, said first. */
  problems: ReactNode[];
  /** Setup is recorded; `took` is false when the browser kept it for this visit alone. The dashboard starts the way. */
  onReady: (took: boolean) => void;
}

function savedUse(): SetupUse | null {
  try {
    return useOnboardingStore.getState().selectedScenario ?? null;
  } catch {
    return null;
  }
}

export function FirstStart({ way, use, problems, onReady }: FirstStartProps) {
  const deviceId = useCameraStore((state) => state.deviceId);
  const [defaultForVisit, setDefaultForVisit] = useState(false);
  const camera = useCameraRequest(defaultForVisit ? '' : deviceId);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const latest = useRef({ way, use, onReady, defaultForVisit });
  latest.current = { way, use, onReady, defaultForVisit };

  // A press waits for the camera; an answer with no press starts nothing.
  const pressed = useRef(false);
  const handled = useRef<MediaStream | null>(null);
  useEffect(() => {
    const stream = camera.stream;
    if (!stream || handled.current === stream) return;
    handled.current = stream;
    const microphone = camera.microphone;
    // Setup's camera closes; Start watching opens the way's own.
    cameraRef.current.close();
    if (!pressed.current) return;
    pressed.current = false;
    const now = latest.current;
    const before = savedUse();
    const took = finishSetup(
      {
        ...NO_ANSWERS,
        ...answerForWay(now.way, before, now.use),
        statement: true,
        camera: true,
        microphone,
        defaultCamera: now.defaultForVisit,
      },
      'first',
      before,
      now.way
    );
    forgetStartUse();
    now.onReady(took);
  }, [camera.stream, camera.microphone]);

  // One request at a time: a press that reaches the key before the page
  // draws the wait asks nothing, and its answer cannot undo the first press.
  const inFlight = useRef(false);
  const ask = (which: Asking) => {
    if (inFlight.current) return;
    inFlight.current = true;
    pressed.current = true;
    void cameraRef.current.request(which).then((result) => {
      inFlight.current = false;
      if (result !== 'allowed') pressed.current = false;
    });
  };

  const press = () => {
    if (camera.asking !== null || inFlight.current) return;
    // The statement stands under the key, as it stands on setup's camera step.
    writeNow({ statement: true });
    ask(camera.failure ? 'try-again' : 'turn-on');
  };

  const askDefaultCamera = () => {
    if (inFlight.current) return;
    setDefaultForVisit(true);
    ask('default');
  };

  const failure = camera.failure;
  const waiting = camera.asking === 'turn-on' || camera.asking === 'try-again';

  return (
    <>
      <div className="dash-problems" role="status" aria-live="polite">
        {problems}
        {failure ? (
          <p className="dash-problem">
            <ProblemMark />
            <span>{FAILURE_WORDS[failure]}</span>
          </p>
        ) : null}
      </div>
      {failure ? (
        <div className="dash-fixes">
          <FailureWays
            failure={failure}
            savedCamera={deviceId !== '' && !defaultForVisit}
            asking={camera.asking}
            onDefaultCamera={askDefaultCamera}
          />
          <Link href={`/setup/?next=${way}`} className="link-row">
            Open setup
          </Link>
        </div>
      ) : null}
      <div className="dash-key-place">
        {failure !== 'unsupported' ? (
          <button
            type="button"
            className={waiting ? 'key key--start key--waiting dash-key' : 'key key--solid key--start dash-key'}
            aria-describedby="dash-line"
            aria-busy={waiting ? 'true' : undefined}
            aria-disabled={camera.asking !== null ? 'true' : undefined}
            onClick={press}
          >
            {waiting ? 'Waiting for your answer…' : failure ? 'Try again' : 'Start watching'}
          </button>
        ) : null}
      </div>
    </>
  );
}

export default FirstStart;
