// Shared, browser-safe constants for the docs site, its SEO metadata and its page actions.

/** Canonical production origin of the docs (sitemap, canonical links, og:url, Markdown copies). */
export const SITE = 'https://egeominotti.github.io/bunqueue-dashboard/docs';
export const SITE_NAME = 'bunqueue dashboard';
export const SITE_DESCRIPTION =
  'Documentation for bunqueue dashboard, the open-source web dashboard for Bunqueue: watch queues and jobs live, fix failed jobs, and run the Bunqueue server from your browser.';
export const APP_URL = 'https://egeominotti.github.io/bunqueue-dashboard/';
export const REPO_URL = 'https://github.com/egeominotti/bunqueue-dashboard';
export const NPM_URL = 'https://www.npmjs.com/package/bunqueue-dashboard';
export const OG_IMAGE = `${SITE}/og.png`;

/** Clean URL path of a page, such as `/guide/queues` or `/deploy/`, from its source file. */
export function pagePath(relativePath: string): string {
  return `/${relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')}`;
}

/**
 * Path of the Markdown copy that vitepress-plugin-llms writes for a page:
 * `guide/queues.md` stays as is and `deploy/index.md` becomes `deploy.md`.
 */
export function markdownPath(relativePath: string): string {
  if (relativePath === 'index.md') return '/index.md';
  return `/${relativePath.replace(/\/index\.md$/, '.md')}`;
}
