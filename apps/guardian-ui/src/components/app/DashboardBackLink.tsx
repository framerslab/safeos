/**
 * The link back up to the dashboard
 *
 * People, Wildlife, Nap Mode and Admin are reached from the dashboard, and
 * their head row leads back up to it: the chevron and the word "Dashboard",
 * a link to /dashboard/ at every width. The website's home page is the
 * header's brand and its "Website" link.
 *
 * @module components/app/DashboardBackLink
 */

import Link from 'next/link';

export function DashboardBackLink() {
  return (
    <Link href="/dashboard/" className="dashboard-back">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
      </svg>
      <span>Dashboard</span>
    </Link>
  );
}

export default DashboardBackLink;
