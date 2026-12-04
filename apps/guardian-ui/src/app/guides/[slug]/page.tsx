/**
 * A guide's page
 *
 * One page for each guide in the guides registry (lib/guides), built when the
 * site is built: the answer first under the h1; the steps under a heading in
 * the words people search, or the guide's parts under their own headings;
 * what the app cannot do; the guide's questions; links to read more; the
 * contact line; and the start call. Each page has its own title, description
 * and canonical address, and its own structured data: a HowTo with its steps
 * or an article, with the breadcrumb trail. The pages are in the use pages'
 * look (components/uses/uses.module.css).
 *
 * @module app/guides/[slug]/page
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAMedicalDevice } from '@/components/NotAMedicalDevice';
import guideStyles from '@/components/guides/guides.module.css';
import { Named, Say } from '@/components/uses/Say';
import { UseTrail } from '@/components/uses/UseTrail';
import styles from '@/components/uses/uses.module.css';
import { ContactLine } from '@/components/visitor/ContactLine';
import { StartLink } from '@/components/visitor/StartLink';
import { jsonLd } from '@/lib/article-structured-data';
import { guideGraph, guideTrail, stepId } from '@/lib/guide-structured-data';
import { GUIDES, findGuide } from '@/lib/guides';
import { pageMetadata } from '@/lib/page-metadata';
import { CLOSING_LINE, CLOSING_TITLE } from '@/lib/use-words';

/**
 * The route's params. Next.js 15 hands a page and its generateMetadata the
 * params as a Promise (https://nextjs.org/docs/app/guides/upgrading/version-15#params--searchparams).
 */
interface Params {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const guide = findGuide((await params).slug);
  if (!guide) return {};
  return pageMetadata({
    title: guide.title,
    description: guide.description,
    path: guide.path,
    ...(guide.socialCard ? { image: { url: guide.socialCard.src, alt: guide.socialCard.alt } } : {}),
  });
}

export default async function GuidePage({ params }: Params) {
  const guide = findGuide((await params).slug);
  if (!guide) notFound();
  const trail = guideTrail(guide);

  return (
    <main className={`home ${styles.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(guideGraph(guide)) }} />

      <section className={`home-part ${styles.first}`} aria-labelledby="guide-title">
        <div className={`home-wrap ${guide.still ? styles.firstGrid : guideStyles.plain}`}>
          <UseTrail trail={trail} />
          <h1 id="guide-title" className={`home-headline ${styles.h1}`}>
            <Named text={guide.h1} />
          </h1>
          <p className={`home-p ${styles.lead}`}>
            <Say words={guide.lead} />
          </p>
          {guide.medical && <NotAMedicalDevice className={`home-p ${styles.limit}`} />}
          {guide.still && (
            <div className={styles.picture} data-wide>
              <figure className={styles.still}>
                <div className={styles.frame}>
                  {/* A plain image: a capture of the app's own page, committed under public/uses/. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={guide.still.src} width={guide.still.width} height={guide.still.height} alt={guide.still.alt} decoding="async" />
                  <span className="corner-ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                </div>
                <figcaption className={`home-run__caption ${styles.caption}`}>{guide.still.caption}</figcaption>
              </figure>
            </div>
          )}
        </div>
      </section>

      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>

      <section className="home-part" aria-label="The guide">
        <div className={`home-wrap ${styles.howGrid}`}>
          <div className={styles.steps}>
            {guide.steps && (
              <div className={guideStyles.steps}>
                <h2 id="steps-title" className="home-h2">
                  {guide.stepsTitle}
                </h2>
                <ol className="home-steps" role="list">
                  {guide.steps.map((step, index) => (
                    <li key={index} id={stepId(index)} className="home-step">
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
              </div>
            )}
            {guide.parts?.map((part) => (
              <div key={part.id} className={guideStyles.part}>
                <h2 id={part.id} className="home-h2">
                  <Named text={part.title} />
                </h2>
                {part.paragraphs?.map((paragraph, index) => (
                  <p key={index} className="home-p">
                    <Say words={paragraph} />
                  </p>
                ))}
                {part.list && (
                  <ul>
                    {part.list.map((line, index) => (
                      <li key={index}>
                        <Say words={line} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <div className={styles.limits}>
            <h2 id="limits-title" className="home-h2">
              What it cannot do
            </h2>
            <ul>
              {guide.limits.map((line, index) => (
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
            Questions
          </h2>
          <div className={styles.questions}>
            {guide.questions.map(({ question, answer }) => (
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
            {guide.more.map((link) => (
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

      <section className={`home-part ${guideStyles.contact}`} aria-label="Contact">
        <div className="home-wrap">
          <ContactLine ask="Stuck on a step, or did something not work as this guide says?" />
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
          <StartLink className="key key--solid key--start" arrow />
        </div>
      </section>
    </main>
  );
}
