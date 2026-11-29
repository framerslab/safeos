/**
 * Blog Index Page
 *
 * Every post from the Frame.dev team, newest first, from the blog's list of
 * posts (./posts), with a line to How it works above them.
 *
 * @module app/blog/page
 */

import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/page-metadata';
import Link from 'next/link';
import { MakerMark } from '@/components/visitor/MakerMark';
import { POSTS, type PostEntry } from './posts';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconFileText,
} from '../../components/icons';

export const metadata: Metadata = pageMetadata({
  title: 'Blog',
  description:
    'How SafeOS Guardian works, part by part: the detection model, the motion and sound checks, Lost and Found, offline storage, the optional server and the tests.',
  path: '/blog/',
});

// =============================================================================
// Components
// =============================================================================

function BlogCard({ post }: { post: PostEntry }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group block p-6 bg-slate-800/50 border border-slate-700 rounded-xl hover:border-emerald-500/50 transition-all duration-200"
    >
      <div className="flex flex-col h-full">
        {/* Tags */}
        <div className="flex flex-wrap gap-2 mb-4">
          {post.tags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-1 text-[0.9375rem] font-medium bg-emerald-500/10 text-emerald-100 rounded-full"
            >
              {tag}
            </span>
          ))}
        </div>

        {/* Title */}
        <h3 className="text-xl font-semibold text-white mb-2 underline-offset-4 group-hover:underline">
          {post.title}
        </h3>

        {/* Excerpt */}
        <p className="text-slate-200 mb-4 flex-grow">{post.description}</p>

        {/* Meta */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-slate-300">
          <span className="flex items-center gap-1">
            <IconClock size={14} />
            {post.date}
          </span>
          <span className="flex items-center gap-1">
            <MakerMark maker="frame" size={14} />
            {post.author}
          </span>
          <span>{post.readTime}</span>
        </div>

        {/* Read More */}
        <div className="mt-4 flex items-center gap-2 text-[#34d399] [html.light_&]:text-[#064e3b] text-base font-medium group-hover:gap-3 transition-all">
          Read article
          <IconChevronRight size={16} />
        </div>
      </div>
    </Link>
  );
}

// =============================================================================
// Main Page
// =============================================================================

export default function BlogPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="flex items-center gap-2 text-slate-300 hover:text-white"
              >
                <IconChevronLeft size={20} />
                <span className="hidden sm:inline">Back</span>
              </Link>
              <div className="flex items-center gap-2">
                <IconFileText size={22} className="text-emerald-400" />
                <h1 className="text-xl font-bold text-white">Blog</h1>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Hero */}
        <div className="text-center mb-12">
          <h2 className="text-3xl font-bold text-white mb-4">
            SafeOS Guardian Blog
          </h2>
          <p className="text-xl text-slate-200 max-w-2xl mx-auto">
            How SafeOS Guardian works and what it runs on your device, from the team at{' '}
            <a
              href="https://frame.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#34d399] [html.light_&]:text-[#064e3b] underline underline-offset-2 hover:decoration-2"
            >
              Frame
            </a>
            , which also makes{' '}
            <a
              href="https://agentos.sh"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#34d399] [html.light_&]:text-[#064e3b] underline underline-offset-2 hover:decoration-2"
            >
              AgentOS
            </a>
            .
          </p>
        </div>

        <p className="text-slate-200 mb-6">
          Every part on one page, with its code and its limits:{' '}
          <Link href="/how-it-works/" className="text-[#34d399] [html.light_&]:text-[#064e3b] underline underline-offset-2 hover:decoration-2">
            How SafeOS watches a room in your browser
          </Link>
          .
        </p>

        {/* Posts Grid */}
        <div className="grid gap-6">
          {POSTS.map((post) => (
            <BlogCard key={post.slug} post={post} />
          ))}
        </div>

        {/* Subscribe CTA */}
        <section className="mt-16 text-center">
          <div className="p-8 bg-gradient-to-br from-emerald-500/10 to-blue-500/10 border border-emerald-500/30 rounded-2xl">
            <h3 className="text-xl font-semibold text-white mb-4">
              The code
            </h3>
            <p className="text-slate-200 mb-6">
              SafeOS&apos;s code is on GitHub. Frame&apos;s other projects are on frame.dev.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="https://github.com/framerslab/safeos"
                target="_blank"
                rel="noopener noreferrer"
                className="key key--outline"
              >
                SafeOS on GitHub
              </a>
              <a
                href="https://frame.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="key key--solid"
              >
                Visit Frame.dev
              </a>
            </div>
          </div>
        </section>

        {/* Links */}
        <div className="mt-12 flex justify-center gap-4">
          <Link
            href="/about"
            className="link-row"
          >
            About SafeOS
          </Link>
          <Link
            href="/faq"
            className="link-row"
          >
            FAQ
          </Link>
        </div>
      </main>
    </div>
  );
}
