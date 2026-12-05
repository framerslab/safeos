/**
 * A use's card
 *
 * On the home page's "What people set it up for" and on /uses/: the use's
 * name as the link to its page, with its line drawing before it, the card's
 * sentences, the not-medical line on the nap's card, and the outlined key
 * that opens the dashboard with the use's way. Every word but the key's comes from
 * the uses registry and lib/use-words.
 *
 * @module components/uses/UseCard
 */

import Link from 'next/link';
import { NotAMedicalDevice } from '@/components/NotAMedicalDevice';
import { UseStartLink } from '@/components/home/UseStartLink';
import { USE_WORDS } from '@/lib/use-words';
import type { Use } from '@/lib/uses';
import { Say } from './Say';
import { UseGlyph } from './UseGlyph';
import styles from './uses.module.css';

interface UseCardProps {
  use: Use;
  /** h3 under the home page's part heading, h2 on /uses/. */
  level?: 2 | 3;
  /** Keeps the use's slug as the heading's id, so an old address to the home card still lands on it. */
  anchor?: boolean;
}

export function UseCard({ use, level = 3, anchor = false }: UseCardProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const words = USE_WORDS[use.slug];
  return (
    <li className="home-use">
      <Heading id={anchor ? use.slug : undefined} className="home-h3">
        <span aria-hidden="true">
          <UseGlyph kind={use.glyph} />
        </span>
        <Link href={use.path} className={styles.name}>
          {use.name}
        </Link>
      </Heading>
      {words.card.map((sentence, index) => (
        <p key={index} className="home-p">
          <Say words={sentence} />
        </p>
      ))}
      {words.medical && <NotAMedicalDevice className="home-use__medical" />}
      <UseStartLink use={use} />
    </li>
  );
}

export default UseCard;
