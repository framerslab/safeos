/**
 * Lists in words, as a sentence says them in en-GB ("a, b and c"), joined
 * here and never by Intl.ListFormat, which Safari before 14.1 and Chrome
 * before 72 do not have: an old phone opens every page that lists animals.
 */
import fs from 'fs';
import path from 'path';
import { listOf } from '@/lib/list-words';
import { listOf as numbersListOf } from '@/app/how-it-works/numbers';

describe('listOf', () => {
  it('joins one, two and three or more items as en-GB does, with "and" or "or"', () => {
    expect(listOf([])).toBe('');
    expect(listOf(['cat'])).toBe('cat');
    expect(listOf(['cat', 'dog'])).toBe('cat and dog');
    expect(listOf(['cat', 'dog', 'bird'])).toBe('cat, dog and bird');
    expect(listOf([7, 30, 90], 'or')).toBe('7, 30 or 90');
    expect(numbersListOf).toBe(listOf);
  });

  it('is the only list joiner: no source file constructs a ListFormat', () => {
    const root = path.join(__dirname, '..', 'src');
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name) && fs.readFileSync(full, 'utf8').includes('new Intl.ListFormat')) {
          found.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(found).toEqual([]);
  });
});
