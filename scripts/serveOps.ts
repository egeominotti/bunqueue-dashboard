import { timingSafeEqual } from 'node:crypto';
import { tooManyAttemptsBody } from '../agent/governance/authLimiter';
import type { Governance } from '../agent/governance/governance';
import {
  type BrokerTarget,
  clientServerConfig,
  directBrokersAllowed,
  parseBrokers,
} from './serveBrokers';
import { ServeMetrics } from './serveMetrics';

/**
 * Operational endpoints under `<base>/-/`, a prefix no dashboard route uses:
 *
 * - `/-/healthz` liveness: 200 while the process serves requests.
 * - `/-/readyz` readiness: 503 once shutdown has begun, so load balancers drain.
 * - `/-/metrics` Prometheus text. Needs `DASHBOARD_METRICS_TOKEN` as a bearer
 *   token when set; without one it is served only to loopback clients.
 * - `/-/config` what the browser needs before it connects: read-only mode,
 *   server-managed brokers and whether direct broker connections are allowed.
 */
export interface ServeOperations {
  version: string;
  brokers: BrokerTarget[];
  directBrokers: boolean;
  metrics: ServeMetrics;
  metricsToken?: string;
  /** Set when shutdown begins: readiness fails while requests drain. */
  state: { draining: boolean };
}

export function serveOperationsFromEnv(
  env: Record<string, string | undefined>,
  governance: Governance,
  version: string
): ServeOperations {
  const brokers = parseBrokers(env.DASHBOARD_BROKERS);
  const metricsToken = env.DASHBOARD_METRICS_TOKEN?.trim() || undefined;
  if (metricsToken && metricsToken.length < 16) {
    throw new Error('DASHBOARD_METRICS_TOKEN must be at least 16 characters');
  }
  return {
    version,
    brokers,
    directBrokers: directBrokersAllowed(env, brokers, governance.readOnly),
    metrics: new ServeMetrics(),
    metricsToken,
    state: { draining: false },
  };
}

export const OPS_PREFIX = '/-/';

export interface OpsRequestContext {
  operations: ServeOperations;
  governance?: Governance;
  basePath: string;
  /** Host header passed the allowed-hosts check (DNS rebinding guard). */
  hostAllowed: boolean;
  /** The request came from a remote or proxied client. */
  remote: boolean;
  client: string;
}

const noStore = { 'Cache-Control': 'no-store' };

function text(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...noStore, ...headers },
  });
}

function bearerMatches(request: Request, token: string): boolean {
  const authorization = request.headers.get('authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function metricsResponse(request: Request, context: OpsRequestContext): Response {
  const { operations, governance } = context;
  const token = operations.metricsToken;
  if (token) {
    const limiter = governance?.authLimiter;
    const lock = limiter?.check(context.client);
    if (lock?.locked) {
      return Response.json(tooManyAttemptsBody(lock.retryAfterSeconds), {
        status: 429,
        headers: { 'Retry-After': String(lock.retryAfterSeconds), ...noStore },
      });
    }
    if (!bearerMatches(request, token)) {
      limiter?.fail(context.client);
      return text('A valid DASHBOARD_METRICS_TOKEN bearer token is required.\n', 401, {
        'WWW-Authenticate': 'Bearer',
      });
    }
    limiter?.succeed(context.client);
  } else if (context.remote || !context.hostAllowed) {
    return text('Metrics are served to remote clients only with DASHBOARD_METRICS_TOKEN set.\n', 403);
  }
  if (!governance) return text('Metrics need the dashboard governance state.\n', 503);
  const body = operations.metrics.render({
    version: operations.version,
    governance,
    brokers: operations.brokers.map(({ id }) => id),
    draining: operations.state.draining,
  });
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8', ...noStore },
  });
}

/** Answers an operational request, or returns null when `pathname` is not one. */
export function handleOps(
  request: Request,
  pathname: string,
  context: OpsRequestContext
): Response | null {
  if (!pathname.startsWith(OPS_PREFIX)) return null;
  const route = pathname.slice(OPS_PREFIX.length);
  if (!['healthz', 'readyz', 'metrics', 'config'].includes(route)) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return text('Method not allowed\n', 405, { Allow: 'GET, HEAD' });
  }
  const { operations } = context;
  if (route === 'healthz') return text('ok\n');
  if (route === 'readyz') {
    return operations.state.draining ? text('draining\n', 503) : text('ready\n');
  }
  if (route === 'metrics') return metricsResponse(request, context);
  if (!context.hostAllowed) return text('Host not allowed\n', 403);
  const config = clientServerConfig(operations.brokers, {
    readOnly: Boolean(context.governance?.readOnly),
    directBrokers: operations.directBrokers,
    basePath: context.basePath,
  });
  return Response.json(config, { headers: noStore });
}
