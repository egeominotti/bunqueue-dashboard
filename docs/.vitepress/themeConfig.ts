import type { DefaultTheme } from 'vitepress';
import { APP_URL, REPO_URL } from './site.ts';

/**
 * Navigation. The sidebar starts with getting started and deploying, then lists the
 * dashboard's screens in the same groups and order as the app's own sidebar, then
 * the reference pages. Every group can fold; the appendix starts folded.
 */
export function createThemeConfig(): DefaultTheme.Config {
  return {
    siteTitle: 'bunqueue dashboard',
    nav: [
      { text: 'Quickstart', link: '/quickstart' },
      { text: 'Guide', link: '/user-guide', activeMatch: '^/(user-guide|guide/)' },
      { text: 'Deploy', link: '/deploy/', activeMatch: '^/deploy/' },
      {
        text: 'Reference',
        activeMatch:
          '^/(configuration|troubleshooting|known-issues|api-mapping|architecture|agent|pages|components|development|testing)',
        items: [
          {
            items: [
              { text: 'Configuration', link: '/configuration' },
              { text: 'Troubleshooting', link: '/troubleshooting' },
              { text: 'Known issues', link: '/known-issues' },
            ],
          },
          {
            items: [
              { text: 'API mapping', link: '/api-mapping' },
              { text: 'Architecture', link: '/architecture' },
              { text: 'Control agent', link: '/agent' },
              { text: 'Pages and routes', link: '/pages' },
              { text: 'Components and stores', link: '/components' },
            ],
          },
          {
            items: [
              { text: 'Development', link: '/development' },
              { text: 'Testing', link: '/testing' },
            ],
          },
        ],
      },
      { text: 'AI tools', link: '/ai' },
      { text: 'Live demo', link: APP_URL, target: '_blank', rel: 'noreferrer' },
    ],
    sidebar: [
      {
        text: 'Get started',
        collapsed: false,
        items: [
          { text: 'Quickstart', link: '/quickstart' },
          { text: 'User Guide', link: '/user-guide' },
          { text: 'Configuration', link: '/configuration' },
          { text: 'Troubleshooting', link: '/troubleshooting' },
          { text: 'AI tools', link: '/ai' },
        ],
      },
      {
        text: 'Deploy',
        collapsed: false,
        items: [
          { text: 'Choose a setup', link: '/deploy/' },
          { text: 'Docker', link: '/deploy/docker' },
          { text: 'Kubernetes', link: '/deploy/kubernetes' },
          { text: 'PM2 and systemd', link: '/deploy/pm2' },
          { text: 'Hosting platforms', link: '/deploy/platforms' },
        ],
      },
      {
        text: 'Home',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/guide/overview' },
          { text: 'Fleet', link: '/guide/fleet' },
        ],
      },
      {
        text: 'Queues',
        collapsed: false,
        items: [
          { text: 'Queues', link: '/guide/queues' },
          { text: 'Jobs', link: '/guide/jobs' },
          { text: 'Search and failures', link: '/guide/native-operations' },
          { text: 'Dead Letter Queue', link: '/guide/dlq' },
          { text: 'Cron Jobs', link: '/guide/cron' },
        ],
      },
      {
        text: 'Workflow',
        collapsed: false,
        items: [
          { text: 'Workflow Engine', link: '/guide/workflows' },
          { text: 'Job Flows', link: '/guide/flows' },
        ],
      },
      {
        text: 'Monitoring',
        collapsed: false,
        items: [
          { text: 'Metrics', link: '/guide/metrics' },
          { text: 'Workers', link: '/guide/workers' },
          { text: 'Relay', link: '/guide/relay' },
          { text: 'Logs', link: '/guide/logs' },
          { text: 'Alerts', link: '/guide/alerts' },
        ],
      },
      {
        text: 'Control',
        collapsed: false,
        items: [
          { text: 'Server', link: '/guide/server' },
          { text: 'Add Job', link: '/guide/add-job' },
          { text: 'Bulk Add', link: '/guide/bulk-add' },
          { text: 'Job Inspector', link: '/guide/job-inspector' },
          { text: 'Queue Control', link: '/guide/queue-control' },
          { text: 'DLQ Control', link: '/guide/dlq-control' },
          { text: 'Webhooks', link: '/guide/webhooks' },
          { text: 'Diagnostics', link: '/guide/diagnostics' },
          { text: 'Benchmark', link: '/guide/benchmark' },
        ],
      },
      {
        text: 'Management',
        collapsed: false,
        items: [
          { text: 'Database', link: '/guide/database' },
          { text: 'MCP', link: '/guide/mcp' },
          { text: 'Usage', link: '/guide/usage' },
          { text: 'S3 Backup', link: '/guide/s3' },
          { text: 'Audit log and read-only', link: '/guide/audit' },
          { text: 'Settings', link: '/guide/settings' },
        ],
      },
      {
        text: 'Reference',
        collapsed: false,
        items: [
          { text: 'Known issues', link: '/known-issues' },
          { text: 'API mapping', link: '/api-mapping' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Control agent', link: '/agent' },
          { text: 'Pages and routes', link: '/pages' },
          { text: 'Components and stores', link: '/components' },
        ],
      },
      {
        text: 'Contribute',
        collapsed: false,
        items: [
          { text: 'Development', link: '/development' },
          { text: 'Testing', link: '/testing' },
        ],
      },
      {
        text: 'Appendix',
        collapsed: true,
        items: [
          { text: 'Classic pages', link: '/guide/classic' },
          { text: 'Copilot (removed)', link: '/guide/copilot' },
        ],
      },
    ],
    outline: { level: [2, 3], label: 'On this page' },
    search: {
      provider: 'local',
      options: { detailedView: true },
    },
    socialLinks: [{ icon: 'github', link: REPO_URL, ariaLabel: 'bunqueue dashboard on GitHub' }],
    editLink: {
      pattern: `${REPO_URL}/edit/main/docs/:path`,
      text: 'Edit this page on GitHub',
    },
    lastUpdated: {
      text: 'Updated',
      formatOptions: { dateStyle: 'medium' },
    },
    docFooter: { prev: 'Previous', next: 'Next' },
    darkModeSwitchLabel: 'Theme',
    sidebarMenuLabel: 'Menu',
    returnToTopLabel: 'Back to top',
    externalLinkIcon: true,
    footer: {
      message: `Free and open source under the MIT License. <a href="${REPO_URL}">GitHub</a>&nbsp;&nbsp;<a href="https://www.npmjs.com/package/bunqueue-dashboard">npm</a>&nbsp;&nbsp;<a href="llms.txt">llms.txt</a>&nbsp;&nbsp;<a href="sitemap.xml">Sitemap</a>`,
    },
  };
}
