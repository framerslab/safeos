/**
 * Blog Article Page
 *
 * One post, from the blog's list of posts (../posts), on the article frame
 * How it works uses too: the trail Home, Blog and the post, the title, the day
 * and the team's byline, the post, its sign-off and the team's footer. The
 * page prints the post's structured data: a BlogPosting that is also a
 * TechArticle, with its trail, Frame as author and publisher, and the day the
 * page-dates record holds for its last change.
 *
 * @module app/blog/[slug]/page
 */

import Link from 'next/link';
import type { Metadata } from 'next';
import { ArticleFrame } from '@/components/article/ArticleFrame';
import { articleGraph, jsonLd } from '@/lib/article-structured-data';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import { pageMetadata } from '@/lib/page-metadata';
import { POSTS, postBySlug, postDay } from '../posts';

// =============================================================================
// Static Params for Export
// =============================================================================

export function generateStaticParams() {
  return POSTS.map((post) => ({ slug: post.slug }));
}

/** The day the post's words last changed, from the page-dates record; its own day until then. */
function lastChanged(slug: string, published: string): string {
  return PAGE_LAST_CHANGED[`/blog/${slug}`] ?? published;
}

/**
 * The route's params. Next.js 15 hands a page and its generateMetadata the
 * params as a Promise (https://nextjs.org/docs/app/guides/upgrading/version-15#params--searchparams).
 */
type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const post = postBySlug((await params).slug);

  if (!post) {
    return {
      title: 'Post Not Found',
      robots: { index: false, follow: false },
    };
  }

  return pageMetadata({
    title: post.title,
    description: post.description,
    keywords: post.tags,
    path: `/blog/${post.slug}/`,
    type: 'article',
    publishedTime: `${postDay(post)}T00:00:00Z`,
    authors: [post.author],
  });
}

// =============================================================================
// Main Page
// =============================================================================

export default async function BlogArticlePage({ params }: { params: Params }) {
  const post = postBySlug((await params).slug);

  if (!post) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center">
        <div className="text-center">
          <h1 className="type-headline text-white mb-4">Post Not Found</h1>
          <p className="text-slate-400 mb-8">
            The blog post you&apos;re looking for doesn&apos;t exist.
          </p>
          <Link
            href="/blog"
            className="key key--solid"
          >
            Back to Blog
          </Link>
        </div>
      </div>
    );
  }

  const path = `/blog/${post.slug}/`;
  const published = postDay(post);
  const graph = articleGraph({
    path,
    types: ['BlogPosting', 'TechArticle'],
    headline: post.title,
    description: post.description,
    published,
    modified: lastChanged(post.slug, published),
    trail: [
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog/' },
      { name: post.title, path },
    ],
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(graph) }} />
      <ArticleFrame
        trail={[{ name: 'Home', href: '/' }, { name: 'Blog', href: '/blog/' }, { name: post.title }]}
        title={post.title}
        dateLine={post.date}
        dateTime={published}
        readTime={post.readTime}
        tags={post.tags}
      >
        {post.content}
        <p>{`\u2014 The ${post.author}`}</p>
      </ArticleFrame>
    </>
  );
}
