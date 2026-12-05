/**
 * Dynamic robots.txt generation
 *
 * @module app/robots
 */

import { MetadataRoute } from 'next';

// A static export builds this file once. On Next.js 15 a route handler, as this
// file is, is built static only when it says so, and with output 'export' the
// build stops without it
// (https://nextjs.org/docs/app/guides/upgrading/version-15#route-handlers-1).
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://safeos.sh').replace(/\/+$/, '');

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // The app's own pages are not listed here: each carries a noindex
        // tag, and a crawler that may not fetch a page never reads its tag.
        // The old addresses that forward are not listed either: each carries
        // a noindex tag.
        disallow: ['/api/', '/admin/', '/export/', '/webhooks/', '/private/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
