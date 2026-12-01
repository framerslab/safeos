'use client';

/**
 * A use's way into setup
 *
 * Opens setup with the use's way chosen, in the setup key's words the uses
 * registry gives it. Once setup is done on this device it opens the way's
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
    <Link className={className} href={setupDone ? way.href : use.setupHref}>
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
