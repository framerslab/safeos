/** The sections below the Guardian home hero. */

import Link from 'next/link';
import { ContactLine } from '@/components/visitor/ContactLine';
import { StartLink } from '@/components/visitor/StartLink';
import { SETUP_CAMERA_STEP, SETUP_STEP_COUNT } from '@/lib/setup-steps';
import { Brand } from './Brand';
import { UseCard } from '@/components/uses/UseCard';
import { USES } from '@/lib/uses';
import { Num } from '@/components/visitor/Num';

// =============================================================================
// What people set it up for
// =============================================================================

/** The six uses, from the uses registry: each card's name opens the use's page. */
export function HomeUses() {
  return (
    <section id="uses" className="home-part" aria-labelledby="uses-title">
      <div className="home-wrap">
        <h2 id="uses-title" className="home-h2">
          What people set it up for
        </h2>
        <ul className="home-uses">
          {USES.map((use) => (
            <UseCard key={use.slug} use={use} anchor />
          ))}
        </ul>
      </div>
    </section>
  );
}

// =============================================================================
// Closing block: the price, the QR code and the keys
// =============================================================================

const GITHUB = 'https://github.com/framerslab/safeos';

/**
 * The page's one closing block. On the left, the price line with what it
 * costs and why, and the links to the code; on the right, the QR code to open
 * safeos.sh on the device that will watch, with its address in words under it,
 * then Start setup and View on GitHub on one row. Under 768 px it is one
 * column, the QR code centred under the price line.
 */
export function HomeClosing({ siteAddress = 'https://safeos.sh/' }: { siteAddress?: string }) {
  return (
    <section id="start" className="home-part home-band" aria-labelledby="closing-title">
      <div className="home-wrap home-closing home-closing--home">
        <div className="home-closing__words">
          <h2 id="closing-title" className="home-h2">
            Start with the device you have
          </h2>
          <h3 className="home-h3 home-closing__price">Free on safeos.sh, with the code in the open</h3>
          <p className="home-p">No account and no paid plan.</p>
          <p className="home-p">
            Setup has <Num>{SETUP_STEP_COUNT}</Num> short steps and asks for the camera at step <Num>{SETUP_CAMERA_STEP}</Num>.
          </p>
          <p className="home-p">
            All four ways to watch are free on safeos.sh, People, Animals and Lost and Found included.{' '}
            <Brand>SafeOS</Brand> can be free because safeos.sh is a static site, built from its open-source code, and{' '}
            <Brand>GitHub</Brand> Pages hosts it at no charge, as it does for public repositories. The checks run in the
            browser of the device that holds the camera, and so does the deep-learning model People and Animals use.{' '}
            <a href="https://frame.dev" translate="no">Frame</a> builds <Brand>SafeOS</Brand> and pays for its development.
          </p>
          <p className="home-p">The code is MIT-licensed, so anyone can read it, change it and run their own copy.</p>
          <p className="home-p">
            <Brand>SafeOS</Brand> is experimental software, provided as is.
          </p>
          <ul className="home-links home-closing__links" role="list">
            <li>
              <a className="link-row" href={`${GITHUB}/blob/master/LICENSE`}>
                The MIT License
              </a>
            </li>
            <li>
              <a className="link-row" href={`${GITHUB}#run-your-own-copy`}>
                How to run your own copy
              </a>
            </li>
            <li>
              <a className="link-row" href={`${GITHUB}/blob/master/apps/guardian-ui/scripts/check-offline-start.mjs`}>
                The offline check that runs before each deploy
              </a>
            </li>
            <li>
              <Link className="link-row" href="/blog/how-safeos-guardian-works/">
                <span>
                  How <Brand>SafeOS</Brand> works, in detail
                </span>
              </Link>
            </li>
            <li><Link className="link-row" href="/faq/">All questions and answers</Link></li>
          </ul>
        </div>
        <div className="home-closing__side">
          <figure className="home-qr">
            {/* A plain image: the file is made when the site is built (scripts/generate-site-qr.mjs). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/home/site-qr.svg"
              alt={`QR code for ${new URL(siteAddress).host}`}
              width={200}
              height={200}
              loading="lazy"
              decoding="async"
            />
            <figcaption>
              <span className="home-qr__line">Open safeos.sh on the device that will watch.</span>{' '}
              <span className="home-qr__address" translate="no">safeos.sh</span>
            </figcaption>
          </figure>
          <div className="key-pair">
            <StartLink className="key key--solid key--start" arrow />
            <a className="key key--outline key-pair__second" href={GITHUB}>
              <span>
                View on <Brand>GitHub</Brand>
              </span>
            </a>
          </div>
        </div>
      </div>
      <div className="home-wrap home-contact">
        <ContactLine />
      </div>
    </section>
  );
}
