/**
 * A use's page
 *
 * One page for each use in the uses registry (lib/uses), built when the site
 * is built: what SafeOS does for that person and where the alert sounds,
 * first under the h1, with its main limit under it; the app's own screen at
 * work (a recorded run, or a capture of the page); how to set it up, under a
 * heading in the words people search; what it cannot do; that use's
 * questions; links to read more; and the use's start call, which opens the dashboard with its way, with How
 * it works beside it on one row at its top and in its closing band. A shared link
 * shows the use's own card. The words are lib/use-words'; the pages are in
 * the home page's look.
 *
 * @module app/uses/[slug]/page
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAMedicalDevice } from '@/components/NotAMedicalDevice';
import { UseStartLink } from '@/components/home/UseStartLink';
import { Named, Say } from '@/components/uses/Say';
import { UseRun } from '@/components/uses/UseRun';
import { UseTrail } from '@/components/uses/UseTrail';
import styles from '@/components/uses/uses.module.css';
import { breadcrumbList, jsonLd } from '@/lib/article-structured-data';
import type { HomeRunManifest } from '@/lib/home-runs';
import { pageMetadata } from '@/lib/page-metadata';
import { CLOSING_LINE, CLOSING_TITLE, OUTSIDE_LINES, OUTSIDE_TITLE, USE_WORDS } from '@/lib/use-words';
import { USES, USES_PATH, USES_TITLE, findUse } from '@/lib/uses';
import recording from '../../../../public/home/runs/runs.json';

const RECORD = recording as unknown as HomeRunManifest;

/**
 * The route's params. Next.js 15 hands a page and its generateMetadata the
 * params as a Promise (https://nextjs.org/docs/app/guides/upgrading/version-15#params--searchparams).
 */
interface Params {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return USES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const use = findUse((await params).slug);
  if (!use) return {};
  const words = USE_WORDS[use.slug];
  return pageMetadata({
    title: words.title,
    description: words.description,
    path: use.path,
    image: { url: words.socialCard.src, alt: words.socialCard.alt },
  });
}

export default async function UsePage({ params }: Params) {
  const use = findUse((await params).slug);
  if (!use) notFound();
  const words = USE_WORDS[use.slug];
  const run = use.run ? RECORD.runs.find(({ id }) => id === use.run) : undefined;
  // Lost and Found keeps the square crop at every width, so its two photos stay large.
  const wide = use.run !== 'lost-found';
  const trail = [
    { name: 'Home', path: '/' },
    { name: USES_TITLE, path: USES_PATH },
    { name: use.name, path: use.path },
  ];
  const limit = words.medical ? (
    <NotAMedicalDevice className={`home-p ${styles.limit}`} />
  ) : (
    <p className={`home-p ${styles.limit}`}>
      <Say words={words.limit} />
    </p>
  );

  return (
    <main className={`home ${styles.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbList(trail)) }} />

      <section className={`home-part ${styles.first}`} aria-labelledby="use-title">
        <div className={`home-wrap ${styles.firstGrid}`}>
          <UseTrail trail={trail} />
          <h1 id="use-title" className={`home-headline ${styles.h1}`}>
            {words.h1}
          </h1>
          <p className={`home-p ${styles.lead}`}>
            <Say words={words.lead} />
          </p>
          {limit}
          <div className={styles.picture} data-wide={(run && wide) || (!run && words.still) ? true : undefined}>
            {run ? (
              <UseRun run={run} wide={wide} />
            ) : (
              words.still && (
                <figure className={styles.still}>
                  <div className={styles.frame}>
                    {/* A plain image: a capture of the app's own page, committed under public/uses/. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={words.still.src} width={words.still.width} height={words.still.height} alt={words.still.alt} decoding="async" />
                    <span className="corner-ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                  </div>
                  <figcaption className={`home-run__caption ${styles.caption}`}>{words.still.caption}</figcaption>
                </figure>
              )
            )}
          </div>
          <div className={`key-pair ${styles.key}`}>
            <UseStartLink use={use} className="key key--solid key--start" arrow />
            <Link href="/how-it-works/" className="key key--outline key-pair__second">
              How it works
            </Link>
          </div>
        </div>
      </section>

      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>

      <section className="home-part" aria-labelledby="how-title">
        <div className={`home-wrap ${styles.howGrid}`}>
          <div className={styles.steps}>
            <h2 id="how-title" className="home-h2">
              {words.stepsTitle}
            </h2>
            <ol className="home-steps" role="list">
              {words.steps.map((step, index) => (
                <li key={index} className="home-step">
                  <span className="home-step__numeral" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="home-h3">
                      <Say words={step.head} />
                    </h3>
                    <p className="home-p">
                      <Say words={step.body} />
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            {words.outside && (
              <div className={styles.outside}>
                <h3 className="home-h3">{OUTSIDE_TITLE}</h3>
                <ul>
                  {OUTSIDE_LINES.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className={styles.limits}>
            <h2 id="limits-title" className="home-h2">
              What it cannot do
            </h2>
            <ul>
              {words.limits.map((line, index) => (
                <li key={index}>
                  <Say words={line} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="home-part" aria-labelledby="questions-title">
        <div className="home-wrap">
          <h2 id="questions-title" className="home-h2">
            {words.questionsTitle}
          </h2>
          <div className={styles.questions}>
            {words.questions.map(({ question, answer }) => (
              <div key={question}>
                <h3 className="home-h3"><Named text={question} /></h3>
                <p className="home-p">
                  <Say words={answer} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>

      <section className="home-part" aria-labelledby="more-title">
        <div className="home-wrap">
          <h2 id="more-title" className="home-h2">
            Read more
          </h2>
          <ul className={`home-links ${styles.more}`}>
            {words.more.map((link) => (
              <li key={link.href}>
                {link.href.startsWith('/') ? (
                  <Link className="link-row" href={link.href}>
                    {/* One span, so the flex row keeps the spaces around a kept name. */}
                    <span>
                      <Named text={link.text} />
                    </span>
                  </Link>
                ) : (
                  <a className="link-row" href={link.href}>
                    <span>
                      <Named text={link.text} />
                    </span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-part home-band" aria-labelledby="closing-title">
        <div className="home-wrap home-closing">
          <div className="home-closing__words">
            <h2 id="closing-title" className="home-h2">
              {CLOSING_TITLE}
            </h2>
            <p className="home-p">
              <Say words={CLOSING_LINE} />
            </p>
          </div>
          <div className="key-pair">
            <UseStartLink use={use} className="key key--solid key--start" arrow />
            <Link href="/how-it-works/" className="key key--outline key-pair__second">
              How it works
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
