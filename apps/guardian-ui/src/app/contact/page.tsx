/**
 * Contact
 *
 * How to reach the people who build SafeOS: the team's address as a mailto
 * link, what happens to a message, what to put in one, and GitHub issues for
 * a bug report in the open. The page is in the use pages' look
 * (components/uses/uses.module.css).
 *
 * @module app/contact/page
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import guideStyles from '@/components/guides/guides.module.css';
import { UseTrail } from '@/components/uses/UseTrail';
import styles from '@/components/uses/uses.module.css';
import { APP_ID, ORGANIZATION, ORGANIZATION_ID, SITE_URL, jsonLd } from '@/lib/article-structured-data';
import { CONTACT_EMAIL, CONTACT_PATH, CONTACT_PROMISE, CONTACT_TITLE, ISSUES_URL } from '@/lib/contact';
import { GUIDES_PATH } from '@/lib/guide-paths';
import { pageMetadata } from '@/lib/page-metadata';

const TITLE = 'Contact SafeOS Guardian: setup help, feedback and bug reports';
const DESCRIPTION =
  'Write to team@frame.dev with a setup question, feedback or a bug in SafeOS Guardian. We read and answer every message. What to include, and GitHub issues.';
const H1 = 'Contact the SafeOS team';
const SECURITY_POLICY = 'https://github.com/framerslab/safeos/blob/master/SECURITY.md';

export const metadata: Metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: CONTACT_PATH });

const TRAIL = [
  { name: 'Home', path: '/' },
  { name: CONTACT_TITLE, path: CONTACT_PATH },
];

const PAGE_URL = `${SITE_URL}${CONTACT_PATH}`;

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'ContactPage',
      '@id': `${PAGE_URL}#contact`,
      url: PAGE_URL,
      name: H1,
      description: DESCRIPTION,
      inLanguage: 'en',
      about: { '@id': APP_ID },
      mainEntity: { '@id': ORGANIZATION_ID },
    },
    {
      ...ORGANIZATION,
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: CONTACT_EMAIL,
        url: PAGE_URL,
        availableLanguage: 'en',
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: TRAIL.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: `${SITE_URL}${crumb.path}`,
      })),
    },
  ],
};

/** What helps us answer in one message. */
const INCLUDE = [
  'The device: its make and model, or “an old Android phone” if you do not know.',
  'The browser and, if you can find it, its version.',
  'What you pressed, what you saw and what you expected.',
  'A screenshot, if you can take one. It may show your camera’s picture, so crop out anything you would not send.',
];

export default function ContactPage() {
  return (
    <main className={`home ${styles.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />

      <section className={`home-part ${styles.first}`} aria-labelledby="contact-title">
        <div className={`home-wrap ${guideStyles.plain}`}>
          <UseTrail trail={TRAIL} />
          <h1 id="contact-title" className={`home-headline ${styles.h1}`}>
            Contact the <span translate="no">SafeOS</span> team
          </h1>
          <p className={`home-p ${styles.lead}`} data-contact-line>
            Write to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} translate="no">
              {CONTACT_EMAIL}
            </a>{' '}
            with a question about setup, a guide that is wrong, feedback or a request. {CONTACT_PROMISE}
          </p>
          <div className={styles.key}>
            <a href={`mailto:${CONTACT_EMAIL}`} className="key key--solid key--start">
              <span>
                Email <span translate="no">{CONTACT_EMAIL}</span>
              </span>
            </a>
          </div>
        </div>
      </section>

      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>

      <section className="home-part" aria-label="Writing to us">
        <div className={`home-wrap ${styles.howGrid}`}>
          <div className={styles.steps}>
            <div className={guideStyles.part}>
              <h2 id="what-to-include" className="home-h2">
                What to put in a message
              </h2>
              <p className="home-p">Four things let us answer in one message.</p>
              <ul>
                {INCLUDE.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>

            <div className={guideStyles.part}>
              <h2 id="bug-reports" className="home-h2">
                Report a bug on GitHub
              </h2>
              <p className="home-p">
                A bug report or a request can also go to <a href={ISSUES_URL}>GitHub issues</a>, where other people can
                find it and add to it. An issue is public, so leave out anything private.
              </p>
            </div>

            <div className={guideStyles.part}>
              <h2 id="before-you-write" className="home-h2">
                Before you write
              </h2>
              <p className="home-p">
                <Link href={GUIDES_PATH}>The guides</Link> walk through setup and each way to watch,{' '}
                <Link href="/faq/">the FAQ</Link> answers the common questions, and{' '}
                <Link href="/help/#camera">Help</Link> has the fixes for a camera or a notification that does not
                work.
              </p>
            </div>
          </div>

          <div className={styles.limits}>
            <h2 id="who-answers" className="home-h2">
              Who answers
            </h2>
            <ul>
              <li>
                Frame (Framers Lab, Inc.) builds <span translate="no">SafeOS</span>, and its team reads this address.{' '}
                <Link href="/about/">
                  About <span translate="no">SafeOS</span>
                </Link>{' '}
                says who we are.
              </li>
              <li>safeos.sh runs no server of ours, so we cannot look at your camera, your alerts or your pictures. Tell us what you saw.</li>
              <li>This address is not for emergencies. In an emergency, call your local emergency number.</li>
              <li>
                For a security problem, follow <a href={SECURITY_POLICY}>the security policy</a>.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
