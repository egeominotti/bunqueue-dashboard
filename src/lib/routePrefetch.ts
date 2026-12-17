import type { ComponentType } from 'react';

type ModuleLoader = () => Promise<{ default: ComponentType }>;

/**
 * Shared dynamic import registry used both by `App.tsx` lazy routes and by
 * hover/focus prefetching in `Sidebar.tsx` so navigating between sections feels
 * instant without duplicating route chunk mappings.
 */
export const ROUTE_LOADERS = {
  addJob: () => import('@/pages/control/AddJob').then((m) => ({ default: m.AddJob })),
  alerts: () => import('@/pages/Alerts').then((m) => ({ default: m.Alerts })),
  benchmark: () => import('@/pages/control/Benchmark').then((m) => ({ default: m.Benchmark })),
  bulkAddJobs: () =>
    import('@/pages/control/BulkAddJobs').then((m) => ({ default: m.BulkAddJobs })),
  cron: () => import('@/pages/Cron').then((m) => ({ default: m.Cron })),
  cronManager: () =>
    import('@/pages/control/CronManager').then((m) => ({ default: m.CronManager })),
  database: () => import('@/pages/control/Database').then((m) => ({ default: m.Database })),
  diagnostics: () =>
    import('@/pages/control/Diagnostics').then((m) => ({ default: m.Diagnostics })),
  dlq: () => import('@/pages/Dlq').then((m) => ({ default: m.Dlq })),
  dlqControl: () => import('@/pages/control/DlqControl').then((m) => ({ default: m.DlqControl })),
  dlqPro: () => import('@/pages/control/DlqPro').then((m) => ({ default: m.DlqPro })),
  failureDiagnostics: () =>
    import('@/features/discovery/FailureDiagnostics').then((m) => ({
      default: m.FailureDiagnostics,
    })),
  fleet: () => import('@/pages/Fleet').then((m) => ({ default: m.Fleet })),
  auditLog: () => import('@/pages/control/AuditLog').then((m) => ({ default: m.AuditLog })),
  flows: () => import('@/pages/control/Flows').then((m) => ({ default: m.Flows })),
  globalSearch: () =>
    import('@/features/discovery/GlobalSearch').then((m) => ({ default: m.GlobalSearch })),
  jobInspector: () =>
    import('@/pages/control/JobInspector').then((m) => ({ default: m.JobInspector })),
  jobs: () => import('@/pages/Jobs').then((m) => ({ default: m.Jobs })),
  jobsPro: () => import('@/pages/control/JobsPro').then((m) => ({ default: m.JobsPro })),
  logs: () => import('@/pages/Logs').then((m) => ({ default: m.Logs })),
  logsPro: () => import('@/pages/control/LogsPro').then((m) => ({ default: m.LogsPro })),
  mcpServer: () => import('@/pages/control/McpServer').then((m) => ({ default: m.McpServer })),
  metricHistory: () =>
    import('@/features/metric-history/MetricHistory').then((m) => ({ default: m.MetricHistory })),
  metrics: () => import('@/pages/Metrics').then((m) => ({ default: m.Metrics })),
  metricsPro: () => import('@/pages/control/MetricsPro').then((m) => ({ default: m.MetricsPro })),
  monitoringSetup: () =>
    import('@/features/monitoring/MonitoringSetup').then((m) => ({ default: m.MonitoringSetup })),
  overview: () => import('@/pages/Overview').then((m) => ({ default: m.Overview })),
  queueControl: () =>
    import('@/pages/control/QueueControl').then((m) => ({ default: m.QueueControl })),
  queueDetail: () => import('@/pages/QueueDetail').then((m) => ({ default: m.QueueDetail })),
  queueDetailPro: () =>
    import('@/pages/control/QueueDetailPro').then((m) => ({ default: m.QueueDetailPro })),
  queues: () => import('@/pages/Queues').then((m) => ({ default: m.Queues })),
  relay: () =>
    import('@/features/relay/ui/RelayInspector').then((m) => ({ default: m.RelayInspector })),
  queuesOverview: () =>
    import('@/pages/control/QueuesOverview').then((m) => ({ default: m.QueuesOverview })),
  s3Backup: () => import('@/pages/S3Backup').then((m) => ({ default: m.S3Backup })),
  s3BackupPro: () =>
    import('@/pages/control/S3BackupPro').then((m) => ({ default: m.S3BackupPro })),
  serverControl: () =>
    import('@/pages/control/ServerControl').then((m) => ({ default: m.ServerControl })),
  settings: () => import('@/pages/Settings').then((m) => ({ default: m.Settings })),
  usage: () => import('@/pages/Usage').then((m) => ({ default: m.Usage })),
  usagePro: () => import('@/pages/control/UsagePro').then((m) => ({ default: m.UsagePro })),
  webhooks: () => import('@/pages/control/Webhooks').then((m) => ({ default: m.Webhooks })),
  workers: () => import('@/pages/Workers').then((m) => ({ default: m.Workers })),
  workersPro: () => import('@/pages/control/WorkersPro').then((m) => ({ default: m.WorkersPro })),
  workflows: () => import('@/pages/control/Workflows').then((m) => ({ default: m.Workflows })),
} satisfies Record<string, ModuleLoader>;

const PATH_TO_LOADER: Record<string, ModuleLoader> = {
  '/fleet': ROUTE_LOADERS.fleet,
  '/queues': ROUTE_LOADERS.queuesOverview,
  '/jobs': ROUTE_LOADERS.jobsPro,
  '/search': ROUTE_LOADERS.globalSearch,
  '/failures': ROUTE_LOADERS.failureDiagnostics,
  '/dlq': ROUTE_LOADERS.dlqPro,
  '/cron': ROUTE_LOADERS.cronManager,
  '/workflows': ROUTE_LOADERS.workflows,
  '/workflows/executions': ROUTE_LOADERS.workflows,
  '/workflows/waiting': ROUTE_LOADERS.workflows,
  '/workflows/compensation': ROUTE_LOADERS.workflows,
  '/workflows/archive': ROUTE_LOADERS.workflows,
  '/flows': ROUTE_LOADERS.flows,
  '/metrics': ROUTE_LOADERS.metricsPro,
  '/metrics/history': ROUTE_LOADERS.metricHistory,
  '/monitoring': ROUTE_LOADERS.monitoringSetup,
  '/workers': ROUTE_LOADERS.workersPro,
  '/relay': ROUTE_LOADERS.relay,
  '/logs': ROUTE_LOADERS.logsPro,
  '/alerts': ROUTE_LOADERS.alerts,
  '/audit': ROUTE_LOADERS.auditLog,
  '/server': ROUTE_LOADERS.serverControl,
  '/add-job': ROUTE_LOADERS.addJob,
  '/jobs/bulk-add': ROUTE_LOADERS.bulkAddJobs,
  '/job': ROUTE_LOADERS.jobInspector,
  '/queue-control': ROUTE_LOADERS.queueControl,
  '/dlq-control': ROUTE_LOADERS.dlqControl,
  '/webhooks': ROUTE_LOADERS.webhooks,
  '/diagnostics': ROUTE_LOADERS.diagnostics,
  '/benchmark': ROUTE_LOADERS.benchmark,
  '/database': ROUTE_LOADERS.database,
  '/mcp': ROUTE_LOADERS.mcpServer,
  '/usage': ROUTE_LOADERS.usagePro,
  '/s3': ROUTE_LOADERS.s3BackupPro,
  '/settings': ROUTE_LOADERS.settings,
};

type NetworkInfo = { saveData?: boolean; effectiveType?: string };

const prefetched = new Set<ModuleLoader>();

function shouldSkipPrefetch(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  if (!conn) return false;
  return Boolean(conn.saveData) || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g';
}

/** Warm a lazy route chunk on hover/focus without wasting bandwidth on constrained links. */
export function prefetchRoute(path: string): boolean {
  const loader = PATH_TO_LOADER[path];
  if (!loader || prefetched.has(loader) || shouldSkipPrefetch()) return false;
  prefetched.add(loader);
  void loader().catch(() => {
    prefetched.delete(loader);
  });
  return true;
}

export function resetRoutePrefetchCache(): void {
  prefetched.clear();
}
