import { isHostAllowed, isOriginAllowed } from '../agent/server';
import { attributeAuditClient, clientAddress } from '../agent/governance/governance';
import { brokerRoute } from './serveBrokers';
import type { MetricsRoute } from './serveMetrics';
import { handleOps } from './serveOps';
import {
  agentSubUrl,
  documentCsp,
  isRemoteBridgeRequest,
  isSameOriginRequest,
  prefixCssAssetUrls,
  stripBasePath,
  type ServeHandlerOptions,
  type ServeRequestServer,
  withSecurityHeaders,
} from './servePolicy';
import { proxyUpstream, type UpstreamTarget } from './serveUpstream';

const ASSET_CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function assetContentType(pathname: string): string | undefined {
  const dot = pathname.lastIndexOf('.');
  return dot === -1 ? undefined : ASSET_CONTENT_TYPES[pathname.slice(dot).toLowerCase()];
}

/** Static assets, the admin proxy, server-managed brokers and the same-origin agent bridge. */
export function createServeHandler(opts: ServeHandlerOptions) {
  const {
    api,
    indexHtml,
    assets,
    agentHandle,
    remoteAgentHandle,
    allowedOrigins,
    allowedHosts,
    agentBridge,
    agentTokenConfigured,
    remoteBridgePolicy = false,
    trustProxy = false,
    basePath = '',
    governance,
    operations,
  } = opts;
  // Restricted connections: the browser may only talk to this server.
  const csp = documentCsp(indexHtml, operations && !operations.directBrokers ? "'self'" : undefined);
  const secure = (response: Response) => withSecurityHeaders(response, csp);
  const brokers = new Map(operations?.brokers.map((broker) => [broker.id, broker.url]));
  const upstreamOptions = { ...opts, metrics: operations?.metrics, secure };
  const rewrittenCss = new Map<string, Promise<string>>();
  const indexResponse = () =>
    new Response(indexHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } });

  return async function handle(req: Request, server?: ServeRequestServer): Promise<Response> {
    const url = new URL(req.url);
    const pathname = stripBasePath(url.pathname, basePath);
    const hostAllowed = isHostAllowed(req.headers.get('host'), allowedHosts);
    const client = () => clientAddress(req, server?.requestIP?.(req)?.address, trustProxy);
    let family: MetricsRoute = 'document';
    const done = (response: Response) => {
      operations?.metrics.observeRequest(family, response.status);
      return response;
    };
    // Probes and token-scraped metrics come from kubelets and Prometheus by pod
    // IP, so they answer before the Host check; `handleOps` applies it to the rest.
    if (operations && pathname !== null) {
      const ops = handleOps(req, pathname, {
        operations,
        governance,
        basePath,
        hostAllowed,
        remote: isRemoteBridgeRequest(req, remoteBridgePolicy),
        client: client(),
      });
      if (ops) {
        family = 'ops';
        return done(secure(ops));
      }
    }
    if (!hostAllowed) return done(secure(new Response('Host not allowed', { status: 403 })));
    if (pathname === null) return done(secure(new Response('Not found', { status: 404 })));

    const origin = req.headers.get('origin');
    const sameOrigin = isSameOriginRequest(req, url, trustProxy);

    if (pathname === '/agent' || pathname.startsWith('/agent/')) {
      family = 'agent';
      const remoteRequest = isRemoteBridgeRequest(req, remoteBridgePolicy);
      if (!agentBridge || (remoteRequest && !agentTokenConfigured)) {
        return done(
          secure(
            Response.json(
              {
                ok: false,
                error:
                  'Control agent disabled for remote or proxied access. Set AGENT_TOKEN to expose it.',
              },
              { status: 403 }
            )
          )
        );
      }
      const sub = agentSubUrl(pathname, url.search);
      const headers = new Headers(req.headers);
      if (sameOrigin && origin && !isOriginAllowed(origin, allowedOrigins)) headers.delete('origin');
      const handleAgent = remoteRequest ? remoteAgentHandle : agentHandle;
      const bridged = new Request(sub.href, {
        method: req.method,
        headers,
        body: req.body,
        signal: req.signal,
      });
      attributeAuditClient(bridged, client());
      return done(secure(await handleAgent(bridged)));
    }

    let target: UpstreamTarget | null = null;
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      family = 'api';
      target = { origin: api, label: 'api', routePath: pathname, path: pathname.slice(4) || '/' };
    } else if (pathname === '/brokers' || pathname.startsWith('/brokers/')) {
      family = 'brokers';
      const route = brokerRoute(pathname);
      const brokerUrl = route ? brokers.get(route.id) : undefined;
      if (!route || !brokerUrl) {
        return done(
          secure(Response.json({ ok: false, error: 'Unknown broker' }, { status: 404 }))
        );
      }
      target = {
        origin: brokerUrl,
        label: `broker:${route.id}`,
        broker: route.id,
        // Streaming detection reads `/api/events`-style paths.
        routePath: `/api${route.path}`,
        path: route.path,
      };
    }
    if (target) return done(await proxyUpstream(req, url, server, sameOrigin, target, upstreamOptions));
    family = pathname.startsWith('/assets/') ? 'asset' : 'document';
    return done(await serveAsset(pathname));

    async function serveAsset(pathname: string): Promise<Response> {
    const key = pathname === '/' ? '/index.html' : pathname;
    if (key === '/index.html') return secure(indexResponse());
    const asset = assets[key];
    if (asset) {
      if (basePath && key.endsWith('.css')) {
        let css = rewrittenCss.get(asset);
        if (!css) {
          css = Bun.file(asset)
            .text()
            .then((contents) => prefixCssAssetUrls(contents, basePath))
            .catch((error) => {
              if (rewrittenCss.get(asset) === css) rewrittenCss.delete(asset);
              throw error;
            });
          rewrittenCss.set(asset, css);
        }
        return secure(
          new Response(await css, { headers: { 'content-type': 'text/css; charset=utf-8' } })
        );
      }
      const contentType = assetContentType(key);
      return secure(
        new Response(Bun.file(asset), { headers: contentType ? { 'content-type': contentType } : undefined })
      );
    }
    if (pathname.startsWith('/assets/')) return secure(new Response('Not found', { status: 404 }));
    return secure(indexResponse());
    }
  };
}

export { ownedProxyBody } from './serveProxyBody';
export { upstreamHeaders } from './serveUpstream';
