/**
 * The contact line
 *
 * One short line with the team's address and what happens to a message, at
 * the end of the home page, every guide, the FAQ, Help and the contact page's
 * own first screen. The address is a mailto link; the second link opens the
 * contact page, which says what to put in a message.
 *
 * @module components/visitor/ContactLine
 */

import Link from 'next/link';
import { CONTACT_EMAIL, CONTACT_PATH, CONTACT_PROMISE } from '@/lib/contact';

interface ContactLineProps {
  /** The question the line opens with, in the page's own words. */
  ask?: string;
  /** Leaves out the link to the contact page, on that page itself. */
  bare?: boolean;
  className?: string;
}

export function ContactLine({ ask = 'A question about setup, or something that did not work?', bare = false, className = '' }: ContactLineProps) {
  return (
    <p className={`contact-line ${className}`.trim()} data-contact-line>
      {ask} Write to{' '}
      <a href={`mailto:${CONTACT_EMAIL}`} translate="no">
        {CONTACT_EMAIL}
      </a>
      . {CONTACT_PROMISE}
      {!bare && (
        <>
          {' '}
          <Link href={CONTACT_PATH}>What to put in a message</Link>.
        </>
      )}
    </p>
  );
}

export default ContactLine;
