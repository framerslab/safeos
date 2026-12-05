/**
 * The line drawing beside a use's name, on its card. Decoration: the name
 * beside it says what it is.
 *
 * @module components/uses/UseGlyph
 */

import { HomeBirdGlyph } from '@/components/home/Brand';
import { WayGlyph } from '@/components/icons/WayGlyph';
import type { UseGlyphKind } from '@/lib/uses';

const PATHS: Partial<Record<UseGlyphKind, string>> = {
  crib: 'M3 8v12m18-12v12M3 17h18M6 8v9m4-9v9m4-9v9m4-9v9M3 8h18',
  armchair: 'M6 10V7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3m-12 4h12m-13 5v2m14-2v2M4 10a2 2 0 0 1 2 2v2h12v-2a2 2 0 0 1 4 0v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z',
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  // A food bowl: its rim, the bowl under it, the food above it and its foot.
  bowl: 'M3 11h18 M4 11a8 6 0 0 0 16 0 M7 11c1.5-3 8.5-3 10 0 M9 20h6',
};

export function UseGlyph({ kind }: { kind: UseGlyphKind }) {
  if (kind === 'paw') return <WayGlyph way="lost-found" />;
  if (kind === 'bird') return <HomeBirdGlyph />;
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[kind]} />
    </svg>
  );
}

export default UseGlyph;
