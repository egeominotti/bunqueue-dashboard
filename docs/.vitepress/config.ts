import { defineConfig } from 'vitepress';
import { createLlmsPlugin } from './llms.ts';
import { configureMarkdown } from './markdown.ts';
import { siteHead, transformPageData } from './seo.ts';
import { SITE, SITE_DESCRIPTION, SITE_NAME } from './site.ts';
import { createThemeConfig } from './themeConfig.ts';

// Served at the repo root in dev and preview, and under the Pages sub-path in CI
// (pages.yml sets DOCS_BASE=/bunqueue-dashboard/docs/). Must end with a slash.
const base = process.env.DOCS_BASE || '/';

export default defineConfig({
  base,
  lang: 'en-US',
  title: SITE_NAME,
  titleTemplate: `:title | ${SITE_NAME}`,
  description: SITE_DESCRIPTION,
  cleanUrls: true,
  lastUpdated: true,
  // README.md is the GitHub-facing index; AGENTS.md is for AI agents; index.md is the site home.
  srcExclude: ['README.md', 'AGENTS.md', 'superpowers/**'],
  sitemap: { hostname: `${SITE}/` },
  head: siteHead(base),
  transformPageData,
  markdown: {
    config: configureMarkdown,
    theme: { light: 'github-light', dark: 'github-dark' },
    image: { lazyLoading: true },
    languages: ['ts', 'js', 'bash', 'json', 'jsonc', 'html', 'css', 'yaml', 'docker', 'powershell'],
  },
  vite: {
    build: {
      // VitePress and Mermaid intentionally ship two lazy framework chunks below this ceiling.
      chunkSizeWarningLimit: 800,
    },
    plugins: [createLlmsPlugin()],
  },
  themeConfig: createThemeConfig(),
});
