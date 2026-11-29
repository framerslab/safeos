/**
 * The article frame
 *
 * The blog post's layout, lifted so a post and How it works render through
 * one frame: the inner header row with the page's trail and Frame's link, the
 * article with its optional tags, the title, the meta row, the prose, the
 * team's footer and the bottom links. A page passes its trail, its title,
 * its meta and its body; the classes are the post page's own.
 *
 * @module components/article/ArticleFrame
 */

import Link from 'next/link';
import type { ReactNode } from 'react';
import { MakerMark } from '@/components/visitor/MakerMark';
import { IconClock, IconExternalLink } from '@/components/icons';

export interface Crumb {
  name: string;
  /** The crumb's address; the last crumb, the page itself, has none. */
  href?: string;
}

export interface ArticleFrameProps {
  /** Home first, the page itself last. */
  trail: Crumb[];
  title: string;
  /** The day line in the meta row, for example "Last changed 27 November 2026". */
  dateLine: string;
  /** The machine form of that day, YYYY-MM-DD. */
  dateTime: string;
  readTime?: string;
  tags?: string[];
  /** Words under the title, before the meta row. */
  lead?: ReactNode;
  children: ReactNode;
}

/**
 * The prose wrapper's classes. Its type is the long read's roles
 * (styles/type.css, .article-words): sections part, subsections entry,
 * sentences body, links at 700. Its words read as body text, 12:1 or more in
 * both looks: near-white on the dark look and near-black on the light look,
 * where the blog's prose rules (styles/design-system.css) would draw them in
 * grey at 9.8:1 and links in green at 5.2:1; the light-look classes here
 * outweigh those rules (html.light .article-words p beats
 * html.light [class*="prose"] p), and an H3 is darkened here too. Links are
 * underlined, since their colour alone is too near the words around them.
 * The class list names no light-look emerald colour (text-emerald-100 to
 * 300): a light rule matches those words anywhere in a class attribute and
 * would colour the whole wrapper, and with it the diagrams' words, green.
 */
export const PROSE_CLASSES =
  'article-words prose prose-invert prose-emerald max-w-none [&_h2]:text-white [&_h2]:mt-8 [&_h2]:mb-4 [&_h3]:text-white [html.light_&_h3]:text-[#111827] [&_h3]:mt-6 [&_h3]:mb-3 [&_p]:text-slate-200 [&_p]:mb-4 [&_.lead]:text-slate-200 [&_ul]:text-slate-200 [&_ul]:mb-4 [&_ul]:pl-6 [&_ol]:text-slate-200 [&_ol]:mb-4 [&_ol]:pl-6 [&_li]:mb-2 [&_strong]:text-white [&_a]:text-emerald-400 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:decoration-2 [html.light_&.article-words_p]:!text-[#111827] [html.light_&.article-words_ul]:!text-[#111827] [html.light_&.article-words_ol]:!text-[#111827] [html.light_&.article-words_li]:!text-[#111827] [html.light_&.article-words_.lead]:!text-[#111827] [html.light_&.article-words_a]:!text-[#064e3b]';

/** A link outside the prose: emerald at 9:1 on the dark look, deep green at 9:1 on the light look, underlined. */
const LINK_CLASSES = 'text-[#34d399] [html.light_&]:text-[#064e3b] underline underline-offset-2 hover:decoration-2';

export function ArticleFrame({ trail, title, dateLine, dateTime, readTime, tags, lead, children }: ArticleFrameProps) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* The inner header row: the page's trail, then Frame's link. */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4 h-16">
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex items-center gap-2 whitespace-nowrap text-slate-300">
                {trail.map((crumb, index) => (
                  <li key={crumb.name} className={`flex items-center gap-2${crumb.href ? '' : ' min-w-0'}`}>
                    {index > 0 && <span aria-hidden="true">›</span>}
                    {crumb.href ? (
                      <Link href={crumb.href} className="hover:text-white">
                        {crumb.name}
                      </Link>
                    ) : (
                      // The page's own crumb gives way first: a long title ends in "…" on a narrow screen.
                      <span aria-current="page" className="text-slate-200 truncate">
                        {crumb.name}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
            <a
              href="https://frame.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="flex shrink-0 items-center gap-2 text-slate-300 hover:text-white type-word"
            >
              Frame.dev
              <IconExternalLink size={14} />
            </a>
          </div>
        </div>
      </header>

      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="mb-12">
          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-1 type-label bg-emerald-500/10 text-emerald-100 rounded-full"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <h1 className="type-headline text-white mb-4">{title}</h1>

          {lead}

          <div className="flex flex-wrap items-center gap-4 type-word text-slate-300">
            <span className="flex items-center gap-1">
              <IconClock size={14} />
              <time dateTime={dateTime}>{dateLine}</time>
            </span>
            <span className="flex items-center gap-1">
              <MakerMark maker="frame" size={14} />
              Frame.dev Team
            </span>
            {readTime && <span>{readTime}</span>}
          </div>
        </header>

        <div className={PROSE_CLASSES}>{children}</div>

        <footer className="mt-16 pt-8 border-t border-slate-700">
          <div className="flex items-center gap-4">
            <MakerMark maker="frame" size={40} />
            <div>
              <p className="type-body text-white"><strong>Frame.dev Team</strong></p>
              <p className="text-slate-200">
                Frame makes SafeOS and AgentOS.{' '}
                <a href="https://frame.dev" target="_blank" rel="noopener noreferrer" className={LINK_CLASSES}>
                  frame.dev
                </a>
              </p>
            </div>
          </div>
        </footer>

        <nav aria-label="More from SafeOS" className="mt-12 flex justify-center gap-4">
          <Link href="/blog" className="link-row">
            All Posts
          </Link>
          <Link href="/about" className="link-row">
            About SafeOS
          </Link>
        </nav>
      </article>
    </div>
  );
}
