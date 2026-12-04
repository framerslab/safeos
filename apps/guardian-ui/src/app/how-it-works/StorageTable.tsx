/**
 * How it works: where things are kept
 *
 * What the app keeps in this browser, where, for how long and how to remove
 * it, as one table. The stores and their limits are read from the modules
 * the app keeps them with (lib/storage-limits, lib/detection-model-facts,
 * lib/alert-pictures/rules); the split between localStorage and IndexedDB is
 * the privacy page's, which says the same.
 *
 * @module app/how-it-works/StorageTable
 */

import Link from 'next/link';
import { N, listOf } from './numbers';

interface Kept {
  what: string;
  where: string;
  howLong: string;
}

const ROWS: Kept[] = [
  {
    what: 'The app’s own files: every page, script, style and font of the build',
    where: 'Cache Storage, one cache for each build',
    howLong: 'Until the next build takes over; the build before it stays for pages still open',
  },
  {
    what: `The detection model, ${N.modelMb} MB, after you agree to it`,
    where: `Cache Storage, ${N.modelCache}`,
    howLong: 'Kept through app updates',
  },
  {
    what: 'Alerts and their pictures, Lost and Found’s sightings, People’s pictures',
    where: `IndexedDB, the database ${N.dbName}`,
    howLong: `Pictures ${N.keepDays} days unless you choose ${listOf(N.keepChoices, 'or')} days or to keep them`,
  },
  {
    what: 'People’s alerts; your pets and their photos',
    where: 'IndexedDB and localStorage',
    howLong: `People keeps ${N.maxPeoplePictures} alerts; pets until you remove them`,
  },
  {
    what: 'Your settings, the Animals page’s visits with their pictures, your yes to the model download',
    where: 'localStorage',
    howLong: `The Animals page keeps ${N.maxWildlife} visits, their pictures as long as alert pictures; the rest until you change them`,
  },
  {
    what: 'An alert sound you added',
    where: 'IndexedDB, a database of its own',
    howLong: 'Until you remove it',
  },
];

const PARTS = ['Where', 'How long'] as const;

export function StorageTable() {
  return (
    <div
      role="region"
      aria-label="What this browser keeps"
      tabIndex={0}
      className="my-6 overflow-x-auto rounded-xl border border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      <table role="table" className="block w-full text-left type-word text-slate-200 sm:table sm:table-fixed">
        <caption className="sr-only">What this browser keeps, where and for how long</caption>
        <thead role="rowgroup" className="sr-only bg-slate-800/60 text-white sm:not-sr-only sm:table-header-group">
          <tr role="row">
            <th role="columnheader" scope="col" className="p-3 type-label">What</th>
            {PARTS.map((part) => (
              <th key={part} role="columnheader" scope="col" className="p-3 type-label">{part}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block sm:table-row-group">
          {ROWS.map((row) => (
            <tr key={row.what} role="row" className="block border-t border-white/10 py-2 align-top first:border-t-0 sm:table-row sm:py-0 sm:first:border-t">
              <th role="rowheader" scope="row" className="block px-3 py-1 type-label text-white sm:table-cell sm:p-3">
                {row.what}
              </th>
              {[row.where, row.howLong].map((words, index) => (
                <td key={PARTS[index]} role="cell" className="block px-3 py-1 sm:table-cell sm:p-3">
                  <span aria-hidden="true" className="block type-label text-slate-300 sm:hidden">
                    {PARTS[index]}
                  </span>
                  {words}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-3 text-slate-200 border-t border-white/10">
        Every row goes with <Link href="/settings/data/">Clear all data on this device</Link> on Settings, Data, or
        when the browser deletes the site’s storage.
      </p>
    </div>
  );
}
