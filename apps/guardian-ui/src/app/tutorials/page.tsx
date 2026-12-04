/**
 * Old guides address
 *
 * The guides were parts of this one page. Each now has a page of its own
 * under /guides/, and this address forwards to their index; for a browser
 * without script it says where the page went and links it. It is in neither
 * the sitemap nor the navigation, and asks search engines not to index it.
 *
 * @module app/tutorials/page
 */

import type { Metadata } from 'next';
import { Forward } from '@/components/Forward';
import { GUIDES_PATH } from '@/lib/guide-paths';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Guides',
  description: 'Each guide has its own page.',
  path: GUIDES_PATH,
  noIndex: true,
});

export default function TutorialsForward() {
  return <Forward to={GUIDES_PATH} line="Each guide has its own page." link="Open the guides" />;
}
