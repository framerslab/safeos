'use client';

/**
 * Lost and Found's use of the object-detection model: its boxes on a frame
 * of the watch and on each of a pet's photos.
 *
 * The model is the one People and Wildlife load (lib/detection-model), after
 * the same download agreement; nothing here downloads it without that.
 * Boxes are read in memory and never kept: a photo keeps only the pixels the
 * plan keeps (lib/lost-found-frame-guide).
 *
 * @module lib/lost-found-photo
 */

import { loadDetectionModel } from './detection-model';
import {
  DETECT_MAX_BOXES,
  DETECT_MIN_SCORE,
  applyPhotoPlan,
  photoPlan,
  type DetectedObject,
  type PetKind,
} from './lost-found-frame-guide';
import { generateFingerprint, loadImage, mergeFingerprints, type VisualFingerprint } from './visual-fingerprint';

/** Reads the model's boxes on a picture. */
export type ReadBoxes = (picture: HTMLCanvasElement) => Promise<DetectedObject[]>;

/**
 * The model's boxes on a picture, once the person has agreed to the model's
 * download; the model loads on first use. Throws when it cannot load.
 */
export const readBoxes: ReadBoxes = async (picture) => {
  const model = await loadDetectionModel();
  return (await model.detect(picture, DETECT_MAX_BOXES, DETECT_MIN_SCORE)) as DetectedObject[];
};

/** What became of one of the pet's photos. */
export type PreparedPhoto =
  | { outcome: 'refused' }
  | { outcome: 'kept'; src: string; cut: boolean; hidden: number };

/** The quality a cut photo is saved at, as setup saves photos. */
const CUT_QUALITY = 0.9;

/**
 * One of the pet's photos as Lost and Found keeps it, from the model's boxes
 * on it: refused as photoPlan says (only people, or a person filling half of
 * it with no animal); for a dog or a cat cut to
 * its own box of that kind (`kind`), otherwise whole; every person box in
 * what is kept made see-through, saved as PNG so it stays so. A photo the
 * plan leaves as it was is answered unchanged.
 */
export async function preparePetPhoto(src: string, kind: PetKind | null, read: ReadBoxes = readBoxes): Promise<PreparedPhoto> {
  const image = await loadImage(src);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot read the photo.');
  context.drawImage(image, 0, 0, width, height);

  const plan = photoPlan(await read(canvas), kind, width, height);
  if (plan.refused) return { outcome: 'refused' };
  if (!plan.crop && plan.mask.length === 0) return { outcome: 'kept', src, cut: false, hidden: 0 };

  const kept = applyPhotoPlan(context.getImageData(0, 0, width, height), plan);
  const out = document.createElement('canvas');
  out.width = kept.width;
  out.height = kept.height;
  const outContext = out.getContext('2d');
  if (!outContext) throw new Error('This browser cannot read the photo.');
  outContext.putImageData(kept, 0, 0);
  return {
    outcome: 'kept',
    src: plan.mask.length > 0 ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', CUT_QUALITY),
    cut: plan.crop !== null,
    hidden: plan.mask.length,
  };
}

/**
 * Prepare references for the opted-in watch without changing the saved photos
 * or the fingerprint used by the default comparison.
 */
export async function prepareComparisonFingerprint(
  photos: string[], kind: PetKind, name: string,
): Promise<VisualFingerprint> {
  const fingerprints: VisualFingerprint[] = [];
  for (const photo of photos) {
    const prepared = await preparePetPhoto(photo, kind);
    if (prepared.outcome === 'kept') {
      fingerprints.push(await generateFingerprint(prepared.src, name, { ignoreMaskedPixels: true }));
    }
  }
  return mergeFingerprints(fingerprints);
}
