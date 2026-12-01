/**
 * The trail at the top of /uses/ and of each use's page: "Home › Uses" and the
 * page's own name, in one row. The page's own crumb is text, marked as the
 * page being read.
 *
 * @module components/uses/UseTrail
 */

import Link from 'next/link';
import styles from './uses.module.css';

export interface Crumb {
  name: string;
  path: string;
}

/** `trail`: Home first, the page being read last. */
export function UseTrail({ trail }: { trail: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className={styles.trail}>
      <ol>
        {trail.map((crumb, index) => {
          const last = index === trail.length - 1;
          return (
            <li key={crumb.path} aria-current={last ? 'page' : undefined}>
              {index > 0 && (
                <span className={styles.sep} aria-hidden="true">
                  ›
                </span>
              )}
              {last ? <span>{crumb.name}</span> : <Link href={crumb.path}>{crumb.name}</Link>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default UseTrail;
