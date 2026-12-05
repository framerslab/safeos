/**
 * How it works and the posts cite the code as it stands at their commit
 *
 * The page and each post link files and lines of this repository at one
 * commit, and the posts quote lines of those files. Every quoted excerpt is
 * read back from the file at the commit its link names, and the lines it
 * cites hold the quoted text, as the blog's first post is held to its source
 * (blog-model.test.tsx). Every other link to lines opens a file that exists at
 * its commit and holds those lines. No link opens a moving branch.
 *
 * The commits are read with git (helpers/source-at-commit).
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HowItWorksPage from '@/app/how-it-works/page';
import BlogArticlePage from '@/app/blog/[slug]/page';
import { kindAt, linesAt, parseSourceLink as parseLink } from './helpers/source-at-commit';

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

// A commit a shallow checkout lacks is fetched once, which can take longer than a test's usual five seconds.
jest.setTimeout(180_000);

const SOURCE = 'https://github.com/framerslab/safeos/';

const POSTS = [
  'object-detection-in-the-browser',
  'webcam-motion-detection-javascript',
  'image-similarity-by-colour-and-edges',
  'how-a-pwa-works-offline',
  'self-hosted-camera-ai-ollama',
  'playwright-fake-camera-ci',
] as const;

// A post's page awaits its params, as Next.js 15 hands them (a Promise), so its markup is read in beforeAll.
const PAGES: Array<{ name: string; html: () => string | Promise<string>; excerpts: boolean }> = [
  { name: '/how-it-works/', html: () => renderToStaticMarkup(<HowItWorksPage />), excerpts: false },
  ...POSTS.map((slug) => ({
    name: `/blog/${slug}/`,
    html: async () => renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug }) })),
    excerpts: true,
  })),
  {
    name: '/blog/how-safeos-guardian-works/',
    html: async () => renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug: 'how-safeos-guardian-works' }) })),
    excerpts: false,
  },
];

function unescapeHtml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function dedent(lines: string[]): string {
  const indents = lines.filter((line) => line.trim() !== '').map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(cut)).join('\n');
}

function codeLinks(html: string): string[] {
  return Array.from(html.matchAll(/href="([^"]+)"/g), (m) => unescapeHtml(m[1])).filter((href) => href.startsWith(SOURCE));
}

function excerpts(html: string): Array<{ text: string; href: string }> {
  return Array.from(
    html.matchAll(/<figure[^>]*>\s*<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>\s*<figcaption[^>]*>\s*<a href="([^"]+)"/g),
    (m) => ({ text: unescapeHtml(m[1]), href: unescapeHtml(m[2]) }),
  );
}

describe.each(PAGES)('$name', ({ html: render, excerpts: quotes }) => {
  let html = '';
  beforeAll(async () => {
    html = await render();
  });

  it('links the code only at a commit, never at a branch', () => {
    const links = codeLinks(html).filter((href) => /\/(blob|tree)\//.test(href));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      const link = parseLink(href);
      expect({ href, parsed: link !== null }).toEqual({ href, parsed: true });
      expect({ href, sha: /^[0-9a-f]{40}$/.test(link?.sha ?? '') }).toEqual({ href, sha: true });
    }
  });

  it('opens a file that exists at its commit and holds the lines it names', () => {
    for (const href of codeLinks(html)) {
      const link = parseLink(href);
      if (!link) continue;
      const kind = kindAt(link.sha, link.file);
      expect({ href, kind }).toEqual({ href, kind: link.mode === 'tree' ? 'tree' : 'blob' });
      if (link.from === undefined) continue;
      const count = linesAt(link.sha, link.file).length;
      expect({ href, inside: link.from >= 1 && (link.to ?? link.from) >= link.from && (link.to ?? link.from) <= count }).toEqual({
        href,
        inside: true,
      });
    }
  });

  if (quotes) {
    it('quotes each excerpt as the cited lines stand at its commit', () => {
      const found = excerpts(html);
      expect(found.length).toBeGreaterThan(0);
      for (const { text, href } of found) {
        const link = parseLink(href);
        expect({ href, parsed: link !== null && link.from !== undefined }).toEqual({ href, parsed: true });
        if (!link || link.from === undefined) continue;
        const cited = dedent(linesAt(link.sha, link.file).slice(link.from - 1, link.to));
        expect({ href, quoted: text.replace(/\s+$/, '') }).toEqual({ href, quoted: cited.replace(/\s+$/, '') });
      }
    });
  }
});
