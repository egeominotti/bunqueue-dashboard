import { corsHeaders, isOriginAllowed } from '../agent/server';
import { describeUpstreamFailure } from './serveUpstreamError';
import { tooManyAttemptsBody } from '../agent/governance/authLimiter';
import { clientAddress, governRequest, readOnlyBody } from '../agent/governance/governance';
import type { ServeMetrics } from './serveMetrics';
import { ownedProxyBody } from './serveProxyBody';
import {
  apiTokenOk,
  downstreamHeaders,
  isRemoteBridgeRequest,
  isStreamingProxyRequest,
  type ServeHandlerOptions,
  type ServeRequestServer,
} from './servePolicy';

// Hop-by-hop and browser-scoped headers that must not reach BUNQUEUE_URL. The
// upstream Host must come from the target URL (fetch derives it) so host-routed
// proxies/ingresses in front of bunqueue still match; dashboard cookies stay
// on the dashboard origin. Authorization is forwarded on purpose.
const NON_FORWARDED_API_HEADERS = [
  'host',
  'cookie',
  'connection',
  'keep-alive',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

export function upstreamHeaders(incoming: Headers): Headers {
  const headers = new Headers(incoming);
  // RFC 9110 §7.6.1: headers named in Connection are hop-by-hop as well.
  for (const name of (headers.get('connection') ?? '').split(',')) {
    const option = name.trim();
    if (option) headers.delete(option);
  }
  for (const name of NON_FORWARDED_API_HEADERS) headers.delete(name);
  // proxyUpstream already vetted this Origin. Host is rewritten, so Bunqueue
  // would take it for a cross-origin page and refuse every change with 403.
  // Without an Origin the fetch-site hint stays, and Bunqueue judges it.
  if (headers.has('origin')) {
    headers.delete('origin');
    headers.delete('sec-fetch-site');
  }
  return headers;
}

/** One Bunqueue the server proxies to: `/api` or a `/brokers/<id>` entry. */
export interface UpstreamTarget {
  /** Origin (and optional path prefix) of the Bunqueue HTTP API. */
  origin: string;
  /** Metrics label: `api` or `broker:<id>`. */
  label: string;
  /** Audit `broker` field; unset for `/api`. */
  broker?: string;
  /** Dashboard route without the base path, for streaming detection. */
  routePath: string;
  /** Broker-relative path, such as `/queues/orders/pause`. */
  path: string;
}

type UpstreamOptions = Pick<
  ServeHandlerOptions,
  | 'allowedOrigins'
  | 'apiToken'
  | 'apiShutdownSignal'
  | 'remoteBridgePolicy'
  | 'trustProxy'
  | 'governance'
> & {
  metrics?: ServeMetrics;
  secure: (response: Response) => Response;
};

/**
 * Gates, governs and proxies one request to a Bunqueue: origin check, CORS
 * preflight, the BUNQUEUE_TOKEN bearer for remote clients (with the
 * failed-token lockout), read-only mode and the audit trail.
 */
export async function proxyUpstream(
  req: Request,
  url: URL,
  server: ServeRequestServer | undefined,
  sameOrigin: boolean,
  target: UpstreamTarget,
  opts: UpstreamOptions
): Promise<Response> {
  const { allowedOrigins, apiToken, governance, secure } = opts;
  const origin = req.headers.get('origin');
  const fail = (status: number, error: string, headers?: Record<string, string>) =>
    secure(Response.json({ ok: false, error }, { status, headers }));
  if (!sameOrigin && !isOriginAllowed(origin, allowedOrigins)) return fail(403, 'Origin not allowed');
  if (req.method === 'OPTIONS') {
    return secure(
      new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(origin, allowedOrigins),
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Last-Event-ID',
        },
      })
    );
  }
  const client = clientAddress(req, server?.requestIP?.(req)?.address, opts.trustProxy ?? false);
  if (isRemoteBridgeRequest(req, opts.remoteBridgePolicy ?? false)) {
    if (!apiToken) {
      return fail(
        403,
        'Admin API proxy disabled for remote or proxied access. Set BUNQUEUE_TOKEN to expose it.'
      );
    }
    const limiter = governance?.authLimiter;
    const lock = limiter?.check(client);
    if (lock?.locked) {
      return secure(
        Response.json(tooManyAttemptsBody(lock.retryAfterSeconds), {
          status: 429,
          headers: { 'Retry-After': String(lock.retryAfterSeconds) },
        })
      );
    }
    if (!apiTokenOk(req, apiToken)) {
      limiter?.fail(client);
      return fail(401, 'A valid BUNQUEUE_TOKEN bearer token is required.', {
        'WWW-Authenticate': 'Bearer',
      });
    }
    limiter?.succeed(client);
  }
  const run = () => forward(req, url, server, target, opts, origin);
  if (!governance) return run();
  const blocked = () => secure(Response.json(readOnlyBody(), { status: 403 }));
  return governRequest(governance, 'api', req, target.path, client, run, blocked, target.broker);
}

async function forward(
  req: Request,
  url: URL,
  server: ServeRequestServer | undefined,
  target: UpstreamTarget,
  opts: UpstreamOptions,
  origin: string | null
): Promise<Response> {
  const { secure, metrics, apiShutdownSignal } = opts;
  if (isStreamingProxyRequest(target.routePath, req)) server?.timeout?.(req, 0);
  const signal = apiShutdownSignal ? AbortSignal.any([req.signal, apiShutdownSignal]) : req.signal;
  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(target.origin + target.path + url.search, {
      method: req.method,
      headers: upstreamHeaders(req.headers),
      body: req.body,
      redirect: 'manual',
      signal,
    });
  } catch (err) {
    metrics?.observeUpstream(target.label, 0, false);
    return secure(
      Response.json(
        { ok: false, error: describeUpstreamFailure(target.origin, err) },
        { status: 502 }
      )
    );
  }
  metrics?.observeUpstream(target.label, (performance.now() - started) / 1000, true);
  if (isStreamingProxyRequest(target.routePath, req, res)) server?.timeout?.(req, 0);
  return secure(
    new Response(ownedProxyBody(res.body, signal), {
      status: res.status,
      statusText: res.statusText,
      headers: downstreamHeaders(res.headers, origin, opts.allowedOrigins),
    })
  );
}
