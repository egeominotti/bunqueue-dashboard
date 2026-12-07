import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HeadConfig, PageData, TransformPageContext } from 'vitepress';
import pkg from '../../package.json' with { type: 'json' };
import {
  APP_URL,
  NPM_URL,
  OG_IMAGE,
  REPO_URL,
  SITE,
  SITE_DESCRIPTION,
  SITE_NAME,
  pagePath,
} from './site.ts';

const OG_ALT = 'bunqueue dashboard: the web dashboard for Bunqueue';

/** Head tags shared by every page. Per-page tags come from transformPageData. */
export function siteHead(base: string): HeadConfig[] {
  return [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['link', { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` }],
    ['meta', { name: 'theme-color', media: '(prefers-color-scheme: light)', content: '#ffffff' }],
    ['meta', { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: '#070a0f' }],
    ['meta', { name: 'author', content: 'Egeo Minotti' }],
    [
      'meta',
      {
        name: 'robots',
        content: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      },
    ],
    ['meta', { property: 'og:site_name', content: `${SITE_NAME} docs` }],
    ['meta', { property: 'og:locale', content: 'en_US' }],
    ['meta', { property: 'og:image', content: OG_IMAGE }],
    ['meta', { property: 'og:image:type', content: 'image/png' }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: OG_ALT }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE }],
    ['meta', { name: 'twitter:image:alt', content: OG_ALT }],
    // An index of every page for AI tools (https://llmstxt.org).
    ['link', { rel: 'alternate', type: 'text/plain', title: 'llms.txt', href: `${base}llms.txt` }],
  ];
}

/** Breadcrumb section of a page, by URL prefix: only sections that have a landing page. */
function sectionOf(path: string): { name: string; url: string } | undefined {
  if (path.startsWith('/guide/')) return { name: 'User Guide', url: `${SITE}/user-guide` };
  if (path.startsWith('/deploy/') && path !== '/deploy/') return { name: 'Deploy', url: `${SITE}/deploy/` };
  return undefined;
}

/** Plain text of a Markdown fragment, for structured data. */
function plain(markdown: string): string {
  return markdown
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Question and answer pairs from the home page's "Questions" section. */
function homeFaq(source: string): { question: string; answer: string }[] {
  const start = source.indexOf('\n## Questions');
  if (start < 0) return [];
  const section = source.slice(start + 1).split(/\n## /)[0];
  return section
    .split(/\n### /)
    .slice(1)
    .map((block) => {
      const [question, ...rest] = block.split('\n');
      return { question: plain(question), answer: plain(rest.join(' ')) };
    })
    .filter((item) => item.question && item.answer);
}

/** Canonical URL, social tags, a Markdown alternate and a schema.org graph for each page. */
export function transformPageData(pageData: PageData, context: TransformPageContext): void {
  const path = pagePath(pageData.relativePath);
  const isHome = path === '/';
  const canonical = isHome ? `${SITE}/` : `${SITE}${path}`;
  const title = pageData.frontmatter.title || pageData.title || SITE_NAME;
  const fullTitle = isHome ? title : `${title} | ${SITE_NAME}`;
  const description = pageData.frontmatter.description || pageData.description || SITE_DESCRIPTION;
  const modified = pageData.lastUpdated ? new Date(pageData.lastUpdated).toISOString() : undefined;

  pageData.frontmatter.head ??= [];
  pageData.frontmatter.head.push(
    ['link', { rel: 'canonical', href: canonical }],
    ['meta', { name: 'description', content: description }],
    ['meta', { property: 'og:type', content: isHome ? 'website' : 'article' }],
    ['meta', { property: 'og:url', content: canonical }],
    ['meta', { property: 'og:title', content: fullTitle }],
    ['meta', { property: 'og:description', content: description }],
    ['meta', { name: 'twitter:title', content: fullTitle }],
    ['meta', { name: 'twitter:description', content: description }]
  );
  if (modified && !isHome) {
    pageData.frontmatter.head.push(['meta', { property: 'article:modified_time', content: modified }]);
  }

  const person = { '@id': `${SITE}/#person` };
  const website = { '@id': `${SITE}/#website` };
  const software = { '@id': `${SITE}/#software` };
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      url: `${SITE}/`,
      name: `${SITE_NAME} docs`,
      description: SITE_DESCRIPTION,
      inLanguage: 'en-US',
      publisher: person,
      about: software,
    },
    {
      '@type': 'Person',
      '@id': `${SITE}/#person`,
      name: 'Egeo Minotti',
      url: 'https://github.com/egeominotti',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE}/#software`,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      applicationCategory: 'DeveloperApplication',
      applicationSubCategory: 'Job queue dashboard',
      operatingSystem: 'Linux, macOS, Windows, Docker, Kubernetes',
      softwareVersion: pkg.version,
      url: APP_URL,
      downloadUrl: `${REPO_URL}/releases/latest`,
      installUrl: `${SITE}/quickstart`,
      softwareHelp: `${SITE}/`,
      image: OG_IMAGE,
      screenshot: OG_IMAGE,
      author: person,
      license: 'https://opensource.org/licenses/MIT',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      sameAs: [REPO_URL, NPM_URL],
    },
    {
      '@type': isHome ? 'WebPage' : 'TechArticle',
      '@id': `${canonical}#page`,
      url: canonical,
      name: fullTitle,
      headline: title,
      description,
      inLanguage: 'en-US',
      isPartOf: website,
      about: software,
      image: OG_IMAGE,
      author: person,
      publisher: person,
      ...(modified ? { dateModified: modified } : {}),
      ...(isHome ? {} : { breadcrumb: { '@id': `${canonical}#breadcrumb` } }),
    },
  ];

  if (!isHome) {
    const section = sectionOf(path);
    const crumbs = [
      { name: 'Docs', item: `${SITE}/` },
      ...(section ? [{ name: section.name, item: section.url }] : []),
      { name: title, item: canonical },
    ];
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: crumb.item,
      })),
    });
  } else {
    const faq = homeFaq(readFileSync(join(context.siteConfig.srcDir, pageData.relativePath), 'utf8'));
    if (faq.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${SITE}/#faq`,
        mainEntity: faq.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      });
    }
  }

  pageData.frontmatter.head.push([
    'script',
    { type: 'application/ld+json' },
    JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }),
  ]);
}
