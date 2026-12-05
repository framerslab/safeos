import type { UseRunId } from './uses';

/**
 * The recording size the home page plays. Its two players stand side by side
 * from 768 px, where a player is at most about 470 px wide; the wide
 * recordings need 560 px (Lost and Found) and 672 px (Watching) for their
 * smallest words to show at 14 px, so both play the square recordings at
 * every width.
 */
export const HOME_RUN_SIZE = 'square' as const;

/** A recorded run: the home page's three, the use pages' own (keyed by the use's slug) and the alert still's. */
export type RunId = 'lost-found' | 'animals' | 'watching' | UseRunId | 'alert';

/**
 * The runs the home page plays, in its order: Lost and Found's possible
 * sighting, the Animals check naming a cat and two chicks, then Watching's
 * motion alert. The feeding station's run plays on its use page alone.
 */
export const HOME_RUN_IDS: readonly RunId[] = ['lost-found', 'animals', 'watching'];

/** The home page's runs from the manifest, in the home's order. */
export function homeRuns<Run extends { id: RunId }>(runs: readonly Run[]): Run[] {
  return HOME_RUN_IDS.flatMap((id) => runs.filter((run) => run.id === id));
}
export type RunSize = 'square' | 'wide';
export type RunLook = 'light' | 'dark';

export interface RunFile {
  path: string;
  bytes: number;
  sha256: string;
  width: number;
  height: number;
}

export interface RunWord {
  word: string;
  size: number;
  inkHeight?: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The still the recorder saves at a run's alert, from a short take of its own:
 * for Watching, the Motion meter past its line with the new alert and its
 * picture under it. The use pages show it before the run plays; the home page
 * shows the run's poster.
 */
export interface RunAlertStill {
  webp: RunFile & { kind: 'alert'; format: 'webp' };
  /** The clip's time and the Motion reading at the moment it shows. */
  clipAt: number;
  motion: number;
  words: RunWord[];
}

export interface RunVariant {
  video: RunFile & { kind: 'video'; format: 'mp4'; codec: 'h264'; seconds: number };
  poster: {
    webp: RunFile & { kind: 'poster'; format: 'webp' };
    avif?: RunFile & { kind: 'poster'; format: 'avif' };
  };
  alert?: RunAlertStill;
  crop: { x: number; y: number; width: number; height: number };
  viewport: { width: number; height: number };
  scale: number;
  words: RunWord[];
  posterAt: number;
  eventAt: number;
  meterPeaks?: { motion: number; sound: number };
  posterReading?: { clipAt: number };
  motionLine?: number;
  motionOverAt?: number;
  pictureAt?: number;
  watchEvents?: { kind: string; at: string; clipAt: number }[];
  /** The Animals runs: each kind the page named, at its first plate, and the kinds its visit list held. */
  named?: { kind: string; at: number; clipAt: number }[];
  visits?: string[];
}

export interface HomeRun {
  id: RunId;
  key: string;
  route: string;
  state: string;
  clip: string | null;
  /** The saved photos the run enrols, under `public/` (Lost and Found's). */
  photos?: string[];
  seconds: number;
  posterAt: number;
  eventAt: number;
  description: string;
  longDescription: string[];
  /** What the alert still shows, its text equivalent; with the alert stills only. */
  alertDescription?: string;
  visibleWords: string[];
  /** The Animals runs: the kinds the page named on its live picture. */
  named?: string[];
  variants: Record<RunSize, Record<RunLook, RunVariant>>;
}

export interface HomeRunManifest {
  schemaVersion: number;
  commit: string;
  run: string;
  inputDigest: string;
  runs: HomeRun[];
  omitted: Array<{ id: RunId; reason: string }>;
}

export const mediaPath = (file: RunFile) => '/' + file.path;

/**
 * What each run's poster shows, for its picture's text and its video's name.
 * The caption under the player (the record's `description`) says what the run
 * does; a screen reader that met the caption twice would learn nothing of the
 * picture. Written from the committed square posters: Lost and Found's holds
 * its possible sighting, Watching's the kitten before it moves.
 */
export const HOME_RUN_ALT: Partial<Record<RunId, string>> = {
  'lost-found': 'A possible sighting in SafeOS Lost and Found: a close-up from the camera beside Toffee’s saved photo of a kitten, over the words Could this be Toffee?',
  animals: 'The SafeOS Animals page’s camera picture of a calico and white cat beside a white bowl where two chicks eat, a box around the cat with the word Cat on its plate.',
  watching: 'SafeOS watching a kitten that sits on a grey carpet and faces the camera, with the Motion and Sound meters under the picture both reading Quiet.',
};

/** A run's poster text: its own, or the caption for a run that has none. */
export const runAlt = (run: Pick<HomeRun, 'id' | 'description'>) => HOME_RUN_ALT[run.id] ?? run.description;
