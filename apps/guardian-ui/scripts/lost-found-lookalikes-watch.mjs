// The runner's own rules (scripts/lost-found-lookalikes.mjs), kept apart so a
// test can run them (scripts/lost-found-lookalikes.test.mjs).
import { rm } from 'node:fs/promises';

// What the app logs when an alert's save to the device fails. The alert is
// then held in memory alone, where the database read never finds it.
const UNSAVED_ALERT = 'Could not save alert history';
const COMPARISON_PAUSED = 'Comparison paused after a model read failed.';

/**
 * Why a watch cannot be counted as measured, or null when it can. `phases`
 * are the camera's phase at each read during the watch and at its end, as
 * { seconds, phase }; `warnings` are the page's console warnings and errors.
 * A camera that was not live at any read compared nothing for a while, even
 * when it came back; an alert the watch could not save is missing from the
 * read, so a count of 0 could be a sighting lost. A failed model read pauses
 * the filtered comparison even while the camera stays live.
 */
export function watchProblem({ phases, warnings }) {
  const notLive = phases.find((read) => read.phase !== 'live');
  if (notLive) {
    return notLive.phase === 'paused'
      ? `the camera was paused ${notLive.seconds} s into the watch`
      : `the camera stopped ${notLive.seconds} s into the watch (the frame shows ${notLive.phase})`;
  }
  const modelFailure = warnings.find((text) => text.includes(COMPARISON_PAUSED));
  if (modelFailure) return modelFailure;
  const unsaved = warnings.find((text) => text.includes(UNSAVED_ALERT));
  if (unsaved) return `the watch could not save an alert: ${unsaved}`;
  return null;
}

/**
 * Makes a clip's camera files with `make`, hands them to `use` and returns
 * what it returns. Both files are deleted afterwards, also when `make` fails
 * after writing one of them; that failure is passed on.
 */
export async function withCameraFiles(files, make, use) {
  try {
    await make(files);
    return await use(files);
  } finally {
    await rm(files.video, { force: true });
    await rm(files.audio, { force: true });
  }
}
