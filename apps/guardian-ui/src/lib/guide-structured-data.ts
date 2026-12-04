/**
 * Structured data for a guide
 *
 * One graph a guide: the guide itself, as a HowTo with its steps where it
 * walks through steps and as an article where it explains, its breadcrumb
 * trail, and the organisation that writes and publishes it, named by the same
 * @id as on the home page. The words are the ones the page shows, read from
 * the guides registry.
 *
 * @module lib/guide-structured-data
 */

import { APP_ID, ORGANIZATION, ORGANIZATION_ID, SITE_URL } from './article-structured-data';
import { GUIDES_LAST_CHANGED, GUIDES_PATH, GUIDES_PUBLISHED, GUIDES_TITLE, plainGuideWords, type Guide } from './guides';
import { socialImage } from './page-metadata';

export interface Crumb {
  name: string;
  path: string;
}

/** Home, Guides, then the guide. */
export function guideTrail(guide: Guide): Crumb[] {
  return [
    { name: 'Home', path: '/' },
    { name: GUIDES_TITLE, path: GUIDES_PATH },
    { name: guide.name, path: guide.path },
  ];
}

/** The fragment a step's heading answers to. */
export const stepId = (index: number) => `step-${index + 1}`;

export function guideGraph(guide: Guide) {
  const url = `${SITE_URL}${guide.path}`;
  const image = `${SITE_URL}${guide.socialCard?.src ?? socialImage().url}`;
  const shared = {
    '@id': `${url}#guide`,
    name: guide.h1,
    headline: guide.h1,
    description: guide.description,
    url,
    mainEntityOfPage: url,
    datePublished: GUIDES_PUBLISHED,
    dateModified: GUIDES_LAST_CHANGED,
    inLanguage: 'en',
    isAccessibleForFree: true,
    author: { '@id': ORGANIZATION_ID },
    publisher: { '@id': ORGANIZATION_ID },
    image,
    about: { '@id': APP_ID },
  };
  const main =
    guide.kind === 'HowTo' && guide.steps
      ? {
          '@type': 'HowTo',
          ...shared,
          step: guide.steps.map((step, index) => ({
            '@type': 'HowToStep',
            position: index + 1,
            name: plainGuideWords(step.head),
            text: plainGuideWords(step.body),
            url: `${url}#${stepId(index)}`,
          })),
        }
      : {
          '@type': ['TechArticle', 'Article'],
          ...shared,
          ...(guide.parts ? { articleSection: guide.parts.map((part) => part.title) } : {}),
        };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      main,
      {
        '@type': 'BreadcrumbList',
        itemListElement: guideTrail(guide).map((crumb, index) => ({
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
