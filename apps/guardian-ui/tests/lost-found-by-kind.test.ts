/**
 * Lost and Found with the object-detection model
 *
 * When the model is on the device, Lost and Found reads its boxes on each
 * frame and on each of the pet's photos:
 * - every part of the picture over a person box is left out of the
 *   comparison, for a pet and for a thing;
 * - for a dog or a cat, only the model's boxes of that kind, grown a little,
 *   are compared with the pet's photos, and each photo is cut to its own box;
 * - a photo whose only box is a person is refused.
 *
 * @module tests/lost-found-by-kind.test
 */

import {
  PET_BOX_GROWTH,
  applyPhotoPlan,
  boxesOverlap,
  frameGuide,
  growBox,
  photoPlan,
  type DetectedObject,
} from '../src/lib/lost-found-frame-guide';
import { SubjectMatcher } from '../src/lib/subject-matcher';
import { sightingQuestion } from '../src/lib/alert-pictures/words';
import { extractColorHistogram, extractEdgeStrengths, estimateSizeRatio } from '../src/lib/visual-fingerprint';
import { createSubjectProfile } from '../src/stores/lost-found-store';
import { BLACK, WHITE, enrol, flat, installCanvasDocument, picture, stripes, videoOf, type Colour } from './helpers/pictures';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const seen = (kind: string, x: number, y: number, width: number, height: number, score = 0.9): DetectedObject => ({
  bbox: [x, y, width, height],
  class: kind,
  score,
});

describe('the frame guide', () => {
  it('leaves out every person box, for a pet of any kind and for a thing', () => {
    const objects = [seen('person', 10, 20, 30, 40), seen('cat', 100, 100, 20, 20)];
    for (const kind of ['dog', 'cat', 'other', null] as const) {
      expect(frameGuide(objects, kind, 200, 200).leaveOut).toEqual([box(10, 20, 30, 40)]);
    }
  });

  it('compares only the boxes of the pet’s kind, grown a little and kept inside the frame', () => {
    const objects = [seen('cat', 120, 100, 50, 40), seen('dog', 0, 0, 50, 50), seen('person', 150, 0, 10, 60)];
    const guide = frameGuide(objects, 'cat', 160, 160);
    expect(guide.kind).toBe('cat');
    expect(guide.compareOnly).toEqual([growBox(box(120, 100, 50, 40), 160, 160)]);
    // Grown by a tenth of its size on each side, to whole pixels, then cut at the frame's edge.
    expect(PET_BOX_GROWTH).toBe(0.1);
    expect(growBox(box(120, 100, 50, 40), 160, 160)).toEqual(box(115, 96, 45, 48));
    expect(frameGuide(objects, 'dog', 160, 160).compareOnly).toEqual([growBox(box(0, 0, 50, 50), 160, 160)]);
  });

  it('gives a dog or a cat an empty list when the model drew no box of that kind', () => {
    expect(frameGuide([seen('dog', 0, 0, 50, 50)], 'cat', 160, 160).compareOnly).toEqual([]);
    expect(frameGuide([], 'dog', 160, 160).compareOnly).toEqual([]);
  });

  it('keeps the region scan for another animal and for a thing', () => {
    const objects = [seen('cat', 100, 100, 50, 40)];
    expect(frameGuide(objects, 'other', 160, 160)).toMatchObject({ compareOnly: null, kind: null });
    expect(frameGuide(objects, null, 160, 160)).toMatchObject({ compareOnly: null, kind: null });
  });

  it('reads two boxes that share no area as apart', () => {
    expect(boxesOverlap(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(false);
    expect(boxesOverlap(box(0, 0, 10, 10), box(9, 9, 10, 10))).toBe(true);
  });
});

describe('a pet’s photo', () => {
  it('is cut to its own grown box of the pet’s kind, with a person box inside it hidden', () => {
    // The person stands beside the cat, inside the grown box's margin.
    const plan = photoPlan([seen('cat', 40, 40, 100, 100), seen('person', 145, 0, 55, 200)], 'cat', 200, 200);
    expect(plan.refused).toBe(false);
    if (plan.refused) return;
    const crop = growBox(box(40, 40, 100, 100), 200, 200);
    expect(plan.crop).toEqual(crop);
    // The person's box, in the cut photo's own pixels.
    expect(plan.mask).toEqual([box(145 - crop.x, 0, crop.x + crop.width - 145, crop.height)]);
  });

  it('is cut to the box the model is surest of when it holds two of the kind', () => {
    const plan = photoPlan([seen('dog', 0, 0, 50, 50, 0.6), seen('dog', 100, 100, 60, 60, 0.95)], 'dog', 200, 200);
    expect(plan.refused === false && plan.crop).toEqual(growBox(box(100, 100, 60, 60), 200, 200));
  });

  it('is kept whole, people hidden, when the model drew no box of the pet’s kind', () => {
    const plan = photoPlan([seen('dog', 0, 0, 50, 50), seen('person', 60, 0, 40, 100)], 'cat', 200, 200);
    expect(plan).toEqual({ refused: false, crop: null, mask: [box(60, 0, 40, 100)] });
  });

  it('is kept whole for another animal and for a thing, people hidden', () => {
    const objects = [seen('cat', 0, 0, 50, 50), seen('person', 60, 0, 40, 100)];
    expect(photoPlan(objects, 'other', 200, 200)).toEqual({ refused: false, crop: null, mask: [box(60, 0, 40, 100)] });
    expect(photoPlan(objects, null, 200, 200)).toEqual({ refused: false, crop: null, mask: [box(60, 0, 40, 100)] });
  });

  it('is refused when its only boxes are people', () => {
    expect(photoPlan([seen('person', 0, 0, 100, 200)], 'cat', 200, 200)).toEqual({ refused: true });
    expect(photoPlan([seen('person', 0, 0, 100, 200), seen('person', 100, 0, 100, 200)], null, 200, 200)).toEqual({ refused: true });
  });

  it('keeps the pet’s own box visible when a person holds it', () => {
    // A cat in its owner's arms: the cat's box lies inside the person's box.
    const plan = photoPlan([seen('person', 0, 0, 200, 200), seen('cat', 50, 50, 60, 60)], 'cat', 200, 200);
    expect(plan.refused).toBe(false);
    if (plan.refused || !plan.crop) throw new Error('the photo should be cut to the cat');
    const cat = box(50 - plan.crop.x, 50 - plan.crop.y, 60, 60);
    expect(plan.mask.some((part) => boxesOverlap(part, cat))).toBe(false);
    // The owner's part of the cut photo around the cat is still hidden.
    expect(plan.mask.some((part) => boxesOverlap(part, box(0, 0, 2, 2)))).toBe(true);
  });

  it('is refused when a person fills most of it and the model boxes no animal', () => {
    // A portrait with a tie: the tie is not something to compare.
    expect(photoPlan([seen('person', 0, 0, 180, 200), seen('tie', 80, 80, 20, 40)], 'cat', 200, 200)).toEqual({ refused: true });
    expect(photoPlan([seen('person', 0, 0, 180, 200), seen('handbag', 120, 120, 40, 40)], null, 200, 200)).toEqual({ refused: true });
    // A person filling most of the photo with an animal the model boxes is kept.
    expect(photoPlan([seen('person', 0, 0, 180, 200), seen('dog', 100, 100, 60, 60)], 'cat', 200, 200).refused).toBe(false);
    // A thing with a person small beside it is kept.
    expect(photoPlan([seen('person', 0, 0, 50, 100), seen('backpack', 100, 100, 80, 80)], null, 200, 200).refused).toBe(false);
  });

  it('is kept whole when the model drew no box at all', () => {
    expect(photoPlan([], 'dog', 200, 200)).toEqual({ refused: false, crop: null, mask: [] });
  });

  it('keeps the cut part’s pixels and makes a hidden part see-through, so the comparison skips it', () => {
    const photo = picture(8, 8, (x, y) => [x * 10, y * 10, 7]);
    const cut = applyPhotoPlan(photo, { crop: box(2, 2, 4, 4), mask: [box(0, 0, 2, 4)] });
    expect([cut.width, cut.height]).toEqual([4, 4]);
    const at = (x: number, y: number) => Array.from(cut.data.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4));
    expect(at(3, 3)).toEqual([50, 50, 7, 255]);
    expect(at(0, 0)[3]).toBe(0);
    expect(at(1, 3)[3]).toBe(0);
    expect(at(2, 0)[3]).toBe(255);
  });
});

it('masks whole covered pixels when the model gives a fractional person box', () => {
  const pixels = picture(8, 8, () => [128, 128, 128]);
  const plan = photoPlan([
    { class: 'person', score: 0.9, bbox: [0.1, 0.1, 2.4, 2.4] },
    { class: 'bird', score: 0.9, bbox: [5, 5, 2, 2] },
  ], 'other', 8, 8);
  if (plan.refused) throw new Error('Expected the photo with another animal to be kept.');
  const kept = applyPhotoPlan(pixels, plan);
  const alpha = (x: number, y: number) => kept.data[(y * kept.width + x) * 4 + 3];
  expect([alpha(0, 0), alpha(1, 1), alpha(2, 2), alpha(3, 2), alpha(2, 3)])
    .toEqual([0, 0, 0, 255, 255]);
});

describe('a hidden part of a photo', () => {
  // A flat grey photo with a see-through block where a person was hidden, its colour gone as a
  // browser gives it back after a PNG round trip.
  const GREY: Colour = [128, 128, 128];
  // Its edges fall between the pixels the edge grid samples and their neighbours.
  const hidden = (x: number, y: number) => x >= 17 && x < 47 && y >= 17 && y < 47;
  const masked = () => {
    const pixels = picture(64, 64, () => GREY);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        if (hidden(x, y)) pixels.data.set([0, 0, 0, 0], (y * 64 + x) * 4);
      }
    }
    return pixels;
  };

  it('draws no outline where it meets the rest', () => {
    expect(extractEdgeStrengths(masked(), 8, true).every((strength) => strength === 0)).toBe(true);
  });

  it('counts as neither subject nor background in the size', () => {
    expect(estimateSizeRatio(masked(), true)).toBe(0);
  });

  it('keeps the default comparison of a photo with transparent pixels', () => {
    const pixels = masked();
    expect(extractEdgeStrengths(pixels, 8).some((strength) => strength > 0)).toBe(true);
    expect(estimateSizeRatio(pixels)).toBeCloseTo(900 / 4096);
    expect(extractColorHistogram(pixels, 16)[0].percentage).toBeCloseTo((4096 - 900) / 4096 * 100);
  });

  it('leaves the colours’ shares to the pixels that show', () => {
    const histogram = extractColorHistogram(masked(), 16, true);
    expect(histogram).toHaveLength(1);
    expect(histogram[0].percentage).toBeCloseTo(100);
  });
});

describe('the matcher with the model’s boxes', () => {
  let removeDocument: () => void;
  beforeEach(() => {
    removeDocument = installCanvasDocument();
  });
  afterEach(() => removeDocument());

  const GREY: Colour = [128, 128, 128];
  const striped = (x: number): Colour => (x % 2 === 0 ? BLACK : WHITE);
  // The pet, black and white stripes, comes into the bottom right quarter of a grey room.
  const arrived = picture(128, 128, (x, y) => (x >= 64 && y >= 64 ? striped(x) : GREY));
  const watcher = () => {
    const matcher = new SubjectMatcher({ minConfidenceForRecord: 0, adaptiveLighting: false, motionPriority: true });
    matcher.setFingerprint(enrol(stripes(64, 64)));
    matcher.setActive(true);
    return matcher;
  };
  const watch = (guide: Parameters<SubjectMatcher['processFrame']>[1]) => {
    const matcher = watcher();
    matcher.processFrame(videoOf(flat(128, 128, GREY)), guide);
    return matcher.processFrame(videoOf(arrived), guide);
  };

  it('compares the part that moved when no person box is near it', () => {
    expect(watch({ leaveOut: [], compareOnly: null, kind: null })).not.toBeNull();
  });

  it('skips every region over a person box', () => {
    // The person box covers the quarter the stripes came into; every region that covers a cell
    // that moved overlaps it.
    expect(watch({ leaveOut: [box(64, 64, 64, 64)], compareOnly: null, kind: null })).toBeNull();
  });

  it('compares only the box of the pet’s kind and says which kind came into view', () => {
    const result = watch({ leaveOut: [], compareOnly: [box(64, 64, 64, 64)], kind: 'cat' });
    expect(result).not.toBeNull();
    expect(result?.region).toMatchObject({ x: 64, y: 64, width: 64, height: 64 });
    expect(result?.kind).toBe('cat');
  });

  it('compares nothing for a dog or a cat when the model drew no box of that kind', () => {
    expect(watch({ leaveOut: [], compareOnly: [], kind: 'cat' })).toBeNull();
  });

  it('skips a box of the pet’s kind that overlaps a person box', () => {
    expect(watch({ leaveOut: [box(100, 0, 28, 80)], compareOnly: [box(64, 64, 64, 64)], kind: 'dog' })).toBeNull();
  });

  it('skips a box of the pet’s kind where nothing moved', () => {
    const matcher = watcher();
    const guide = { leaveOut: [], compareOnly: [box(64, 64, 64, 64)], kind: 'cat' as const };
    matcher.processFrame(videoOf(arrived), guide);
    expect(matcher.processFrame(videoOf(arrived), guide)).toBeNull();
  });
});

describe('a possible sighting’s words', () => {
  it('name the kind that came into view for a dog or a cat', () => {
    expect(sightingQuestion('Rex', 'dog')).toBe('A dog came into view. Could this be Rex?');
    expect(sightingQuestion('Toffee', 'cat')).toBe('A cat came into view. Could this be Toffee?');
  });

  it('stay a question alone where no kind was compared', () => {
    expect(sightingQuestion('Toffee')).toBe('Could this be Toffee?');
  });
});

describe('a saved pet', () => {
  it('keeps the kind setup asked for', () => {
    const fingerprint = enrol(stripes(8, 8));
    expect(createSubjectProfile('Rex', 'pet', '', fingerprint, [], 'dog').petKind).toBe('dog');
    expect(createSubjectProfile('Bag', 'other', '', fingerprint, []).petKind).toBeUndefined();
  });
});
