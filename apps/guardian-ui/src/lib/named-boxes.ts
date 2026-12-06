/**
 * The boxes the Animals check draws on the live picture
 *
 * Each animal the model names in a check gets one box, where the model put it,
 * with a plate holding the kind's name in words ("Cat") and nothing else: no
 * score, no number. The model reads the camera's frame drawn into its own
 * canvas (320 by 240 by default), so a box is carried from that canvas into
 * the camera frame's own pixels, where the live picture maps it on screen
 * (components/alert-pictures/LiveBox).
 *
 * @module lib/named-boxes
 */

import type { Box } from './alert-pictures/rules';

export interface NamedBox {
  /** The kind and its place in the check's list, so a box keeps its place while the kind stays named. */
  key: string;
  /** The box in the camera frame's pixels. */
  box: Box;
  frameWidth: number;
  frameHeight: number;
  /** The plate's one line: the kind's name. */
  lines: [string];
}

/** How long a named box stays after the last check that named its kind. */
export const NAMED_BOX_HOLD_MS = 2_000;

interface Named {
  type: string;
  displayName: string;
  /** x, y, width, height in the detection canvas's pixels. */
  bbox: readonly [number, number, number, number];
}

/**
 * The boxes of one check, in the camera frame's pixels. A frame or canvas of
 * no size gives none.
 */
export function namedBoxes(
  animals: readonly Named[],
  frame: { width: number; height: number },
  canvas: { width: number; height: number },
): NamedBox[] {
  if (!(frame.width > 0 && frame.height > 0 && canvas.width > 0 && canvas.height > 0)) return [];
  const across = frame.width / canvas.width;
  const down = frame.height / canvas.height;
  const counts = new Map<string, number>();
  return animals.map(({ type, displayName, bbox: [x, y, width, height] }) => {
    const index = counts.get(type) ?? 0;
    counts.set(type, index + 1);
    return {
      key: `${type}-${index}`,
      box: { x: x * across, y: y * down, width: width * across, height: height * down },
      frameWidth: frame.width,
      frameHeight: frame.height,
      lines: [displayName],
    };
  });
}
