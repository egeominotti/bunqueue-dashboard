import { corsHeaders, isHostAllowed, isOriginAllowed } from '../agent/server';
import { safeErrorMessage } from '../agent/errorMessage';
import {
  attributeAuditClient,
  clientAddress,
  governRequest,
  readOnlyBody,
} from '../agent/governance/governance';
import { ownedProxyBody } from './serveProxyBody';
import {
  agentSubUrl,
  documentCsp,
  apiTokenOk,
  downstreamHeaders,
  isRemoteBridgeRequest,
  isSameOriginRequest,
  isStreamingProxyRequest,
  prefixCssAssetUrls,
  stripBasePath,
  type ServeHandlerOptions,
  type ServeRequestServer,
  withSecurityHeaders,
} from './servePolicy';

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
  return headers;
}

/** Static assets, the admin proxy, and the same-origin agent bridge. */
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
    apiToken,
    apiShutdownSignal,
    remoteBridgePolicy = false,
    trustProxy = false,
    basePath = '',
    governance,
  } = opts;
  const csp = documentCsp(indexHtml);
  const secure = (response: Response) => withSecurityHeaders(response, csp);
  const rewrittenCss = new Map<string, Promise<string>>();
  const indexResponse = () =>
    new Response(indexHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } });

  return async function handle(req: Request, server?: ServeRequestServer): Promise<Response> {
    const url = new URL(req.url);
    if (!isHostAllowed(req.headers.get('host'), allowedHosts)) {
      return secure(new Response('Host not allowed', { status: 403 }));
    }
    const pathname = stripBasePath(url.pathname, basePath);
    if (pathname === null) return secure(new Response('Not found', { status: 404 }));

    const origin = req.headers.get('origin');
    const sameOrigin = isSameOriginRequest(req, url, trustProxy);

    if (pathname === '/agent' || pathname.startsWith('/agent/')) {
      const remoteRequest = isRemoteBridgeRequest(req, remoteBridgePolicy);
      if (!agentBridge || (remoteRequest && !agentTokenConfigured)) {
        return secure(
          Response.json(
            {
              ok: false,
              error:
                'Control agent disabled for remote or proxied access. Set AGENT_TOKEN to expose it.',
            },
            { status: 403 }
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
      attributeAuditClient(bridged, clientAddress(req, server?.requestIP?.(req)?.address, trustProxy));
      return secure(await handleAgent(bridged));
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      if (!sameOrigin && !isOriginAllowed(origin, allowedOrigins)) {
        return secure(
          Response.json({ ok: false, error: 'Origin not allowed' }, { status: 403 })
        );
      }
      if (req.method === 'OPTIONS') {
        return secure(
          new Response(null, {
            status: 204,
            headers: {
              ...corsHeaders(origin, allowedOrigins),
              'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            },
          })
        );
      }
      if (isRemoteBridgeRequest(req, remoteBridgePolicy)) {
        if (!apiToken) {
          return secure(
            Response.json(
              {
                ok: false,
                error:
                  'Admin API proxy disabled for remote or proxied access. Set BUNQUEUE_TOKEN to expose it.',
              },
              { status: 403 }
            )
          );
        }
        if (!apiTokenOk(req, apiToken)) {
          return secure(
            Response.json(
              { ok: false, error: 'A valid BUNQUEUE_TOKEN bearer token is required.' },
              { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }
            )
          );
        }
      }
      const apiPath = pathname.slice(4) || '/';
      if (governance) {
        const client = clientAddress(req, server?.requestIP?.(req)?.address, trustProxy);
        const blocked = () => secure(Response.json(readOnlyBody(), { status: 403 }));
        return governRequest(governance, 'api', req, apiPath, client, () => proxyApi(pathname, apiPath), blocked);
      }
      return proxyApi(pathname, apiPath);
    }
    return serveAsset(pathname);

    async function proxyApi(routePath: string, apiPath: string): Promise<Response> {
      if (isStreamingProxyRequest(routePath, req)) server?.timeout?.(req, 0);
      const target = api + apiPath + url.search;
      let res: Response;
      const signal = apiShutdownSignal
        ? AbortSignal.any([req.signal, apiShutdownSignal])
        : req.signal;
      try {
        res = await fetch(target, {
          method: req.method,
          headers: upstreamHeaders(req.headers),
          body: req.body,
          redirect: 'manual',
          signal,
        });
      } catch (err) {
        return secure(
          Response.json(
            { ok: false, error: `bunqueue unreachable at ${api}: ${safeErrorMessage(err)}` },
            { status: 502 }
          )
        );
      }
      if (isStreamingProxyRequest(routePath, req, res)) server?.timeout?.(req, 0);
      return secure(
        new Response(ownedProxyBody(res.body, signal), {
          status: res.status,
          statusText: res.statusText,
          headers: downstreamHeaders(res.headers, origin, allowedOrigins),
        })
      );
    }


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
