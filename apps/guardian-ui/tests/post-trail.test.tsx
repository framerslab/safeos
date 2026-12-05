/**
 * A post's trail ends at the post
 *
 * The article frame marks its last crumb, the page itself, as the current
 * page. Each post's trail reads Home, Blog and the post's title, the title
 * marked aria-current="page", the same three steps as its structured data.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BlogArticlePage from '@/app/blog/[slug]/page';
import { POSTS } from '@/app/blog/posts';

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/›/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}

it.each(POSTS.map((post) => [post.slug, post.title]))('%s ends its trail at its title, the current page', async (slug, title) => {
  const html = renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug }) }));
  const trail = /<nav aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
  const crumbs = Array.from(trail.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g), (m) => text(m[1]));
  expect(crumbs).toEqual(['Home', 'Blog', title]);
  const current = Array.from(trail.matchAll(/<span[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/span>/g), (m) => text(m[1]));
  expect(current).toEqual([title]);
});
