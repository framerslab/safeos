/**
 * A sentence of a use's words
 *
 * Writes the parts of a sentence from lib/use-words: its words, its numbers
 * in tabular figures and its links, a page of this site through the app's
 * links and another site's in the same tab.
 *
 * @module components/uses/Say
 */

import { Fragment } from 'react';
import Link from 'next/link';
import { Num } from '@/components/visitor/Num';
import type { Words } from '@/lib/use-words';

export function Say({ words }: { words: Words }) {
  return (
    <>
      {words.map((part, index) => {
        if (typeof part === 'number') return <Num key={index}>{part}</Num>;
        if (typeof part === 'string') return <Fragment key={index}>{part}</Fragment>;
        if (part.href.startsWith('/')) {
          return (
            <Link key={index} href={part.href}>
              {part.text}
            </Link>
          );
        }
        return (
          <a key={index} href={part.href} translate={part.name ? 'no' : undefined}>
            {part.text}
          </a>
        );
      })}
    </>
  );
}

export default Say;
