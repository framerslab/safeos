/**
 * Help metadata
 *
 * The Help page is a client component, so its title, description and
 * canonical address are set here. The integration guides under /help keep the
 * metadata they set themselves.
 *
 * A layout that sets its title as a plain string hands its children no
 * template, so the root layout's " | SafeOS Guardian" would stop at /help/
 * and the guides would show their bare names. This layout passes the same
 * template on.
 *
 * @module app/help/layout
 */

import type { Metadata } from 'next';
import { pageMetadata, TITLE_TEMPLATE } from '@/lib/page-metadata';

const help = pageMetadata({
  title: 'Help',
  description:
    'Get started with SafeOS Guardian: setup steps, answers to common questions, keyboard shortcuts, troubleshooting and how to reach the team.',
  path: '/help/',
});

export const metadata: Metadata = {
  ...help,
  title: { default: 'Help', template: TITLE_TEMPLATE },
};

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
