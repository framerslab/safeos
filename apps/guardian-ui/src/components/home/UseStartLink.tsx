'use client';

/**
 * A use's start call
 *
 * Opens the dashboard with the use's way named (/dashboard/?way=<way>), in
 * the words the uses registry gives it. The dashboard's Start watching then
 * uses that way and, on a device whose setup is not done, asks for the
 * camera there. Once setup is done on this device the call opens the way's
 * own page and reads "Open" and the way's name. The served HTML holds the
 * first-visit words and address, so it works with scripts off.
 *
 * @module components/home/UseStartLink
 */

import Link from 'next/link';
import { WAYS } from '@/lib/app-routes';
import type { Use } from '@/lib/uses';
import { useSetupDone } from '@/lib/use-setup-done';
import { StartArrow } from '@/components/visitor/StartLink';

interface UseStartLinkProps {
  use: Use;
  className?: string;
  /** Shows the start key's arrow, on a use page's first screen and closing band. */
  arrow?: boolean;
}

export function UseStartLink({ use, className = 'home-use__key', arrow = false }: UseStartLinkProps) {
  const setupDone = useSetupDone();
  const way = WAYS.find(({ id }) => id === use.way);
  if (!way) return null;
  const words = setupDone ? `Open ${way.name}` : use.setupLabel;

  return (
    <Link className={className} href={setupDone ? way.href : use.startHref}>
      {arrow ? (
        <>
          <span>{words}</span>
          <StartArrow />
        </>
      ) : (
        words
      )}
    </Link>
  );
}
