/**
 * What Lost and Found compares, from the object-detection model's boxes
 *
 * Lost and Found runs the model People and Wildlife use (COCO-SSD, after the
 * same download agreement) on each frame it compares and on each of the
 * pet's photos. Its boxes decide what is compared:
 * - every part of the picture over a `person` box is left out, for a pet of
 *   any kind and for a thing;
 * - for a dog or a cat, only the model's `dog` or `cat` boxes, grown a
 *   little, are compared, and each photo is cut to its own box of that kind;
 * - another animal and a thing keep the scan over the whole picture.
 *
 * Boxes are read in memory for the frame or photo in hand and never kept,
 * counted or shown. Where the model misses a person, that part is compared
 * like the rest; where it misses the pet, a dog or a cat is not compared.
 *
 * @module lib/lost-found-frame-guide
 */

/** The kind of a saved pet: a dog, a cat, or another animal. */
export type PetKind = 'dog' | 'cat' | 'other';

export const PET_KINDS: { kind: PetKind; label: string }[] = [
  { kind: 'dog', label: 'Dog' },
  { kind: 'cat', label: 'Cat' },
  { kind: 'other', label: 'Another animal' },
];

/** A kind the model draws boxes for, which Lost and Found compares on its own. */
export type BoxedKind = 'dog' | 'cat';

/** A box on a picture, in its pixels. */
export interface FrameBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One of the model's boxes: [x, y, width, height], its class and its score from 0 to 1. */
export interface DetectedObject {
  bbox: [number, number, number, number];
  class: string;
  score: number;
}

/** What the matcher compares on one frame. */
export interface FrameGuide {
  /** Parts over these boxes are never compared: the people the model boxed. */
  leaveOut: FrameBox[];
  /**
   * Only these boxes are compared: a dog's or a cat's own, grown. Null keeps
   * the scan over the whole picture (another animal, a thing).
   */
  compareOnly: FrameBox[] | null;
  /** The kind compareOnly holds, which a possible sighting names. */
  kind: BoxedKind | null;
}

/** A person box with at least this score is left out: low, so a person half seen is left out too. */
export const PERSON_MIN_SCORE = 0.3;

/** A dog or cat box with at least this score is compared. */
export const PET_MIN_SCORE = 0.4;

/** The lowest score the model is asked for. */
export const DETECT_MIN_SCORE = Math.min(PERSON_MIN_SCORE, PET_MIN_SCORE);

/** The most boxes the model is asked for on one picture. */
export const DETECT_MAX_BOXES = 20;

/** A pet's box is grown by this share of its width and height on each side, so ears and tail stay in. */
export const PET_BOX_GROWTH = 0.1;

/**
 * A photo whose person box covers at least this share of it, with no animal
 * the model boxes, is refused: the person would be most of what is compared.
 */
export const PERSON_PHOTO_SHARE = 0.5;

/** COCO-SSD's animal classes: a photo with one of these beside a person is kept. */
const ANIMAL_CLASSES = new Set(['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe']);

/** The box of a model's answer. */
const boxOf = ({ bbox: [x, y, width, height] }: DetectedObject): FrameBox => ({ x, y, width, height });

/** The kind setup's choice compares on its own, or null for another animal and a thing. */
export function boxedKind(kind: PetKind | null | undefined): BoxedKind | null {
  return kind === 'dog' || kind === 'cat' ? kind : null;
}

/** Whether two boxes share any area. */
export function boxesOverlap(a: FrameBox, b: FrameBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** A box grown by `share` of its size on each side, to whole pixels, kept inside a picture of `width` by `height`. */
export function growBox(box: FrameBox, width: number, height: number, share = PET_BOX_GROWTH): FrameBox {
  const left = Math.max(0, Math.round(box.x - box.width * share));
  const top = Math.max(0, Math.round(box.y - box.height * share));
  const right = Math.min(width, Math.round(box.x + box.width + box.width * share));
  const bottom = Math.min(height, Math.round(box.y + box.height + box.height * share));
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Every whole pixel that the box touches. */
function pixelBounds(box: FrameBox): FrameBox {
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  return {
    x, y,
    width: Math.ceil(box.x + box.width) - x,
    height: Math.ceil(box.y + box.height) - y,
  };
}

/** The parts of `box` outside `hole`: up to four boxes, none when the hole covers it. */
function outside(box: FrameBox, hole: FrameBox): FrameBox[] {
  if (!boxesOverlap(box, hole)) return [box];
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const holeRight = hole.x + hole.width;
  const holeBottom = hole.y + hole.height;
  const top = Math.max(box.y, hole.y);
  const low = Math.min(bottom, holeBottom);
  const parts: FrameBox[] = [
    { x: box.x, y: box.y, width: box.width, height: hole.y - box.y },
    { x: box.x, y: holeBottom, width: box.width, height: bottom - holeBottom },
    { x: box.x, y: top, width: hole.x - box.x, height: low - top },
    { x: holeRight, y: top, width: right - holeRight, height: low - top },
  ];
  return parts.filter((part) => part.width > 0 && part.height > 0);
}

/** The part of `box` inside `within`, in `within`'s own pixels, or null when they share no area. */
function insideOf(box: FrameBox, within: FrameBox): FrameBox | null {
  const left = Math.max(box.x, within.x);
  const top = Math.max(box.y, within.y);
  const right = Math.min(box.x + box.width, within.x + within.width);
  const bottom = Math.min(box.y + box.height, within.y + within.height);
  if (right <= left || bottom <= top) return null;
  return { x: left - within.x, y: top - within.y, width: right - left, height: bottom - top };
}

const people = (objects: DetectedObject[]) =>
  objects.filter((object) => object.class === 'person' && object.score >= PERSON_MIN_SCORE).map(boxOf);

const petsOf = (objects: DetectedObject[], kind: BoxedKind) =>
  objects.filter((object) => object.class === kind && object.score >= PET_MIN_SCORE);

/**
 * What the matcher compares on a frame of `width` by `height` the model gave
 * `objects` for. `kind` is the saved pet's kind, or null for a thing.
 */
export function frameGuide(
  objects: DetectedObject[],
  kind: PetKind | null | undefined,
  width: number,
  height: number
): FrameGuide {
  const boxed = boxedKind(kind);
  return {
    leaveOut: people(objects),
    compareOnly: boxed ? petsOf(objects, boxed).map((object) => growBox(boxOf(object), width, height)) : null,
    kind: boxed,
  };
}

/** What becomes of one of the pet's photos: refused, or kept, cut to `crop` (null: whole) with `mask` hidden. */
export type PhotoPlan =
  | { refused: true }
  | { refused: false; crop: FrameBox | null; mask: FrameBox[] };

/**
 * What becomes of a photo of `width` by `height` the model gave `objects`
 * for. A photo is refused when its only boxes are people, or when a person
 * box covers at least PERSON_PHOTO_SHARE of it and the model boxes no animal
 * (a portrait with a tie or a bag). For a dog or a cat it is cut to the grown
 * box of that kind the model is surest of; with none, or for another animal
 * or a thing, it is kept whole. Every person box inside what is kept is
 * hidden, in the kept part's own pixels, except the pet's own box: a cat in
 * its owner's arms keeps its own pixels.
 */
export function photoPlan(
  objects: DetectedObject[],
  kind: PetKind | null | undefined,
  width: number,
  height: number
): PhotoPlan {
  const persons = people(objects);
  const others = objects.filter((object) => object.class !== 'person' && object.score >= DETECT_MIN_SCORE);
  if (persons.length > 0 && others.length === 0) return { refused: true };
  const animal = others.some((object) => ANIMAL_CLASSES.has(object.class));
  const largest = Math.max(0, ...persons.map((person) => (person.width * person.height) / (width * height)));
  if (!animal && largest >= PERSON_PHOTO_SHARE) return { refused: true };

  const boxed = boxedKind(kind);
  const pet = boxed
    ? petsOf(objects, boxed).reduce<DetectedObject | null>((best, object) => (!best || object.score > best.score ? object : best), null)
    : null;
  const crop = pet ? growBox(boxOf(pet), width, height) : null;
  const kept = crop ?? { x: 0, y: 0, width, height };
  const own = pet ? insideOf(pixelBounds(boxOf(pet)), kept) : null;
  const mask = persons
    .map((person) => insideOf(person, kept))
    .filter((part): part is FrameBox => part !== null)
    .flatMap((part) => (own ? outside(part, own) : [part]));
  return { refused: false, crop, mask };
}

/**
 * The photo's pixels as a plan keeps them: cut to `crop` (the whole photo
 * when null), with every pixel inside `mask` made see-through, which the
 * colour comparison skips.
 */
export function applyPhotoPlan(pixels: ImageData, plan: { crop: FrameBox | null; mask: FrameBox[] }): ImageData {
  const crop = plan.crop ?? { x: 0, y: 0, width: pixels.width, height: pixels.height };
  const data = new Uint8ClampedArray(crop.width * crop.height * 4);
  for (let y = 0; y < crop.height; y++) {
    const from = ((crop.y + y) * pixels.width + crop.x) * 4;
    data.set(pixels.data.subarray(from, from + crop.width * 4), y * crop.width * 4);
  }
  for (const box of plan.mask) {
    const part = pixelBounds(box);
    for (let y = Math.max(0, part.y); y < Math.min(crop.height, part.y + part.height); y++) {
      for (let x = Math.max(0, part.x); x < Math.min(crop.width, part.x + part.width); x++) {
        data[(y * crop.width + x) * 4 + 3] = 0;
      }
    }
  }
  return new ImageData(data, crop.width, crop.height);
}
