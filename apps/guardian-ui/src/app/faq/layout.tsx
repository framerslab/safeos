/**
 * FAQ metadata and structured data
 *
 * The FAQ page is a client component, so its title, description, canonical
 * address and structured data are set here, in the served HTML. The FAQPage
 * data is made from the same records the page shows (./questions), so every
 * marked-up answer is the visible one, its links written as `<a>`; the
 * BreadcrumbList is the trail the page's header shows, Home then FAQ.
 *
 * @module app/faq/layout
 */

import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/page-metadata';
import { SITE_URL } from '@/lib/article-structured-data';
import { FAQ_ITEMS, answerHtml } from './questions';

export const metadata: Metadata = pageMetadata({
  title: 'FAQ: alerts, privacy, offline and the code',
  description:
    'Answers about SafeOS Guardian: motion, sound and the detection model, what leaves your device, offline use, Lost and Found, the optional server and the tests.',
  path: '/faq/',
});

const FAQ_URL = `${SITE_URL}/faq/`;

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'FAQPage',
      '@id': `${FAQ_URL}#faq`,
      url: FAQ_URL,
      inLanguage: 'en',
      mainEntity: FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answerHtml(item, SITE_URL),
        },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'FAQ', item: FAQ_URL },
      ],
    },
  ],
};

export default function FAQLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        // A "<" in an answer's link cannot close the script: it is written as <.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      {children}
    </>
  );
}
