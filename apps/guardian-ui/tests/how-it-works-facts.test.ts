/**
 * How it works prints the server's numbers from the facts file
 *
 * The optional server is a separate program at the repository's root, which
 * the web app does not import. Its numbers that /how-it-works/ prints (how
 * long it keeps a frame, the levels that queue one, the largest frame, the
 * frames a minute, the analyses at once, the alerts' cooldown) are kept in
 * src/lib/facts.json, each with the file and the pattern it comes from. This
 * test reads each of those files and fails when the server's number and the
 * facts file's disagree, so the page never prints a number the server no
 * longer uses.
 */

import fs from 'fs';
import path from 'path';
import facts from '../src/lib/facts.json';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

describe('the facts file agrees with the server it describes', () => {
  const entries = Object.entries(facts.server) as [string, { value: number; source: string; pattern: string }][];

  it('names at least the server numbers the page prints', () => {
    expect(entries.map(([name]) => name).sort()).toEqual(
      ['analysesAtOnce', 'bufferMinutes', 'deliveryCooldownMinutes', 'frameMaxMiB', 'frameMaxPixels', 'framesPerMinute', 'queueMotion', 'queueSound'],
    );
  });

  it.each(entries)('%s is the number in its source file', (_name, fact) => {
    const source = fs.readFileSync(path.join(REPO_ROOT, fact.source), 'utf8');
    const found = source.match(new RegExp(fact.pattern));
    expect(found?.[1]).toBeDefined();
    expect(Number(found![1].replace(/_/g, ''))).toBe(fact.value);
  });

  it('gives every Measure figure its run, its commit and its date', () => {
    expect(facts.measure.run).toMatch(/^https:\/\/github\.com\/framerslab\/safeos\/actions\/runs\/\d+$/);
    expect(facts.measure.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(facts.measure.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(facts.measure.classes.length).toBeGreaterThan(0);
  });
});
