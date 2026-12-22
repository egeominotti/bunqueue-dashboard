import {
  IconAlerts,
  IconArrowRight,
  IconCron,
  IconDatabase,
  IconDlq,
  IconEye,
  IconJobs,
  IconLightning,
  IconLogs,
  IconMetrics,
  IconOverview,
  IconQueues,
  IconS3,
  IconSettings,
  IconUsage,
  IconWorkers,
} from '@/components/ui/icons';

export type NavItem = { to: string; label: string; icon: typeof IconOverview; end?: boolean };
/** A main menu entry, with the related pages listed under it. */
export type NavEntry = NavItem & { pages?: NavItem[] };

/**
 * The single source of truth for the app's navigation, also read by the command
 * palette and the breadcrumbs. Keep the main entries few: a new page belongs
 * under the entry it is about.
 */
export const NAV: NavEntry[] = [
  { to: '/', label: 'Overview', icon: IconOverview, end: true },
  {
    to: '/queues',
    label: 'Queues',
    icon: IconQueues,
    end: true,
    pages: [{ to: '/queue-control', label: 'Queue Control', icon: IconQueues }],
  },
  {
    to: '/jobs',
    label: 'Jobs',
    icon: IconJobs,
    end: true,
    pages: [
      { to: '/search', label: 'Global search', icon: IconEye, end: true },
      { to: '/job', label: 'Job Inspector', icon: IconEye },
      { to: '/add-job', label: 'Add Job', icon: IconJobs },
      { to: '/jobs/bulk-add', label: 'Bulk Add', icon: IconJobs },
    ],
  },
  {
    to: '/failures',
    label: 'Failures',
    icon: IconDlq,
    end: true,
    pages: [
      { to: '/dlq', label: 'Dead Letter Queue', icon: IconDlq },
      { to: '/dlq-control', label: 'DLQ Control', icon: IconDlq },
    ],
  },
  { to: '/cron', label: 'Cron Jobs', icon: IconCron },
  {
    to: '/workflows',
    label: 'Workflows',
    icon: IconArrowRight,
    end: true,
    pages: [
      { to: '/workflows/executions', label: 'Executions', icon: IconJobs, end: true },
      { to: '/workflows/waiting', label: 'Waiting & Signals', icon: IconCron, end: true },
      { to: '/workflows/compensation', label: 'Compensation', icon: IconDlq, end: true },
      { to: '/workflows/archive', label: 'Archive', icon: IconDatabase, end: true },
      { to: '/flows', label: 'Job Flows', icon: IconArrowRight, end: true },
    ],
  },
  { to: '/workers', label: 'Workers', icon: IconWorkers },
  {
    to: '/metrics',
    label: 'Metrics',
    icon: IconMetrics,
    end: true,
    pages: [
      { to: '/metrics/history', label: 'Metric history', icon: IconMetrics, end: true },
      { to: '/usage', label: 'Usage', icon: IconUsage },
      { to: '/monitoring', label: 'Monitoring setup', icon: IconLightning, end: true },
      { to: '/benchmark', label: 'Benchmark', icon: IconLightning },
    ],
  },
  {
    to: '/logs',
    label: 'Logs',
    icon: IconLogs,
    pages: [{ to: '/audit', label: 'Audit log', icon: IconLogs, end: true }],
  },
  {
    to: '/alerts',
    label: 'Alerts',
    icon: IconAlerts,
    pages: [{ to: '/webhooks', label: 'Webhooks', icon: IconLightning }],
  },
  {
    to: '/server',
    label: 'Server',
    icon: IconDatabase,
    pages: [
      { to: '/fleet', label: 'Fleet', icon: IconWorkers, end: true },
      { to: '/database', label: 'Database', icon: IconDatabase },
      { to: '/s3', label: 'S3 Backup', icon: IconS3 },
      { to: '/relay', label: 'Relay', icon: IconArrowRight, end: true },
      { to: '/mcp', label: 'MCP', icon: IconLightning },
      { to: '/diagnostics', label: 'Diagnostics', icon: IconMetrics },
    ],
  },
  { to: '/settings', label: 'Settings', icon: IconSettings },
];

/** Where a path sits in the menu: its main entry and, when it has one, its own line. */
export function locateInNav(pathname: string): { entry: NavEntry; page?: NavItem } | null {
  // React Router matches paths case-insensitively and ignores a trailing slash.
  const path = pathname.toLowerCase().replace(/(?<=.)\/$/, '');
  for (const entry of NAV) {
    const page = entry.pages?.find((item) => item.to === path);
    if (page) return { entry, page };
    if (entry.to === path) return { entry };
  }
  const entry = NAV.find((item) => item.to !== '/' && path.startsWith(`${item.to}/`));
  return entry ? { entry } : null;
}
