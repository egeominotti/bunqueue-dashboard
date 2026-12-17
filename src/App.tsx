import { Navigate, Route, Routes } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { retryableLazy } from './lib/retryableLazy';
import { ROUTE_LOADERS } from './lib/routePrefetch';
import { OverviewPro } from './pages/control/OverviewPro';
import { NotFound } from './pages/NotFound';

const AddJob = retryableLazy(ROUTE_LOADERS.addJob);
const Benchmark = retryableLazy(ROUTE_LOADERS.benchmark);
const BulkAddJobs = retryableLazy(ROUTE_LOADERS.bulkAddJobs);
const CronManager = retryableLazy(ROUTE_LOADERS.cronManager);
const Database = retryableLazy(ROUTE_LOADERS.database);
const Diagnostics = retryableLazy(ROUTE_LOADERS.diagnostics);
const DlqControl = retryableLazy(ROUTE_LOADERS.dlqControl);
const DlqPro = retryableLazy(ROUTE_LOADERS.dlqPro);
const Flows = retryableLazy(ROUTE_LOADERS.flows);
const JobInspector = retryableLazy(ROUTE_LOADERS.jobInspector);
const JobsPro = retryableLazy(ROUTE_LOADERS.jobsPro);
const LogsPro = retryableLazy(ROUTE_LOADERS.logsPro);
const AuditLog = retryableLazy(ROUTE_LOADERS.auditLog);
const McpServer = retryableLazy(ROUTE_LOADERS.mcpServer);
const MetricsPro = retryableLazy(ROUTE_LOADERS.metricsPro);
const QueueControl = retryableLazy(ROUTE_LOADERS.queueControl);
const QueueDetailPro = retryableLazy(ROUTE_LOADERS.queueDetailPro);
const QueuesOverview = retryableLazy(ROUTE_LOADERS.queuesOverview);
const Relay = retryableLazy(ROUTE_LOADERS.relay);
const S3BackupPro = retryableLazy(ROUTE_LOADERS.s3BackupPro);
const ServerControl = retryableLazy(ROUTE_LOADERS.serverControl);
const UsagePro = retryableLazy(ROUTE_LOADERS.usagePro);
const Webhooks = retryableLazy(ROUTE_LOADERS.webhooks);
const WorkersPro = retryableLazy(ROUTE_LOADERS.workersPro);
const Workflows = retryableLazy(ROUTE_LOADERS.workflows);
const Alerts = retryableLazy(ROUTE_LOADERS.alerts);
const Fleet = retryableLazy(ROUTE_LOADERS.fleet);
const GlobalSearch = retryableLazy(ROUTE_LOADERS.globalSearch);
const FailureDiagnostics = retryableLazy(ROUTE_LOADERS.failureDiagnostics);
const MetricHistory = retryableLazy(ROUTE_LOADERS.metricHistory);
const MonitoringSetup = retryableLazy(ROUTE_LOADERS.monitoringSetup);
const Cron = retryableLazy(ROUTE_LOADERS.cron);
const Dlq = retryableLazy(ROUTE_LOADERS.dlq);
const Jobs = retryableLazy(ROUTE_LOADERS.jobs);
const Logs = retryableLazy(ROUTE_LOADERS.logs);
const Metrics = retryableLazy(ROUTE_LOADERS.metrics);
const Overview = retryableLazy(ROUTE_LOADERS.overview);
const QueueDetail = retryableLazy(ROUTE_LOADERS.queueDetail);
const Queues = retryableLazy(ROUTE_LOADERS.queues);
const S3Backup = retryableLazy(ROUTE_LOADERS.s3Backup);
const Settings = retryableLazy(ROUTE_LOADERS.settings);
const Usage = retryableLazy(ROUTE_LOADERS.usage);
const Workers = retryableLazy(ROUTE_LOADERS.workers);

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<OverviewPro />} />
        <Route path="/fleet" element={<Fleet />} />
        <Route path="/overview-classic" element={<Overview />} />
        <Route path="/queues" element={<QueuesOverview />} />
        <Route path="/queues-classic" element={<Queues />} />
        <Route path="/queues/:name" element={<QueueDetailPro />} />
        <Route path="/queues-classic/:name" element={<QueueDetail />} />
        <Route path="/jobs" element={<JobsPro />} />
        <Route path="/search" element={<GlobalSearch />} />
        <Route path="/failures" element={<FailureDiagnostics />} />
        <Route path="/jobs-classic" element={<Jobs />} />
        <Route path="/dlq" element={<DlqPro />} />
        <Route path="/dlq-classic" element={<Dlq />} />
        <Route path="/cron" element={<CronManager />} />
        <Route path="/cron-classic" element={<Cron />} />
        <Route path="/flows" element={<Flows />} />
        <Route path="/workflows" element={<Workflows />} />
        <Route path="/workflows/executions" element={<Workflows />} />
        <Route path="/workflows/waiting" element={<Workflows />} />
        <Route path="/workflows/compensation" element={<Workflows />} />
        <Route path="/workflows/archive" element={<Workflows />} />
        <Route path="/metrics" element={<MetricsPro />} />
        <Route path="/metrics/history" element={<MetricHistory />} />
        <Route path="/monitoring" element={<MonitoringSetup />} />
        <Route path="/metrics-classic" element={<Metrics />} />
        <Route path="/workers" element={<WorkersPro />} />
        <Route path="/workers-classic" element={<Workers />} />
        <Route path="/relay" element={<Relay />} />
        <Route path="/logs" element={<LogsPro />} />
        <Route path="/logs-classic" element={<Logs />} />
        <Route path="/server" element={<ServerControl />} />
        <Route path="/add-job" element={<AddJob />} />
        <Route path="/jobs/bulk-add" element={<BulkAddJobs />} />
        <Route path="/job" element={<JobInspector />} />
        <Route path="/queue-control" element={<QueueControl />} />
        <Route path="/cron-manager" element={<Navigate to="/cron" replace />} />
        <Route path="/dlq-control" element={<DlqControl />} />
        <Route path="/webhooks" element={<Webhooks />} />
        <Route path="/diagnostics" element={<Diagnostics />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/benchmark" element={<Benchmark />} />
        <Route path="/database" element={<Database />} />
        <Route path="/mcp" element={<McpServer />} />
        <Route path="/usage" element={<UsagePro />} />
        <Route path="/usage-classic" element={<Usage />} />
        <Route path="/s3" element={<S3BackupPro />} />
        <Route path="/s3-classic" element={<S3Backup />} />
        <Route path="/audit" element={<AuditLog />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
