'use client';

/**
 * The watch's line on what Lost and Found compares: with the detection model
 * on this device, every part it boxes as a person is left out and a dog or a
 * cat is compared by its own boxes; without it, every part of the picture
 * that moved is compared, people included.
 *
 * @module components/monitor/LostFoundModelLine
 */

import Link from 'next/link';
import { modelAgreed, useDetectionModelStatus } from '../../lib/detection-model';
import { boxedKind, type PetKind } from '../../lib/lost-found-frame-guide';

/**
 * The line for the model's status, for a pet of `kind` (null for a thing).
 * `failing` is true while the loaded model's reads of the picture fail, when
 * the watch compares as without it.
 */
export function modelLineWords(
  status: 'idle' | 'loading' | 'ready' | 'error',
  agreed: boolean,
  kind: PetKind | null,
  failing = false
): string {
  const boxed = boxedKind(kind);
  if (status === 'ready' && failing) {
    return 'The detection model stopped reading the picture, so every part of the picture that moved is compared, people included.';
  }
  if (status === 'ready') {
    return boxed
      ? `The detection model is on: only the ${boxed}s it boxes are compared, and every part it boxes as a person is left out.`
      : 'The detection model is on: every part it boxes as a person is left out of the comparison.';
  }
  if (status === 'error') return 'The detection model did not load, so every part of the picture that moved is compared, people included.';
  if (agreed) return 'The detection model is loading. Until it is ready, every part of the picture that moved is compared, people included.';
  return 'Without the detection model, every part of the picture that moved is compared, people included.';
}

export function LostFoundModelLine({ kind, failing = false }: { kind: PetKind | null; failing?: boolean }) {
  const { status } = useDetectionModelStatus();
  const agreed = modelAgreed();
  return (
    <p role="status" className="watch-model-line" data-lost-found-model={failing && status === 'ready' ? 'failing' : status}>
      {modelLineWords(status, agreed, kind, failing)}
      {status !== 'ready' && !agreed && (
        <>
          {' '}
          <Link href="/settings/models/" className="watch-model-line__link">Download it in Settings</Link>
        </>
      )}
    </p>
  );
}
