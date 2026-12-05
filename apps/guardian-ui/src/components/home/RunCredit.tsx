import { creditParts, runCredit } from '@/lib/run-credits';

/**
 * A recorded run's clip credit, under its caption: the clip's authors, its
 * licences and the changes made to it, each author and licence linked to its
 * page. Nothing for a clip that needs no credit.
 */
export function RunCredit({ clip, className }: { clip: string | null; className?: string }) {
  const credit = runCredit(clip);
  if (!credit) return null;
  return (
    <p className={'home-run__credit' + (className ? ' ' + className : '')} data-run-credit>
      {creditParts(credit).map((part, index) => ('href' in part
        ? <a key={index} href={part.href}>{part.words}</a>
        : <span key={index}>{part.text}</span>))}
    </p>
  );
}
