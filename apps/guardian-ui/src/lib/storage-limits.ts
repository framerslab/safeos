/**
 * What this browser keeps, and how much
 *
 * The IndexedDB database's name and version and the limits on what the app
 * keeps in it and in local storage. The database module (lib/client-db) and
 * the Wildlife store read them here, and the public pages print them from
 * here: the database module imports browser code a server page cannot load.
 *
 * @module lib/storage-limits
 */

export const DB_NAME = 'safeos-guardian';

/** The database's version: each alert's picture set, in alert_picture. */
export const DB_VERSION = 8;

/** Alerts kept in all. */
export const MAX_CACHED_ALERTS = 500;

/** Motion and sound alerts kept; acknowledged ones leave first, oldest first. */
export const MAX_MONITORING_ALERTS = 100;

/** People's pictures kept. */
export const MAX_INTRUSION_FRAMES = 100;

/** Wildlife's sightings kept, with their pictures, unless the person sets another number. */
export const MAX_WILDLIFE_SIGHTINGS = 100;
