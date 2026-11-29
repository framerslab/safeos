/**
 * The blog posts' shared parts
 *
 * The shape of one post (the fields the post page, the index and the sitemap
 * read) and the code excerpt every post uses: a few lines of a file quoted as
 * they stand at the commit the post was written from, with a link that opens
 * those lines at that commit. A quoted line is the code's own text at that
 * commit; the numbers in a post's sentences are read from the app's constants
 * (app/how-it-works/numbers), never typed.
 *
 * @module app/blog/posts/parts
 */

import type { ReactNode } from 'react';
import { CODE_COMMIT, codeUrl } from '@/app/how-it-works/code';

/** One post: what the index card, the post page and its metadata read. */
export interface PostEntry {
  slug: string;
  title: string;
  description: string;
  /** The day the post was published, as the index and the post page print it. */
  date: string;
  author: string;
  readTime: string;
  tags: string[];
  content: ReactNode;
}

/** Lines of a file, quoted as they stand at the posts' commit, with the link that opens them there. */
export function Excerpt({
  file,
  from,
  to,
  children,
}: {
  /** "~/" for the web app's folder; anything else from the repository's root. */
  file: string;
  from: number;
  to: number;
  children: string;
}) {
  const name = file.split('/').pop();
  return (
    <figure className="my-6">
      <pre className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 font-mono text-[0.9375rem] text-slate-200 overflow-x-auto">
        <code>{children}</code>
      </pre>
      <figcaption className="mt-2 text-base text-slate-300">
        <a href={codeUrl(file, from, to)} target="_blank" rel="noopener noreferrer">
          <code>{name}</code>, lines {from}&ndash;{to}
        </a>{' '}
        at commit <code>{CODE_COMMIT.slice(0, 7)}</code>
      </figcaption>
    </figure>
  );
}
