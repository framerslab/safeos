/**
 * Every word the alert pictures show, as constants and builders.
 *
 * A time is written the way the device writes times (hours, minutes and
 * seconds in its own format), so a card, its pictures' names and the
 * screen reader's line all say the same moment.
 *
 * @module lib/alert-pictures/words
 */

import type { AlertKind } from './rules';

type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';

const KIND_WORDS: Record<AlertKind, string> = {
  motion: 'Motion',
  sound: 'Sound',
  'picture-change': 'Picture change',
  sighting: 'Lost and Found',
};

const LEVEL_WORDS: Record<Severity, string> = {
  info: 'Info',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

/** "Motion", "Sound" or "Picture change". */
export const kindWords = (kind: AlertKind): string => KIND_WORDS[kind];

/** "Low", "Medium", "High" or "Critical". */
export const levelWords = (severity: Severity): string => LEVEL_WORDS[severity] ?? LEVEL_WORDS.low;

let clock: Intl.DateTimeFormat | null = null;

/** The time of day with its seconds, in the device's own format: "9:42:40 PM". */
export function timeWords(at: number | Date): string {
  clock ??= new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
  return clock.format(at);
}

export const peopleWords = (count: number): string => count === 1 ? 'person' : 'people';
export const peopleInView = (count: number): string => `${count} ${peopleWords(count)} in view`;
export const moreThanWatchAllows = 'More than this watch allows.';
export const peopleAtTime = (count: number, at: number): string => `${peopleInView(count)} at ${timeWords(at)}`;
export const animalAtTime = (name: string, at: number): string => `${name} in view at ${timeWords(at)}`;

/** "Motion at 9:42:40 PM". */
export const kindAtTime = (kind: AlertKind, at: number | Date): string => `${kindWords(kind)} at ${timeWords(at)}`;

/** The live picture's plate: "Motion here at 9:42:40 PM". */
export const plateLine = (kind: AlertKind, at: number | Date): string => `${kindWords(kind)} here at ${timeWords(at)}`;

let calendar: Intl.DateTimeFormat | null = null;

/** The day, in the device's own format: "Nov 18, 2026". */
export function dateWords(at: number | Date): string {
  calendar ??= new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  return calendar.format(at);
}

/** The day and the time of day: "Nov 18, 2026 at 9:42:40 PM". */
export const dateAtTime = (at: number | Date): string => `${dateWords(at)} at ${timeWords(at)}`;

/** True when `at` falls on the device's own day of `now`. */
export function isSameDay(at: number | Date, now: number | Date = Date.now()): boolean {
  const [a, b] = [new Date(at), new Date(now)];
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "in Doorway", where zones are set. */
export const inZone = (zone: string): string => `in ${zone}`;

/** The picture of the moment's text equivalent; a Sound alert's picture and a picture with no box carry no box sentence. */
export const pictureName = (boxed: boolean, at: number | Date): string =>
  boxed ? `What the camera saw at ${timeWords(at)}. A box marks what changed.` : `What the camera saw at ${timeWords(at)}.`;

/** The close-up's text equivalent. */
export const closeUpName = (at: number | Date): string => `Close-up of the boxed part at ${timeWords(at)}`;

export const CLOSE_UP = 'Close-up';
export const SOUND_LINE = 'What the camera saw when the sound came.';
export const PICTURE_CHANGE_LINE = 'Light or a shadow can set off a Picture change alert.';
export const DARK_LINE = 'This picture is too dark to show much. With a night light in the room, the camera shows more.';
export const NO_PICTURE = 'No picture was kept for this alert.';
export const DELETED_BY_PERSON = 'You deleted its picture.';
export const UNREADABLE = 'This picture could not be read on this device.';
export const SAVE_FAILED = 'This picture could not be saved on this device. It shows here until you reload.';

/** "Its picture was deleted after 3 days." */
export const deletedAfter = (days: number): string =>
  `Its picture was deleted after ${days === 1 ? '1 day' : `${days} days`}.`;

/** The polite status for a new alert: "New alert: Motion, Low, at 9:42:40 PM." */
export const announceAlert = (kind: AlertKind, severity: Severity, at: number | Date): string =>
  `New alert: ${kindWords(kind)}, ${levelWords(severity)}, at ${timeWords(at)}.`;

// =============================================================================
// The picture, opened
// =============================================================================

export const OPEN_PICTURE = 'Open picture';

/** The key's name: "Open picture: Motion, 9:42:40 PM"; in History, with the day: "Open picture: Motion, Nov 18, 2026, 9:42:40 PM". */
export const openPictureName = (kind: AlertKind, at: number | Date, withDate = false): string =>
  `${OPEN_PICTURE}: ${kindWords(kind)}, ${withDate ? `${dateWords(at)}, ` : ''}${timeWords(at)}`;

/** The opened picture's title: "Motion at 9:42:40 PM" today, "Motion, Nov 18, 2026 at 9:42:40 PM" for an earlier day. */
export const openedTitle = (kind: AlertKind, at: number | Date, now: number | Date = Date.now()): string =>
  isSameDay(at, now) ? kindAtTime(kind, at) : `${kindWords(kind)}, ${dateAtTime(at)}`;

export const CLOSE = 'Close';
export const SHOW_THE_BOX = 'Show the box';
export const BRIGHTEN = 'Brighten the picture';
export const BRIGHTENED_VIEW = 'Brightened view';
export const SAVE_PICTURE = 'Save picture';
export const DELETE_PICTURE = 'Delete picture';
export const DELETE_PICTURE_QUESTION = 'Delete this picture? The alert’s words stay. This cannot be undone.';
export const KEEP_IT = 'Keep it';
export const LOADING_PICTURE = 'Loading the picture…';
export const UNREADABLE_DELETE = 'This picture could not be read on this device. Delete it to clear it; the alert’s words stay.';
export const PICTURE_DELETE_FAILED = 'The picture could not be deleted. Press Delete picture to try again.';

// =============================================================================
// A Lost and Found sighting
// =============================================================================

/** "Miso’s": the pet's name as its owner's. */
export const possessive = (name: string): string => `${name}’s`;

/**
 * "Could this be Miso?", and for a dog or a cat whose own box was compared,
 * "A cat came into view. Could this be Miso?"
 */
export const sightingQuestion = (name: string, kind?: 'dog' | 'cat' | null): string =>
  kind ? `A ${kind} came into view. Could this be ${name}?` : `Could this be ${name}?`;

/** The two lines under a sighting's question. */
export const sightingLines = (name: string): [string, string] => [
  `Colours and shape like ${possessive(name)} photos.`,
  'Compare the two pictures. It can be another animal that looks alike.',
];

/** The live picture's plate for a sighting: "Colours like Miso’s". */
export const sightingPlate = (name: string): string => `Colours like ${possessive(name)}`;

/** The pet's saved photo's text equivalent: "Miso’s saved photo". */
export const savedPhotoName = (name: string): string => `${possessive(name)} saved photo`;

/** "Colours and shape like Miso’s photos, 9:42:40 PM." */
export const sightingNotificationBody = (name: string, at: number | Date): string =>
  `Colours and shape like ${possessive(name)} photos, ${timeWords(at)}.`;

/** The polite status for a sighting: "Could this be Miso? Colours and shape like Miso’s photos, at 9:42:40 PM." */
export const announceSighting = (name: string, at: number | Date): string =>
  `${sightingQuestion(name)} Colours and shape like ${possessive(name)} photos, at ${timeWords(at)}.`;

/** A sighting's Open picture key: "Open picture: Could this be Miso? 9:42:40 PM"; in History, with the day. */
export const openSightingName = (name: string, at: number | Date, withDate = false): string =>
  `${OPEN_PICTURE}: ${sightingQuestion(name)} ${withDate ? `${dateWords(at)}, ` : ''}${timeWords(at)}`;

export const OPEN_IN_HISTORY = 'Open in History';

// =============================================================================
// The notification's words, and its picture's switch on Settings, Notifications
// =============================================================================

/** "Motion alert", "Sound alert" or "Picture change alert". */
export const notificationTitle = (kind: AlertKind): string => `${kindWords(kind)} alert`;

/** "Low, 9:42:40 PM." */
export const notificationBody = (severity: Severity, at: number | Date): string => `${levelWords(severity)}, ${timeWords(at)}.`;

export const NOTIFICATION_PICTURE_SWITCH = 'Show the picture in alert notifications';
export const LOCK_SCREEN_LINE = 'The picture shows in the notification, and on some phones on the lock screen, to anyone who can see this device. The phone’s own settings decide what a locked screen shows.';
export const THIS_DEVICE_LINE = 'A notification shows on this device, the one that watches.';
export const WORDS_ALONE_LINE = 'This browser shows a notification’s words alone.';
export const ALLOW_NOTIFICATIONS = 'Allow notifications';
export const BLOCKED_LINE = 'To allow them, open the site settings from the address bar and set Notifications to Allow.';

// =============================================================================
// Keep alert pictures: the group, the notice and the alert list's line
// =============================================================================

export const GROUP_NAME = 'Alert pictures';
export const KEEP_SWITCH = 'Keep alert pictures';
export const KEEP_OFF_LINE = 'Off. Nothing is saved, and an alert’s picture on the monitor shows until you reload.';
export const DELETE_AFTER = 'Delete pictures after';
export const DELETE_AFTER_LINE = 'The alert’s words stay in History after its picture is deleted.';
export const UNTIL_I_DELETE = 'Until I delete them';

/** "1 day", "3 days", "7 days" or "30 days"; "Until I delete them" for no age. */
export const afterWords = (days: number | null): string =>
  days === null ? UNTIL_I_DELETE : days === 1 ? '1 day' : `${days} days`;

/** "3 pictures kept on this device", "1 picture kept on this device" or "No pictures kept on this device". */
export const keptWords = (count: number): string =>
  count === 0 ? 'No pictures kept on this device' : count === 1 ? '1 picture kept on this device' : `${count} pictures kept on this device`;

/** "The watch keeps its newest 100 alerts. A picture is deleted with its alert." */
export const limitLine = (limit: number): string =>
  `The watch keeps its newest ${limit} alerts. A picture is deleted with its alert.`;

/** The key that deletes every alert picture, with the count: "Delete all 37 alert pictures" or "Delete 1 alert picture". */
export const deleteAllKey = (count: number): string =>
  count === 1 ? 'Delete 1 alert picture' : `Delete all ${count} alert pictures`;
/** Its question, which says the alerts' words stay and that it cannot be undone. */
export const deleteAllPicturesQuestion = (count: number): string =>
  count === 1
    ? 'Delete 1 alert picture from this device? The alert’s words stay. This cannot be undone.'
    : `Delete all ${count} alert pictures from this device? The alerts’ words stay. This cannot be undone.`;
/** The question's deleting key: "Delete 37 pictures" or "Delete 1 picture". */
export const deletePicturesKey = (count: number): string => (count === 1 ? 'Delete 1 picture' : `Delete ${count} pictures`);
export const deletedPictures = (count: number): string =>
  count === 1 ? 'Deleted 1 alert picture.' : `Deleted ${count} alert pictures.`;
export const deleteAllFailed = (count: number): string =>
  `The pictures could not be deleted. Press ${deleteAllKey(count)} to try again.`;
export const COUNT_FAILED = 'The alert pictures could not be counted. Reload this page to try again.';

export const DELETE_ALL = 'Delete all pictures';
export const KEEP_THEM = 'Keep them';
/** "Delete all 3 alert pictures from this device? The alerts’ words stay." */
export const deleteAllQuestion = (count: number): string =>
  `Delete all ${count} alert pictures from this device? The alerts’ words stay.`;
export const DELETE_FAILED = 'The pictures could not be deleted. Press Delete all pictures to try again.';

export const KEEPS_LINE = 'Each alert keeps the camera’s picture of the moment, a box round what changed and a close-up. A Sound alert keeps the picture alone.';
export const STAY_LINE = 'Alert pictures stay on this device. Anyone who can open SafeOS in this browser can see them.';
export const ASK_LINE = 'Ask before you watch or listen to another adult or the people you live with. Laws on recording sound differ by place.';
export const STREET_LINE = 'If the camera sees a street, a shared path or a neighbour’s home, the law where you live may treat its pictures as more than a private matter. Point it at your own property where you can, put up a sign, keep pictures only as long as you need them, and give someone their picture or delete it if they ask.';
export const ICO_LINK = 'Home CCTV guidance from the ICO, the UK’s regulator';
export const ICO_URL = 'https://ico.org.uk/for-the-public/home-cctv-systems/';
export const ICO_OFFLINE = 'Opens ico.org.uk';
export const PRIVATE_WINDOW_LINE = 'In a private window the browser usually deletes kept pictures when the window closes.';

export const NOTICE_TITLE = 'Each alert keeps a picture';
export const START_WATCHING = 'Start watching';
export const GO_BACK = 'Go back';

export const RAN_OUT_LINE = 'This device ran out of room for pictures. The oldest were deleted to keep the newest.';
export const OUT_OF_ROOM_LINE = 'This device is out of room, so new alert pictures are not kept. Free space on the device to keep them.';
export const WINDOW_LINE = 'This window keeps no pictures. To keep them, open SafeOS in a normal browser window.';
export const NOT_KEPT_LINE = 'This picture is not kept. It goes when you reload or close the page.';
