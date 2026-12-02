/**
 * Uses
 *
 * What people set SafeOS up for, one card a use, each card's name opening
 * the use's own page. The cards, their names and their setup keys come from
 * the uses registry (lib/uses), as the footer's Uses group and the home
 * page's cards do.
 *
 * @module app/uses/page
 */

import type { Metadata } from 'next';
import { Named } from '@/components/uses/Say';
import { UseCard } from '@/components/uses/UseCard';
import { UseTrail } from '@/components/uses/UseTrail';
import styles from '@/components/uses/uses.module.css';
import { breadcrumbList, jsonLd } from '@/lib/article-structured-data';
import { pageMetadata } from '@/lib/page-metadata';
import { USES_PAGE } from '@/lib/use-words';
import { USES, USES_PATH, USES_TITLE } from '@/lib/uses';

export const metadata: Metadata = pageMetadata({
  title: USES_PAGE.title,
  description: USES_PAGE.description,
  path: USES_PATH,
  image: { url: USES_PAGE.socialCard.src, alt: USES_PAGE.socialCard.alt },
});

const TRAIL = [
  { name: 'Home', path: '/' },
  { name: USES_TITLE, path: USES_PATH },
];

export default function UsesPage() {
  return (
    <main className={`home ${styles.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbList(TRAIL)) }} />
      <section className={`home-part ${styles.first}`} aria-labelledby="uses-title">
        <div className="home-wrap">
          <UseTrail trail={TRAIL} />
          <h1 id="uses-title" className={`home-headline ${styles.h1}`}>
            <Named text={USES_PAGE.h1} />
          </h1>
          <p className={`home-p ${styles.indexLead}`}><Named text={USES_PAGE.lead} /></p>
          <ul className={`home-uses ${styles.cards}`}>
            {USES.map((use) => (
              <UseCard key={use.slug} use={use} level={2} />
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
