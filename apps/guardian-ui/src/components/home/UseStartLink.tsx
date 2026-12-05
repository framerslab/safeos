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

/** The words every use's key starts with: under 480 px a use page's key shows these alone. */
const SHORT_LABEL = 'Set it up';

export function UseStartLink({ use, className = 'home-use__key', arrow = false }: UseStartLinkProps) {
  // On a use page the key shares its row with How it works: under 480 px it shows "Set it up" and
  // keeps the rest of its words for a screen reader, so its name is still the whole label.
  const rest = arrow && use.setupLabel.startsWith(`${SHORT_LABEL} `) ? use.setupLabel.slice(SHORT_LABEL.length) : null;
  return (
    <Link className={className} href={use.startHref}>
      {arrow ? (
        <>
          {rest ? (
            <span>
              {SHORT_LABEL}
              <span className="use-key__rest">{rest}</span>
            </span>
          ) : (
            <span>{use.setupLabel}</span>
          )}
          <StartArrow />
        </>
      ) : (
        use.setupLabel
      )}
    </Link>
  );
}
