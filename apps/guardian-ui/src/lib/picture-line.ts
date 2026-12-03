/**
 * Where the picture goes
 *
 * The line setup's camera step closes on, under the statement of what SafeOS
 * does not replace. The dashboard says it there too on a device whose setup
 * is not done, where its Start watching does the camera step in place.
 *
 * @module lib/picture-line
 */

import type { ProcessingMode } from '@/stores/settings-store';

export const PICTURE_STAYS = 'The picture stays on this device.';
export const PICTURE_SENT = 'This device sends the picture to your own server while it watches.';

/** A device sends the picture to its own server while it watches only with a server saved and a setting that processes there. */
export function sendsToServer(apiUrl: string, processingMode: ProcessingMode): boolean {
  return apiUrl.trim() !== '' && processingMode !== 'local';
}

/** The line for this device: the server's when it sends the picture there, otherwise this device's. */
export function pictureLine(serverSaved: boolean): string {
  return serverSaved ? PICTURE_SENT : PICTURE_STAYS;
}
