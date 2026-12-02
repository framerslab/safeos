/**
 * A page's structured data stays inside its script
 *
 * The post page prints its JSON-LD in a script element. A "<" in a title,
 * a description or a crumb is written as <, so "</script>" in any of
 * them cannot end the script and spill the rest as the page's markup; the
 * data reads back the same.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BlogArticlePage from '@/app/blog/[slug]/page';

const TITLE = 'Frames </script><p id="spilled">out of the script</p>';

jest.mock('@/app/blog/posts', () => {
  const actual = jest.requireActual('@/app/blog/posts');
  return {
    ...actual,
    postBySlug: (slug: string) => {
      const post = actual.postBySlug(slug);
      return post && { ...post, title: TITLE, description: `${post.description} </script>` };
    },
  };
});

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

it('writes a "<" in a post title as \\u003c, so the title stays in the JSON-LD', async () => {
  const { POSTS } = jest.requireActual('@/app/blog/posts');
  const html = renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug: POSTS[0].slug }) }));
  const script = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  expect(script).not.toContain('<');
  // The page's one script ends once: a "</script>" in the data would end it again.
  expect(html.split('</script>')).toHaveLength(2);
  const data = JSON.parse(script) as { '@graph': Record<string, unknown>[] };
  expect(data['@graph'][0].headline).toBe(TITLE);
});
