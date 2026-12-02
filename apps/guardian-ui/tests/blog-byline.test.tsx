/**
 * The blog is signed by the team
 *
 * The blog's page and every post name the Frame.dev Team as the author, in the
 * byline, the page's metadata and the sign-off. The structured data names
 * Frame, the team's company, as author and publisher by the home page's @id.
 * No post speaks as one person.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BlogPage from '@/app/blog/page';
import BlogArticlePage, { generateMetadata, generateStaticParams } from '@/app/blog/[slug]/page';

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

const TEAM = 'Frame.dev Team';
const slugs = generateStaticParams().map(({ slug }) => slug);

it('names the team on the blog page and no person', () => {
  const html = renderToStaticMarkup(<BlogPage />);
  expect(html).toContain(TEAM);
  expect(html).toContain('/logos/frame-icon-dark.svg');
  expect(html).not.toMatch(/Johnny|First-person/);
});

it.each(slugs)('signs %s as the team, for readers and for search engines', async (slug) => {
  const html = renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug }) }));
  expect(html).toContain(`The ${TEAM}`);
  expect(html).toContain('"author":{"@id":"https://frame.dev/#organization"}');
  expect(html).toContain('"@id":"https://frame.dev/#organization","name":"Frame"');
  expect(html).not.toMatch(/Johnny|\bI&#x27;m\b/);
  expect(((await generateMetadata({ params: Promise.resolve({ slug }) })).openGraph as { authors?: string[] }).authors).toEqual([TEAM]);
});
