/**
 * The credit a recorded run's clip carries, where its licence asks for one
 *
 * The Animals runs record the app watching clips cut from a YouTube video its
 * uploader marks CC BY and a Wikimedia Commons file under CC BY 4.0; CC BY
 * asks for the author, the licence and a note of the changes wherever the
 * work is shown. Each clip's record
 * beside it (`public/home/<clip>.json`) holds its sources, licences and
 * credit; the players print the short credit under the run's caption, with
 * links to the source's page and the licence. The kitten clip is CC0 1.0 and
 * needs none.
 *
 * @module lib/run-credits
 */

import animalsClip from '../../public/home/animals-clip.json';
import feedingStationClip from '../../public/home/feeding-station-clip.json';

export interface RunCredit {
  /** The credit in words, as one sentence. */
  words: string;
  /** The words in it that link to a source's page or a licence. */
  links: readonly { words: string; href: string }[];
}

const CREDITS: Record<string, RunCredit> = {
  'home/animals-clip.mp4': { words: animalsClip.credit.short, links: animalsClip.credit.links },
  'home/feeding-station-clip.mp4': { words: feedingStationClip.credit.short, links: feedingStationClip.credit.links },
};

/** The credit for a run's clip, or null for a clip that needs none. */
export function runCredit(clip: string | null): RunCredit | null {
  return (clip && CREDITS[clip]) || null;
}

/**
 * The credit's words cut into text and links, in order: each link's words
 * where they first stand in the sentence.
 */
export function creditParts(credit: RunCredit): ({ text: string } | { words: string; href: string })[] {
  const parts: ({ text: string } | { words: string; href: string })[] = [];
  let rest = credit.words;
  for (const link of credit.links) {
    const at = rest.indexOf(link.words);
    if (at < 0) continue;
    if (at > 0) parts.push({ text: rest.slice(0, at) });
    parts.push(link);
    rest = rest.slice(at + link.words.length);
  }
  if (rest) parts.push({ text: rest });
  return parts;
}
