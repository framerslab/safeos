/**
 * Frame's profiles
 *
 * Where Frame, the team that makes SafeOS, is on other sites. The footer links
 * to each by the site's own mark, and the home page's Organization data names
 * them as the same organisation, so the two always agree. frame.dev names the
 * same four.
 *
 * @module lib/frame-profiles
 */

export interface FrameProfile {
  /** The site's name, as the link's name says it: "Frame on LinkedIn". */
  site: 'LinkedIn' | 'X' | 'GitHub' | 'Discord';
  href: string;
}

export const FRAME_PROFILES: readonly FrameProfile[] = [
  { site: 'LinkedIn', href: 'https://www.linkedin.com/company/framerslab' },
  { site: 'X', href: 'https://twitter.com/framerslab' },
  { site: 'GitHub', href: 'https://github.com/framerslab' },
  { site: 'Discord', href: 'https://wilds.ai/discord' },
];
