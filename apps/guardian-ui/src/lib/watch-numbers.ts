/**
 * The watch's timings and lines
 *
 * The numbers the watch pages run on, kept in one plain module: the Motion
 * and sound page's timers (components/CameraFeed, app/monitor), People's and
 * Wildlife's check loops (app/security, app/wildlife) and the lines their
 * controls move between. Those files are client components, whose own
 * constants a server page cannot read; the public pages print these numbers
 * from here, so a page and the watch never disagree.
 *
 * @module lib/watch-numbers
 */

/** The motion and picture-change check reads the camera this often, in ms. */
export const MOTION_INTERVAL_MS = 200;

/** The microphone's level is read this often, in ms. */
export const AUDIO_INTERVAL_MS = 100;

/** A frame for a connected server is captured at most this often without a setting, in ms. */
export const FRAME_INTERVAL_MS = 1000;

/** No timer of the watch runs more often than this, in ms. */
export const SHORTEST_INTERVAL_MS = 250;

/** The JPEG quality of a frame sent to a connected server. */
export const SERVER_FRAME_QUALITY = 0.7;

/** Lost and Found compares the camera's picture this often, in ms: Local instant, then the other modes. */
export const LOST_FOUND_INTERVAL_MS = { local: 500, other: 900 } as const;

/** The longest Lost and Found waits between comparisons, in ms. */
export const LOST_FOUND_LONGEST_INTERVAL_MS = 1500;

/** A minute of checks below the alert line ends a sighting run. This spans five 12-second crossings. */
export const LOST_FOUND_RUN_ENDS_MS = 60_000;

/** While a People alert is on, the model also runs this often whatever moved, in ms. */
export const PEOPLE_ALERT_RECHECK_MS = 5000;

/** Wildlife runs its check this often, in ms. */
export const WILDLIFE_INTERVAL_MS = 1000;

/** Wildlife's "Movement to start the check" control: the gate's line, from and to. */
export const WILDLIFE_MOVEMENT_LINE = { min: 5, max: 50 } as const;

/** Wildlife's "Alert line" control: the model's score line, in hundredths. */
export const WILDLIFE_SCORE_LINE = { min: 10, max: 90 } as const;

/** Stillness is checked this often, in ms. */
export const STILLNESS_CHECK_MS = 15_000;

/** Points over the line at which a motion or sound alert is medium, high and critical. */
export const SEVERITY_POINTS = { medium: 10, high: 25, critical: 40 } as const;

/** Times over its line at which a picture-change alert is medium, high and critical. */
export const PICTURE_CHANGE_SEVERITY_RATIOS = { medium: 2, high: 5, critical: 10 } as const;

/** A sensitivity of 0 to 100 as the line a reading must reach: 100 minus the sensitivity. */
export function lineForSensitivity(sensitivity: number): number {
  return Math.max(0, Math.min(100, 100 - sensitivity));
}
