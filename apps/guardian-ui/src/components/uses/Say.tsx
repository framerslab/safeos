/**
 * A sentence of a use's words
 *
 * Writes the parts of a sentence from lib/use-words or lib/guides: its words,
 * its numbers in tabular figures and its links, a page of this site through
 * the app's links and another site's in the same tab. The name SafeOS stays
 * as it is in a translated page, in a link's words too.
 *
 * @module components/uses/Say
 */

import { Fragment } from 'react';
import Link from 'next/link';
import { Num } from '@/components/visitor/Num';
import type { Words } from '@/lib/use-words';

/** Words with each "SafeOS" kept as it is in a translated page. */
export function Named({ text }: { text: string }) {
  return (
    <>
      {text.split(/(SafeOS)/).map((part, index) =>
        index % 2 ? <span key={index} translate="no">{part}</span> : <Fragment key={index}>{part}</Fragment>
      )}
    </>
  );
}

export function Say({ words }: { words: Words }) {
  return (
    <>
      {words.map((part, index) => {
        if (typeof part === 'number') return <Num key={index}>{part}</Num>;
        if (typeof part === 'string') return <Named key={index} text={part} />;
        if (part.href.startsWith('/')) {
          return (
            <Link key={index} href={part.href}>
              <Named text={part.text} />
            </Link>
          );
        }
        return (
          <a key={index} href={part.href} translate={part.name ? 'no' : undefined}>
            <Named text={part.text} />
          </a>
        );
      })}
    </>
  );
}

export default Say;
