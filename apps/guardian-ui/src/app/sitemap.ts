/**
 * Dynamic sitemap.xml generation
 *
 * Every public page, the use pages and the guides among them, and every post the blog builds, each with the day the
 * page-dates record (lib/page-last-changed) holds for its last change. A page
 * with no entry there has no day to give, and the sitemap's test fails.
 *
 * @module app/sitemap
 */

import { MetadataRoute } from 'next';
import { POSTS } from './blog/posts';
import { CONTACT_PATH } from '@/lib/contact';
import { GUIDES, GUIDES_PATH } from '@/lib/guides';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import { USES, USES_PATH } from '@/lib/uses';

// A static export builds this file once. On Next.js 15 a route handler, as this
// file is, is built static only when it says so, and with output 'export' the
// build stops without it
// (https://nextjs.org/docs/app/guides/upgrading/version-15#route-handlers-1).
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://safeos.sh').replace(/\/+$/, '');
  // The page-dates record names a page without its closing slash.
  const lastChanged = (path: string) => new Date(`${PAGE_LAST_CHANGED[path === '/' ? path : path.replace(/\/+$/, '')]}T00:00:00Z`);

  const url = (path: string) => {
    const pathname = path.startsWith('/') ? path : `/${path}`;
    const withTrailingSlash = pathname === '/' ? '/' : pathname.endsWith('/') ? pathname : `${pathname}/`;
    return `${siteUrl}${withTrailingSlash}`;
  };

  const staticPages: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
    priority: number;
  }> = [
    { path: '/', changeFrequency: 'weekly', priority: 1 },
    { path: '/how-it-works', changeFrequency: 'monthly', priority: 0.8 },
    // The uses page and each use's page, from the uses registry.
    { path: USES_PATH, changeFrequency: 'monthly', priority: 0.7 },
    ...USES.map(({ path }) => ({ path, changeFrequency: 'monthly' as const, priority: 0.7 })),
    // The guides' index and each guide's own page, from the guides registry.
    { path: GUIDES_PATH, changeFrequency: 'monthly', priority: 0.7 },
    ...GUIDES.map(({ path }) => ({ path, changeFrequency: 'monthly' as const, priority: 0.7 })),
    { path: '/about', changeFrequency: 'monthly', priority: 0.7 },
    { path: CONTACT_PATH, changeFrequency: 'yearly', priority: 0.5 },
    { path: '/faq', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/help', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/blog', changeFrequency: 'weekly', priority: 0.8 },
    { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
    { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
    { path: '/help/integrations', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/help/integrations/telegram', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/help/integrations/push', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/help/integrations/twilio', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/help/integrations/resend', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/help/integrations/ollama', changeFrequency: 'monthly', priority: 0.4 },
  ];

  // The posts the blog builds, from the same list as its pages, so the
  // sitemap never lists a missing page.
  return [
    ...staticPages.map((p) => ({
      url: url(p.path),
      lastModified: lastChanged(p.path),
      changeFrequency: p.changeFrequency,
      priority: p.priority,
    })),
    ...POSTS.map(({ slug }) => ({
      url: url(`/blog/${slug}`),
      lastModified: lastChanged(`/blog/${slug}`),
      changeFrequency: 'yearly' as const,
      priority: 0.6,
    })),
  ];
}
