/**
 * The sound sections quote the app's line on watching and listening to others
 *
 * How it works' section on the motion and sound checks and the post on
 * motion and sound levels say that the microphone's sound is read as a level
 * and kept nowhere. Each also quotes, word for word, the line the app shows
 * in its notice before the first watch (lib/alert-pictures/words ASK_LINE):
 * ask before you watch or listen to another adult, and laws on recording
 * sound differ by place. The test fails when a page drops the line or quotes
 * words the app no longer shows.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import HowItWorksPage from '@/app/how-it-works/page';
import BlogArticlePage from '@/app/blog/[slug]/page';
import { ASK_LINE } from '@/lib/alert-pictures/words';

// next/image reads the browser's address, which this server render has none of.
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

/** The page's words as a reader sees them: tags dropped, spaces folded, entities read. */
function words(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

const QUOTED = `“${ASK_LINE.replace(/\.$/, '')}”`;

describe.each([
  ['/how-it-works/', () => renderToStaticMarkup(<HowItWorksPage />)],
  [
    '/blog/webcam-motion-detection-javascript/',
    async () => renderToStaticMarkup(await BlogArticlePage({ params: Promise.resolve({ slug: 'webcam-motion-detection-javascript' }) })),
  ],
])('%s', (_name, render) => {
  it("quotes the app's line on watching and listening to another adult", async () => {
    expect(words(await render())).toContain(QUOTED);
  });
});
