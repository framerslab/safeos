/**
 * The UTC day a set of files last changed in a repository's history, as the
 * sitemap test reads it for the use and home pages.
 */

import { execFileSync } from 'child_process';

export function lastCommitDay(cwd: string, files: string[]): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }).trim();
  return git('log', '-1', '--format=%cd', '--date=format-local:%Y-%m-%d', '--', ...files);
}
