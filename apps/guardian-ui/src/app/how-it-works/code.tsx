/**
 * Links from How it works into the code
 *
 * Every link to a file or to lines of it opens the repository at one commit,
 * the commit whose code the page describes, so the lines a link names stay
 * the lines it opens however master moves on.
 *
 * @module app/how-it-works/code
 */

import type { ReactNode } from 'react';

export const REPOSITORY = 'https://github.com/framerslab/safeos';

/** The commit the page's words and line numbers were read at. */
export const CODE_COMMIT = '017b33bae66de4bd1f47603de741fe6d603a461e';

/** The web app's folder in the repository. */
const APP = 'apps/guardian-ui/';

/**
 * The address of a file, or of lines of it, at the page's commit. `file`
 * starting with "~/" is in the web app's folder; anything else is from the
 * repository's root.
 */
export function codeUrl(file: string, from?: number, to?: number): string {
  const path = file.startsWith('~/') ? APP + file.slice(2) : file;
  const lines = from === undefined ? '' : to === undefined || to === from ? `#L${from}` : `#L${from}-L${to}`;
  return `${REPOSITORY}/blob/${CODE_COMMIT}/${path}${lines}`;
}

/** A file's name in code type, linked to its lines at the page's commit. */
export function Code({ file, from, to, children }: { file: string; from?: number; to?: number; children?: ReactNode }) {
  const name = children ?? file.split('/').pop();
  return (
    <a href={codeUrl(file, from, to)} target="_blank" rel="noopener noreferrer">
      <code>{name}</code>
    </a>
  );
}

/** A link out of the site, opened in a new tab. */
export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
