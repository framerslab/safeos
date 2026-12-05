/**
 * SafeOS Guardian - Home Page
 *
 * The page a first-time visitor reads before letting a browser tool use a
 * camera: what it is, recorded runs of it at work (Lost and Found, Animals and
 * Watching), where it stops, what sets off an alert, what people set it up for,
 * then one closing block with the price, the QR code and the way into setup.
 * The words, links and each run's first poster are in the served HTML, so the page reads
 * before any script runs and when a script fails; nothing on it asks for a
 * permission, and it requests nothing from another company.
 *
 * @module app/page
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeRuns } from '@/components/home/HomeRuns';
import { HomePosterSave } from '@/components/home/HomePosterSave';
import { HomeDetection } from '@/components/home/HomeDetection';
import { HomeStart } from '@/components/home/HomeStart';
import { HomeUses, HomeClosing } from '@/components/home/HomeSections';
import { Brand, HomeLockup } from '@/components/home/Brand';
import { HOME_DESCRIPTION, HOME_HEADLINE, HOME_JOBS, HOME_LEAD, HOME_TITLE, SITE_NAME, pageMetadata, socialImage } from '@/lib/page-metadata';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import { listOf } from '@/lib/list-words';
import { MAX_PET_PHOTOS, MIN_PET_PHOTOS } from '@/lib/pet-photo-limits';
import { STILLNESS_ALERT_MAX_MINUTES, STILLNESS_ALERT_MIN_MINUTES } from '@/lib/stillness-bounds';
import { ORGANIZATION_SAME_AS } from '@/lib/frame-profiles';
import { HOME_LAST_CHANGED } from '@/lib/page-last-changed';
import { homeRunPreloadScript } from '@/lib/capture-preload';
import type { HomeRunManifest } from '@/lib/home-runs';
import recording from '../../public/home/runs/runs.json';
import appPackage from '../../package.json';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://safeos.sh').replace(/\/+$/, '');
const REPOSITORY = 'https://github.com/framerslab/safeos';

export const metadata: Metadata = pageMetadata({
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  path: '/',
});

const RECORD = recording as unknown as HomeRunManifest;

// A no-break space before the H1's last word, so "pet" never stands on a line of its own.
const HEADLINE = HOME_HEADLINE.replace(/ (\S+)$/, '\u00a0$1');
const ANIMALS = listOf(COCO_ANIMAL_CLASSES);

// The line for a page whose script did not start. This script running proves
// scripts are on, so it hides the line at once; if the app has not marked
// itself started five seconds later (its scripts blocked or failing), the
// line shows again. With scripts off this never runs and the line stays. An
// app that starts later hides the line through CSS.
const HIDE_NEEDS_SCRIPT = `(function(){var line=document.getElementById('home-needs-script');if(!line)return;var root=document.documentElement;line.hidden=true;setTimeout(function(){if(root.getAttribute('data-app-started')==='true')return;line.hidden=false},5000)})();`;

/** What the page says, for a search engine: the app, its code, who builds it and the site's name. */
function structuredData() {
  const card = socialImage();
  const webApplication = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': `${SITE_URL}/#app`,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: HOME_DESCRIPTION,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any, in a web browser',
    browserRequirements: 'Requires JavaScript and a camera; a microphone adds sound alerts',
    softwareVersion: appPackage.version,
    dateModified: HOME_LAST_CHANGED,
    isAccessibleForFree: true,
    license: `${REPOSITORY}/blob/master/LICENSE`,
    image: `${SITE_URL}${card.url}`,
    // Each line is a sentence the page shows; Lost and Found first, as in the description.
    featureList: [
      `Lost and Found: possible sightings of a lost pet, from comparing the camera’s picture with ${MIN_PET_PHOTOS} to ${MAX_PET_PHOTOS} of your photos by colour and shape`,
      'Motion and loud-sound alerts from the camera and microphone of a phone, tablet or laptop, or a USB webcam',
      `Stillness alerts after a time you set, from ${STILLNESS_ALERT_MIN_MINUTES} to ${STILLNESS_ALERT_MAX_MINUTES} minutes`,
      'People: an alert when someone comes into view, from an object-detection model that runs in the browser',
      `Animals: names ${COCO_ANIMAL_CLASSES.length} kinds of animal (${ANIMALS}) and keeps one entry a visit`,
      'An alert sound, a notification if the browser allows it and a History entry on the device that watches',
      'Motion and sound and Lost and Found with no connection once the browser has saved the app; People and Animals once their model is saved',
    ],
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    author: { '@id': 'https://frame.dev/#organization' },
    publisher: { '@id': 'https://frame.dev/#organization' },
    isBasedOn: { '@id': `${SITE_URL}/#code` },
  };
  // The code the site is built from, with its repository and licence.
  const sourceCode = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    '@id': `${SITE_URL}/#code`,
    name: 'SafeOS',
    codeRepository: REPOSITORY,
    license: `${REPOSITORY}/blob/master/LICENSE`,
    programmingLanguage: 'TypeScript',
    author: { '@id': 'https://frame.dev/#organization' },
  };
  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': 'https://frame.dev/#organization',
    name: 'Frame',
    url: 'https://frame.dev',
    email: 'team@frame.dev',
    sameAs: [...ORGANIZATION_SAME_AS],
  };
  // The site's name, as the titles and the cards give it: Google reads a
  // site's name from WebSite data on its home page
  // (https://developers.google.com/search/docs/appearance/site-names).
  const webSite = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: 'SafeOS',
    url: `${SITE_URL}/`,
    publisher: { '@id': 'https://frame.dev/#organization' },
  };
  return [webApplication, sourceCode, organization, webSite];
}

export default function HomePage() {
  return (
    <main className="home">
      {structuredData().map((block) => (
        <script
          key={block['@type']}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(block) }}
        />
      ))}
      <script dangerouslySetInnerHTML={{ __html: homeRunPreloadScript(RECORD.runs[0]) }} />
      <noscript>
        <style>{'.home-run__first-poster { background-image: var(--run-poster); }'}</style>
      </noscript>

      <section className="home-first" aria-labelledby="home-headline">
        <div className="home-wrap home-first__grid">
          <div className="home-first__text">
            <HomeLockup />
            <h1 id="home-headline" className="home-headline">
              {HEADLINE}
            </h1>
            <p className="home-lead">{HOME_LEAD}</p>
          </div>

          <div className="home-first__start">
            <HomeStart />
            <p className="home-statement">
              <Brand>SafeOS</Brand> adds an alert. It does not replace a person nearby. A phone or a browser can sleep,
              lose power or drop the camera, so stay within reach.
            </p>
            <p id="home-needs-script" className="home-needs-script">
              Setup needs JavaScript. The rest of this page reads without it.
            </p>
            <script dangerouslySetInnerHTML={{ __html: HIDE_NEEDS_SCRIPT }} />
          </div>

          {/* The jobs, each a link to its use's page, after the start key and the safety line at every
              width, so the key stays on the first screen and reading and Tab follow the drawn order. */}
          <ul className="home-jobs" aria-label="What people watch for with it">
            {HOME_JOBS.map(({ words, href, job }) => (
              <li key={job}>
                <Link className="home-jobs__link" href={href}>
                  {words}
                </Link>
              </li>
            ))}
          </ul>

          <HomeRuns runs={RECORD.runs} />
          <HomePosterSave />
        </div>
      </section>

      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>
      <HomeDetection />
      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>
      <HomeUses />
      <div className="home-wrap">
        <div className="tick-rule" aria-hidden="true" />
      </div>
      <HomeClosing siteAddress={`${SITE_URL}/`} />
    </main>
  );
}
