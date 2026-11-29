/**
 * The words of the People and Lost and Found galleries' deletes
 *
 * Each says what goes and how many, and that it cannot be undone, before it
 * runs; the singular stands for one.
 *
 * @module lib/gallery-delete-words
 */

const pictures = (count: number): string => (count === 1 ? '1 picture' : `${count} pictures`);

/** "Delete all 12 pictures" or "Delete 1 picture". */
export const deleteAllPicturesKey = (count: number): string => (count === 1 ? 'Delete 1 picture' : `Delete all ${count} pictures`);
/** "Delete 3 pictures" or "Delete 1 picture". */
export const deleteSomePicturesKey = (count: number): string => `Delete ${pictures(count)}`;
export const deletingPictures = (count: number): string => `Deleting ${pictures(count)}…`;
export const deletedPicturesWords = (count: number): string => `Deleted ${pictures(count)}.`;

export const peopleDeleteAllQuestion = (count: number): string =>
  count === 1
    ? 'Delete 1 People picture from this device? This cannot be undone.'
    : `Delete all ${count} People pictures from this device? This cannot be undone.`;
export const savedDeleteAllQuestion = (count: number, filtered: boolean): string =>
  count === 1
    ? `Delete 1 saved picture from this device${filtered ? ', including one this filter hides' : ''}? Sightings keep their words in History. This cannot be undone.`
    : `Delete all ${count} saved pictures from this device${filtered ? ', including those this filter hides' : ''}? Sightings keep their words in History. This cannot be undone.`;
export const deleteSelectedPicturesQuestion = (count: number): string => `Delete ${pictures(count)}? This cannot be undone.`;

export const allRefused = (kept: number): string =>
  kept === 1
    ? '1 picture could not be deleted. Press Delete 1 picture to try again.'
    : `${kept} pictures could not be deleted. Press Delete all ${kept} pictures to try again.`;
export const selectionRefused = (kept: number): string =>
  `${pictures(kept)} could not be deleted. ${kept === 1 ? 'It stays' : 'They stay'} ticked. Press Delete ${pictures(kept)} to try again.`;

// One picture, in its viewer
export const DELETE_THIS_PICTURE = 'Delete picture';
export const PICTURE_ALONE_QUESTION = 'Delete this picture? This cannot be undone.';
export const PICTURE_WITH_WORDS_QUESTION = 'Delete this picture? The alert’s words stay. This cannot be undone.';
export const PICTURE_REFUSED = 'The picture could not be deleted. Press Delete picture to try again.';
export const tickPictureName = (time: string): string => `Select the picture from ${time}`;
/** The key over a picture in a gallery that opens it, from the keyboard. */
export const openPictureName = (time: string): string => `Open the picture from ${time}`;
export const READ_FAILED = 'The saved pictures could not be read on this device.';
export const TRY_AGAIN = 'Try again';
