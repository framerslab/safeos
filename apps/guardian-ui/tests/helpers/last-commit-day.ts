/**
 * The UTC day a set of files last changed in a repository's history, as the
 * sitemap test reads it for the use and home pages: the author day of the
 * last commit that changed them, merge commits left out. A merge or a rebase
 * on a later day keeps the day the change was written; a squash merge makes
 * a new commit on its own day, so pull requests here merge with a merge
 * commit.
 */

import { execFileSync } from 'child_process';

export function lastCommitDay(cwd: string, files: string[]): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }).trim();
  return git('log', '-1', '--no-merges', '--format=%ad', '--date=format-local:%Y-%m-%d', '--', ...files);
}
