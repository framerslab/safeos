/**
 * A use's start call
 *
 * Opens the dashboard with the use's way named (/dashboard/?way=<way>, with
 * the use's answer for Motion and sound), in the words the uses registry
 * gives it, on every device. The dashboard's line then names the way and its
 * Start watching starts it; on a device whose setup is not done it asks for
 * the camera there first. The served HTML holds the same words and address,
 * so it works with scripts off.
 *
 * @module components/home/UseStartLink
 */

import Link from 'next/link';
import type { Use } from '@/lib/uses';
import { StartArrow } from '@/components/visitor/StartLink';

interface UseStartLinkProps {
  use: Use;
  className?: string;
  /** Shows the start key's arrow, on a use page's first screen and closing band. */
  arrow?: boolean;
}

export function UseStartLink({ use, className = 'home-use__key', arrow = false }: UseStartLinkProps) {
  return (
    <Link className={className} href={use.startHref}>
      {arrow ? (
        <>
          <span>{use.setupLabel}</span>
          <StartArrow />
        </>
      ) : (
        use.setupLabel
      )}
    </Link>
  );
}
