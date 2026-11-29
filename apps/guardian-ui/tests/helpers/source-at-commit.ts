/**
 * The repository's files as they stand at one commit
 *
 * A page that links lines of a file at a commit is held to those lines at
 * that commit, not to the file in the working tree, which moves on. The
 * commit is read with git; a shallow checkout, as CI makes, fetches a missing
 * commit once, at depth 1.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const REPO = path.resolve(__dirname, '../../../..');

function git(args: string[]): string {
  return execFileSync('git', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const present = new Set<string>();

/** Waits without a timer, since the reads around it are synchronous. */
function pause(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** What git says when another fetch holds the shallow checkout's lock or moved its shallow file. */
const SHALLOW_LOCK = /shallow\.lock|shallow file has changed/;

function ensureCommit(sha: string) {
  if (present.has(sha)) return;
  // Test files run in parallel workers, and two fetches into one shallow
  // checkout collide on its lock: a fetch that fails on the lock looks for
  // the commit again, since the other may have brought it, then waits and
  // tries again. Any other failure, such as a commit the remote lacks, a
  // network or a sign-in error, throws at once with git's words.
  for (let attempt = 1; ; attempt += 1) {
    try {
      git(['cat-file', '-e', `${sha}^{commit}`]);
      break;
    } catch {
      // Not here yet.
    }
    try {
      git(['fetch', '--no-tags', '--depth=1', 'origin', sha]);
      break;
    } catch (error) {
      if (attempt >= 30 || !SHALLOW_LOCK.test(String((error as { stderr?: unknown }).stderr ?? error))) throw error;
      pause(1000);
    }
  }
  present.add(sha);
}

/** 'blob', 'tree' or 'missing': what the path names at the commit. */
export function kindAt(sha: string, file: string): string {
  ensureCommit(sha);
  try {
    return git(['cat-file', '-t', `${sha}:${file}`]).trim();
  } catch {
    return 'missing';
  }
}

const files = new Map<string, string[]>();

/** The file's lines at the commit; line n is entry n - 1. */
export function linesAt(sha: string, file: string): string[] {
  const key = `${sha}:${file}`;
  if (!files.has(key)) {
    ensureCommit(sha);
    const text = git(['show', key]);
    const lines = text.split('\n');
    // A file's last newline ends its last line; it starts none.
    if (lines[lines.length - 1] === '') lines.pop();
    files.set(key, lines);
  }
  return files.get(key) as string[];
}

/** Lines from..to (counted from 1, both included) of the file at the commit. */
export function citedLines(sha: string, file: string, from: number, to: number): string {
  return linesAt(sha, file).slice(from - 1, to).join('\n');
}

export interface SourceLink {
  href: string;
  mode: 'blob' | 'tree';
  sha: string;
  file: string;
  from?: number;
  to?: number;
}

/** A link into this repository, `.../blob/<commit>/<path>#L<from>-L<to>`, read into its parts. */
export function parseSourceLink(href: string): SourceLink | null {
  // The repository's root at a commit, `.../tree/<commit>`, has an empty path.
  const found = /^https:\/\/github\.com\/framerslab\/safeos\/(blob|tree)\/([^/#?]+)(?:\/([^#?]*))?(?:#L(\d+)(?:-L(\d+))?)?$/.exec(href);
  if (!found) return null;
  const from = found[4] ? Number(found[4]) : undefined;
  return {
    href,
    mode: found[1] as 'blob' | 'tree',
    sha: found[2],
    file: decodeURIComponent(found[3] ?? '').replace(/\/$/, ''),
    from,
    to: found[5] ? Number(found[5]) : from,
  };
}
