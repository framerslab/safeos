/**
 * Structured data for an article
 *
 * One graph for a page written as an article (How it works and the blog's
 * posts): the article itself, its breadcrumb trail and the organisation that
 * writes and publishes it, named by the same @id as on the home page. The
 * dates are the page's own: published on its release day, modified on the
 * day the page-dates record gives it.
 *
 * @module lib/article-structured-data
 */

import { socialImage } from './page-metadata';
import { ORGANIZATION_SAME_AS } from './frame-profiles';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://safeos.sh').replace(/\/+$/, '');
export const ORGANIZATION_ID = 'https://frame.dev/#organization';
export const APP_ID = `${SITE_URL}/#app`;

export interface ArticleData {
  /** The page's address with a trailing slash, for example `/how-it-works/`. */
  path: string;
  /** Article types, the most specific last-resort type first, for example ['TechArticle', 'Article']. */
  types: string[];
  headline: string;
  description: string;
  /** YYYY-MM-DD */
  published: string;
  /** YYYY-MM-DD */
  modified: string;
  sections?: string[];
  /** Home first, the page last; each with its address. */
  trail: { name: string; path: string }[];
}

/** The organisation, as the home page describes it, so its @id resolves on this page too. */
export const ORGANIZATION = {
  '@type': 'Organization',
  '@id': ORGANIZATION_ID,
  name: 'Frame',
  url: 'https://frame.dev',
  email: 'team@frame.dev',
  sameAs: [...ORGANIZATION_SAME_AS],
};

/**
 * The data as JSON for a `<script type="application/ld+json">`. Each "<" is
 * written as \u003c, so a "</script>" in a title, an answer or a crumb cannot
 * end the script early; JSON reads \u003c back as "<".
 */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function articleGraph(data: ArticleData) {
  const url = `${SITE_URL}${data.path}`;
  const card = socialImage();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': data.types,
        '@id': `${url}#article`,
        headline: data.headline,
        description: data.description,
        url,
        mainEntityOfPage: url,
        datePublished: data.published,
        dateModified: data.modified,
        inLanguage: 'en',
        isAccessibleForFree: true,
        author: { '@id': ORGANIZATION_ID },
        publisher: { '@id': ORGANIZATION_ID },
        image: `${SITE_URL}${card.url}`,
        ...(data.sections ? { articleSection: data.sections } : {}),
        about: { '@id': APP_ID },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: data.trail.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: `${SITE_URL}${crumb.path}`,
        })),
      },
      ORGANIZATION,
    ],
  };
}

/**
 * A breadcrumb trail on its own, for a page that is not an article (the use
 * pages): Home first, the page last, each with its whole address.
 */
export function breadcrumbList(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: `${SITE_URL}${crumb.path}`,
        })),
      },
    ],
  };
}
