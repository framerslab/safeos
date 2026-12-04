/**
 * Old guides address
 *
 * The guides were parts of this one page. Each now has a page of its own
 * under /guides/, and this address forwards to their index.
 *
 * @module app/tutorials/page
 */

import type { Metadata } from 'next';
import { Forward } from '@/components/Forward';
import { GUIDES_PATH } from '@/lib/guides';
import { appPageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = appPageMetadata({
  name: 'Guides',
  description: 'Each guide has its own page.',
  path: GUIDES_PATH,
});

export default function TutorialsForward() {
  return <Forward to={GUIDES_PATH} line="Each guide has its own page." link="Open the guides" />;
}
