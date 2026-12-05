/**
 * The contact line
 *
 * One short line with the team's address, what happens to a message and what
 * to put in one, at the end of the home page, every guide, the FAQ, Help and
 * the dashboard. The address is a mailto link. What to put in a message is
 * said in the line itself, so the line answers its own question; the contact
 * page lists the same four things.
 *
 * @module components/visitor/ContactLine
 */

import { CONTACT_EMAIL, CONTACT_INCLUDE, CONTACT_PROMISE } from '@/lib/contact';

interface ContactLineProps {
  /** The question the line opens with, in the page's own words. */
  ask?: string;
  /** Leaves out what to put in a message, on the contact page, which lists it. */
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
      {!bare && ` ${CONTACT_INCLUDE}`}
    </p>
  );
}

export default ContactLine;
