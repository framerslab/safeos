/**
 * Guides
 *
 * The index of the guides: every guide in the guides registry (lib/guides),
 * in its group, each card's name opening the guide's own page. A guide is
 * never a part of this page: the index lists and links, and the guide's own
 * address holds its words.
 *
 * @module app/guides/page
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { NotAMedicalDevice } from '@/components/NotAMedicalDevice';
import guideStyles from '@/components/guides/guides.module.css';
import { Named } from '@/components/uses/Say';
import { UseTrail } from '@/components/uses/UseTrail';
import styles from '@/components/uses/uses.module.css';
import { ContactLine } from '@/components/visitor/ContactLine';
import { SITE_URL, jsonLd } from '@/lib/article-structured-data';
import { GUIDES, GUIDES_PAGE, GUIDES_PATH, GUIDES_TITLE, GUIDE_GROUPS } from '@/lib/guides';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: GUIDES_PAGE.title,
  description: GUIDES_PAGE.description,
  path: GUIDES_PATH,
});

/** A card whose words name a baby carries the not-medical line under them. */
const NAMES_A_BABY = /\bbab(y|ies)\b/i;

const TRAIL = [
  { name: 'Home', path: '/' },
  { name: GUIDES_TITLE, path: GUIDES_PATH },
];

/** The trail, and the guides as a list a parser reads: each with its own address. */
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'BreadcrumbList',
      itemListElement: TRAIL.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: `${SITE_URL}${crumb.path}`,
      })),
    },
    {
      '@type': 'ItemList',
      '@id': `${SITE_URL}${GUIDES_PATH}#guides`,
      name: GUIDES_PAGE.h1,
      numberOfItems: GUIDES.length,
      itemListElement: GUIDES.map((guide, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: guide.name,
        url: `${SITE_URL}${guide.path}`,
      })),
    },
  ],
};

export default function GuidesPage() {
  return (
    <main className={`home ${styles.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      <section className={`home-part ${styles.first}`} aria-labelledby="guides-title">
        <div className="home-wrap">
          <UseTrail trail={TRAIL} />
          <h1 id="guides-title" className={`home-headline ${styles.h1}`}>
            <Named text={GUIDES_PAGE.h1} />
          </h1>
          <p className={`home-p ${styles.indexLead}`}><Named text={GUIDES_PAGE.lead} /></p>
          {GUIDE_GROUPS.map((group) => (
            <div key={group} className={guideStyles.group}>
              <h2 className="home-h2">{group}</h2>
              <ul className={guideStyles.cards}>
                {GUIDES.filter((guide) => guide.group === group).map((guide) => (
                  <li key={guide.slug} className={guideStyles.card} data-guide={guide.slug}>
                    <h3 className="home-h3">
                      <Link href={guide.path} className={guideStyles.name}>
                        {guide.name}
                      </Link>
                    </h3>
                    <p className="home-p">
                      <Named text={guide.summary} />
                    </p>
                    {NAMES_A_BABY.test(`${guide.name} ${guide.summary}`) && <NotAMedicalDevice className="home-use__medical" />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className={`home-part ${guideStyles.contact}`} aria-label="Contact">
        <div className="home-wrap">
          <ContactLine ask="Is the guide you need missing?" />
        </div>
      </section>
    </main>
  );
}
