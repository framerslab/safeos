/**
 * How it works, the posts and the FAQ print their structured data and canonical address
 *
 * Each page sets its canonical address, and prints one JSON-LD graph in the
 * served HTML:
 * - How it works: a TechArticle that is also an Article, with a
 *   BreadcrumbList of Home and How it works;
 * - each post: a BlogPosting that is also a TechArticle, with a
 *   BreadcrumbList of Home, Blog and the post;
 * - the FAQ: a FAQPage of every question the page shows, with a
 *   BreadcrumbList of Home and FAQ.
 * An article names Frame as author and publisher by the home page's @id, and
 * gives as its last change the day the page-dates record holds for it.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HowItWorksPage, { metadata as howItWorksMetadata } from '@/app/how-it-works/page';
import BlogArticlePage, { generateMetadata as postMetadata } from '@/app/blog/[slug]/page';
import FAQLayout, { metadata as faqMetadata } from '@/app/faq/layout';
import FAQPage from '@/app/faq/page';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

const SITE = 'https://safeos.sh';
const FRAME = { '@id': 'https://frame.dev/#organization' };

const POSTS = [
  'object-detection-in-the-browser',
  'webcam-motion-detection-javascript',
  'image-similarity-by-colour-and-edges',
  'how-a-pwa-works-offline',
  'self-hosted-camera-ai-ollama',
  'playwright-fake-camera-ci',
  'how-safeos-guardian-works',
] as const;

type Node = Record<string, unknown>;

function graphOf(html: string): Node[] {
  const scripts = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => m[1]);
  expect(scripts).toHaveLength(1);
  const data = JSON.parse(scripts[0]) as { '@context': string; '@graph': Node[] };
  expect(data['@context']).toBe('https://schema.org');
  return data['@graph'];
}

function typed(graph: Node[], type: string): Node[] {
  return graph.filter((node) => ([] as unknown[]).concat(node['@type']).includes(type));
}

function trailOf(graph: Node[]) {
  const lists = typed(graph, 'BreadcrumbList');
  expect(lists).toHaveLength(1);
  return (lists[0].itemListElement as Node[]).map((item) => [item.position, item.name, item.item]);
}

function h1Of(html: string): string {
  const found = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  expect(found).not.toBeNull();
  return (found?.[1] ?? '').replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').trim();
}

function expectArticle(graph: Node[], url: string, types: string[], headline: string, modified: string) {
  const articles = graph.filter((node) => types.every((type) => ([] as unknown[]).concat(node['@type']).includes(type)));
  expect(articles).toHaveLength(1);
  const article = articles[0];
  expect(article['@id']).toBe(`${url}#article`);
  expect(article.url).toBe(url);
  expect(article.mainEntityOfPage).toBe(url);
  expect(article.headline).toBe(headline);
  expect(article.author).toEqual(FRAME);
  expect(article.publisher).toEqual(FRAME);
  expect(article.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(article.dateModified).toBe(modified);
  expect(typed(graph, 'Organization').map((node) => node['@id'])).toEqual([FRAME['@id']]);
}

describe('How it works', () => {
  const html = renderToStaticMarkup(<HowItWorksPage />);

  it('sets its canonical address', () => {
    expect(howItWorksMetadata.alternates?.canonical).toBe('/how-it-works/');
  });

  it('prints a TechArticle with its trail, its maker and its last change', () => {
    const graph = graphOf(html);
    expect(PAGE_LAST_CHANGED['/how-it-works']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expectArticle(graph, `${SITE}/how-it-works/`, ['TechArticle', 'Article'], h1Of(html), PAGE_LAST_CHANGED['/how-it-works']);
    expect(trailOf(graph)).toEqual([
      [1, 'Home', `${SITE}/`],
      [2, 'How it works', `${SITE}/how-it-works/`],
    ]);
  });
});

describe.each(POSTS)('the post %s', (slug) => {
  // The page awaits its params, as Next.js 15 hands them (a Promise), so its markup is read in beforeAll.
  let html = '';
  beforeAll(async () => {
    html = renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug }) }));
  });

  it('sets its canonical address', async () => {
    expect((await postMetadata({ params: Promise.resolve({ slug }) })).alternates?.canonical).toBe(`/blog/${slug}/`);
  });

  it('prints a BlogPosting that is a TechArticle, with its trail, its maker and its last change', () => {
    const graph = graphOf(html);
    const title = h1Of(html);
    expect(PAGE_LAST_CHANGED[`/blog/${slug}`]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expectArticle(graph, `${SITE}/blog/${slug}/`, ['BlogPosting', 'TechArticle'], title, PAGE_LAST_CHANGED[`/blog/${slug}`]);
    expect(trailOf(graph)).toEqual([
      [1, 'Home', `${SITE}/`],
      [2, 'Blog', `${SITE}/blog/`],
      [3, title, `${SITE}/blog/${slug}/`],
    ]);
  });
});

describe('the FAQ', () => {
  const html = renderToStaticMarkup(
    <FAQLayout>
      <FAQPage />
    </FAQLayout>,
  );

  it('sets its canonical address', () => {
    expect(faqMetadata.alternates?.canonical).toBe('/faq/');
  });

  it('prints a FAQPage of every question the page shows, and its trail', () => {
    const graph = graphOf(html);
    const pages = typed(graph, 'FAQPage');
    expect(pages).toHaveLength(1);
    const shown = Array.from(html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g), (m) =>
      m[1].replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim(),
    );
    const marked = (pages[0].mainEntity as Node[]).map((question) => question.name);
    expect(shown.length).toBeGreaterThan(0);
    expect(marked).toEqual(shown);
    for (const question of pages[0].mainEntity as Node[]) {
      expect(question['@type']).toBe('Question');
      const answer = question.acceptedAnswer as Node;
      expect(answer['@type']).toBe('Answer');
      expect(String(answer.text).length).toBeGreaterThan(40);
    }
    expect(trailOf(graph)).toEqual([
      [1, 'Home', `${SITE}/`],
      [2, 'FAQ', `${SITE}/faq/`],
    ]);
  });
});
