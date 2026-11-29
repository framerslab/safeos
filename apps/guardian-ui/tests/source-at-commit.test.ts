/**
 * A commit the remote lacks fails at once
 *
 * The cited-lines helper waits and tries again only when another test file's
 * fetch holds the shallow checkout's lock. Any other failed fetch, here a
 * commit the remote does not hold, throws on the first try with git's own
 * words, not after thirty tries and half a minute.
 */
import { kindAt } from './helpers/source-at-commit';

const ABSENT = '0123456789abcdef0123456789abcdef01234567';

it('throws on the first failed fetch of a commit the remote does not hold', () => {
  const started = Date.now();
  expect(() => kindAt(ABSENT, 'README.md')).toThrow();
  expect(Date.now() - started).toBeLessThan(10_000);
}, 120_000);
