import type { DefaultTheme } from 'vitepress';

/**
 * Task-first navigation: get started, deploy, then one group per dashboard
 * sidebar section (same names and order as the app), then reference.
 */
export function createThemeConfig(base: string): DefaultTheme.Config {
  return {
    logo: '/logo.svg',
    siteTitle: 'bunqueue dashboard',
    nav: [
      { text: 'Quickstart', link: '/quickstart' },
      { text: 'User Guide', link: '/user-guide' },
      { text: 'Deploy', link: '/deploy/' },
      {
        text: 'Reference',
        items: [
          { text: 'Configuration', link: '/configuration' },
          { text: 'Troubleshooting', link: '/troubleshooting' },
          { text: 'Known Issues', link: '/known-issues' },
          { text: 'API Mapping', link: '/api-mapping' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Control Agent', link: '/agent' },
          { text: 'Pages & Routes', link: '/pages' },
          { text: 'Components & Stores', link: '/components' },
          { text: 'Development', link: '/development' },
          { text: 'Testing & Verification', link: '/testing' },
        ],
      },
      {
        text: 'Live Demo',
        link: 'https://egeominotti.github.io/bunqueue-dashboard/',
        target: '_blank',
      },
      { text: 'llms.txt', link: `${base}llms.txt`, target: '_blank' },
    ],
    sidebar: [
      {
        text: 'Get Started',
        items: [
          { text: 'Quickstart', link: '/quickstart' },
          { text: 'User Guide', link: '/user-guide' },
          { text: 'Configuration', link: '/configuration' },
          { text: 'Troubleshooting', link: '/troubleshooting' },
        ],
      },
      {
        text: 'Deploy',
        items: [
          { text: 'Choose a Setup', link: '/deploy/' },
          { text: 'Docker', link: '/deploy/docker' },
          { text: 'Kubernetes', link: '/deploy/kubernetes' },
          { text: 'PM2 & All-in-One', link: '/deploy/pm2' },
          { text: 'Hosting Platforms', link: '/deploy/platforms' },
        ],
      },
      {
        text: 'Home & Fleet',
        items: [
          { text: 'Overview', link: '/guide/overview' },
          { text: 'Fleet', link: '/guide/fleet' },
        ],
      },
      {
        text: 'Queues & Jobs',
        items: [
          { text: 'Queues', link: '/guide/queues' },
          { text: 'Jobs Explorer', link: '/guide/jobs' },
          { text: 'Search, Failures & History', link: '/guide/native-operations' },
          { text: 'Dead Letter Queue', link: '/guide/dlq' },
          { text: 'Cron Jobs', link: '/guide/cron' },
          { text: 'Job Flows', link: '/guide/flows' },
          { text: 'Workflow Engine', link: '/guide/workflows' },
        ],
      },
      {
        text: 'Monitoring',
        items: [
          { text: 'Metrics', link: '/guide/metrics' },
          { text: 'Workers', link: '/guide/workers' },
          { text: 'Live Logs', link: '/guide/logs' },
          { text: 'Alerts', link: '/guide/alerts' },
        ],
      },
      {
        text: 'Control',
        items: [
          { text: 'Server Control', link: '/guide/server' },
          { text: 'Add Job', link: '/guide/add-job' },
          { text: 'Bulk Add Jobs', link: '/guide/bulk-add' },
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
        items: [
          { text: 'Database', link: '/guide/database' },
          { text: 'MCP Server', link: '/guide/mcp' },
          { text: 'Usage', link: '/guide/usage' },
          { text: 'S3 Backup', link: '/guide/s3' },
          { text: 'Settings', link: '/guide/settings' },
          { text: 'Audit & Read-only', link: '/guide/audit' },
        ],
      },
      {
        text: 'Reference',
        collapsed: false,
        items: [
          { text: 'Known Issues', link: '/known-issues' },
          { text: 'API Mapping', link: '/api-mapping' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Control Agent', link: '/agent' },
          { text: 'Pages & Routes', link: '/pages' },
          { text: 'Components & Stores', link: '/components' },
        ],
      },
      {
        text: 'Contribute',
        collapsed: false,
        items: [
          { text: 'Development', link: '/development' },
          { text: 'Testing & Verification', link: '/testing' },
        ],
      },
      {
        text: 'Appendix',
        collapsed: true,
        items: [
          { text: 'Classic Pages', link: '/guide/classic' },
          { text: 'Copilot (removed)', link: '/guide/copilot' },
        ],
      },
    ],
    outline: { level: [2, 3], label: 'On this page' },
    search: {
      provider: 'local',
      options: { detailedView: true },
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/egeominotti/bunqueue-dashboard' }],
    editLink: {
      pattern: 'https://github.com/egeominotti/bunqueue-dashboard/edit/main/docs/:path',
      text: 'Edit this page on GitHub',
    },
    footer: {
      message: 'Open-source web control plane for Bunqueue · MIT License',
      copyright: 'bunqueue dashboard',
    },
  };
}
