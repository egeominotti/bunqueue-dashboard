import type { Governance } from '../agent/governance/governance';

/** Coarse route families: low-cardinality labels that never carry ids. */
export type MetricsRoute = 'api' | 'brokers' | 'agent' | 'ops' | 'asset' | 'document';

const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30] as const;

interface Histogram {
  buckets: number[];
  sum: number;
  count: number;
}

export interface MetricsContext {
  version: string;
  governance: Governance;
  brokers: readonly string[];
  draining: boolean;
}

function escapeLabel(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');
}

function labels(pairs: Record<string, string>): string {
  const body = Object.entries(pairs)
    .map(([name, value]) => `${name}="${escapeLabel(value)}"`)
    .join(',');
  return body ? `{${body}}` : '';
}

function statusClass(status: number): string {
  return status >= 100 && status < 600 ? `${Math.floor(status / 100)}xx` : 'other';
}

/** In-process counters for `GET /-/metrics` (Prometheus text format 0.0.4). */
export class ServeMetrics {
  private readonly startedAt = Date.now();
  private readonly requests = new Map<string, number>();
  private readonly upstream = new Map<string, Histogram>();
  private readonly upstreamErrors = new Map<string, number>();

  observeRequest(route: MetricsRoute, status: number): void {
    const key = `${route}|${statusClass(status)}`;
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
  }

  /** `target` is `api` or `broker:<id>` (ids come from server config, never from clients). */
  observeUpstream(target: string, seconds: number, reachable: boolean): void {
    if (!reachable) {
      this.upstreamErrors.set(target, (this.upstreamErrors.get(target) ?? 0) + 1);
      return;
    }
    let histogram = this.upstream.get(target);
    if (!histogram) {
      histogram = { buckets: DURATION_BUCKETS.map(() => 0), sum: 0, count: 0 };
      this.upstream.set(target, histogram);
    }
    for (const [index, bound] of DURATION_BUCKETS.entries()) {
      if (seconds <= bound) histogram.buckets[index] = (histogram.buckets[index] ?? 0) + 1;
    }
    histogram.sum += seconds;
    histogram.count += 1;
  }

  render(context: MetricsContext): string {
    const lines: string[] = [];
    const metric = (name: string, type: string, help: string, samples: string[]) => {
      lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...samples);
    };
    const { governance } = context;
    metric('bunqueue_dashboard_info', 'gauge', 'Dashboard build information.', [
      `bunqueue_dashboard_info${labels({ version: context.version })} 1`,
    ]);
    metric('bunqueue_dashboard_start_time_seconds', 'gauge', 'Unix time the server started.', [
      `bunqueue_dashboard_start_time_seconds ${Math.floor(this.startedAt / 1000)}`,
    ]);
    metric('bunqueue_dashboard_read_only', 'gauge', '1 when every change is refused.', [
      `bunqueue_dashboard_read_only ${governance.readOnly ? 1 : 0}`,
    ]);
    metric('bunqueue_dashboard_draining', 'gauge', '1 while the server shuts down.', [
      `bunqueue_dashboard_draining ${context.draining ? 1 : 0}`,
    ]);
    metric('bunqueue_dashboard_brokers', 'gauge', 'Server-managed brokers.', [
      `bunqueue_dashboard_brokers ${context.brokers.length}`,
    ]);
    metric(
      'bunqueue_dashboard_http_requests_total',
      'counter',
      'Requests handled, by route family and status class.',
      [...this.requests].map(([key, count]) => {
        const [route = '', code = ''] = key.split('|');
        return `bunqueue_dashboard_http_requests_total${labels({ route, code })} ${count}`;
      })
    );
    const histogramSamples: string[] = [];
    for (const [target, histogram] of this.upstream) {
      for (const [index, bound] of DURATION_BUCKETS.entries()) {
        histogramSamples.push(
          `bunqueue_dashboard_upstream_request_duration_seconds_bucket${labels({ target, le: String(bound) })} ${histogram.buckets[index] ?? 0}`
        );
      }
      histogramSamples.push(
        `bunqueue_dashboard_upstream_request_duration_seconds_bucket${labels({ target, le: '+Inf' })} ${histogram.count}`,
        `bunqueue_dashboard_upstream_request_duration_seconds_sum${labels({ target })} ${histogram.sum}`,
        `bunqueue_dashboard_upstream_request_duration_seconds_count${labels({ target })} ${histogram.count}`
      );
    }
    metric(
      'bunqueue_dashboard_upstream_request_duration_seconds',
      'histogram',
      'Time until Bunqueue answered a proxied request (headers received).',
      histogramSamples
    );
    metric(
      'bunqueue_dashboard_upstream_errors_total',
      'counter',
      'Proxied requests that could not reach Bunqueue (answered 502).',
      [...this.upstreamErrors].map(
        ([target, count]) =>
          `bunqueue_dashboard_upstream_errors_total${labels({ target })} ${count}`
      )
    );
    metric(
      'bunqueue_dashboard_changes_total',
      'counter',
      'State-changing requests recorded in the audit trail, by result.',
      governance.audit
        .counts()
        .map(
          ({ surface, outcome, count }) =>
            `bunqueue_dashboard_changes_total${labels({ surface, outcome })} ${count}`
        )
    );
    const auth = governance.authLimiter?.stats() ?? { failures: 0, lockouts: 0, lockedClients: 0 };
    metric('bunqueue_dashboard_auth_failures_total', 'counter', 'Wrong or missing tokens.', [
      `bunqueue_dashboard_auth_failures_total ${auth.failures}`,
    ]);
    metric('bunqueue_dashboard_auth_lockouts_total', 'counter', 'Clients locked out.', [
      `bunqueue_dashboard_auth_lockouts_total ${auth.lockouts}`,
    ]);
    metric('bunqueue_dashboard_auth_locked_clients', 'gauge', 'Clients locked out now.', [
      `bunqueue_dashboard_auth_locked_clients ${auth.lockedClients}`,
    ]);
    const memory = process.memoryUsage();
    metric('process_resident_memory_bytes', 'gauge', 'Resident memory size in bytes.', [
      `process_resident_memory_bytes ${memory.rss}`,
    ]);
    metric('process_heap_bytes', 'gauge', 'JavaScript heap in use, in bytes.', [
      `process_heap_bytes ${memory.heapUsed}`,
    ]);
    return `${lines.join('\n')}\n`;
  }
}
