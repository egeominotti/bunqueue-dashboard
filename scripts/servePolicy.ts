import { createHash, timingSafeEqual } from 'node:crypto';
import type { Governance } from '../agent/governance/governance';
import type { ServeOperations } from './serveOps';
import { corsHeaders, hostnameOf, resolveAllowedHosts } from '../agent/server';

const BASE_PATH_PATTERN = /^\/(?:[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*)?\/?$/;

const BASE_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";

export const RESPONSE_SECURITY_HEADERS = {
  'Content-Security-Policy': BASE_CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
} as const;

/**
 * Document CSP: scripts only from this origin plus the exact inline scripts the
 * shipped index.html carries (the pre-paint theme script), pinned by SHA-256, so
 * an injected inline script cannot run. Styles stay open (Tailwind sets inline
 * styles); fetch targets stay open unless `connectSrc` restricts them, because
 * fleet profiles may point at other brokers.
 */
export function documentCsp(indexHtml: string, connectSrc?: string): string {
  const hashes = [...indexHtml.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (match) => `'sha256-${createHash('sha256').update(match[1] ?? '').digest('base64')}'`
  );
  const scripts = `script-src 'self'${hashes.map((hash) => ` ${hash}`).join('')}`;
  return `${BASE_CSP}; ${scripts}${connectSrc ? `; connect-src ${connectSrc}` : ''}`;
}

export function withSecurityHeaders(response: Response, csp?: string): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(RESPONSE_SECURITY_HEADERS)) headers.set(name, value);
  if (csp) headers.set('Content-Security-Policy', csp);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** True loopback names/addresses. 0.0.0.0 is a wildcard, never local-only. */
export function isLoopbackHost(host: string): boolean {
  const value = hostnameOf(host);
  const octets = value.split('.');
  const ipv4Loopback =
    octets.length === 4 &&
    octets[0] === '127' &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255);
  return (
    value === 'localhost' ||
    value === '::1' ||
    value === '0:0:0:0:0:0:0:1' ||
    ipv4Loopback
  );
}

export function isLoopbackBind(host: string): boolean {
  return isLoopbackHost(host);
}

function configuredValues(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function remoteBridgeRequiresToken(
  loopbackBind: boolean,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!loopbackBind || env.TRUST_PROXY === '1') return true;
  const configured = [
    ...configuredValues(env.AGENT_ALLOWED_HOSTS),
    ...configuredValues(env.AGENT_ALLOWED_ORIGINS),
  ];
  return configured.some((value) => !isLoopbackHost(value));
}

const PROXY_HINT_HEADERS = [
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
] as const;

export function isRemoteBridgeRequest(req: Request, remotePolicy = false): boolean {
  if (remotePolicy || PROXY_HINT_HEADERS.some((name) => req.headers.has(name))) return true;
  const origin = req.headers.get('origin');
  if (origin && !isLoopbackHost(origin)) return true;
  const host = req.headers.get('host') ?? new URL(req.url).hostname;
  return !isLoopbackHost(host);
}

export function apiTokenOk(req: Request, token: string | undefined): boolean {
  if (!token) return false;
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function resolveServeAllowedHosts(
  bindHost: string,
  allowedOrigins: string[],
  env: Record<string, string | undefined> = process.env
): string[] {
  const originHosts = allowedOrigins
    .map((origin) => {
      try {
        return new URL(origin).hostname;
      } catch {
        return '';
      }
    })
    .filter(Boolean);
  const concreteBindHosts = bindHost === '0.0.0.0' || bindHost === '::' ? [] : [bindHost];
  return resolveAllowedHosts(env, [...originHosts, ...concreteBindHosts]);
}

export function remoteControlEnabled(
  remotePolicy: boolean,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!remotePolicy) return true;
  return Boolean(env.AGENT_TOKEN?.trim());
}

/** Normalize the runtime mount point to either an empty root prefix or `/a/b`. */
export function resolveBasePath(value: unknown): string {
  if (value === undefined || value === null || value === '' || value === '/') return '';
  if (typeof value !== 'string') throw new Error('BASE_PATH must be a URL path');
  const candidate = value.trim();
  if (!BASE_PATH_PATTERN.test(candidate)) {
    throw new Error(
      'BASE_PATH must start with one slash and contain only URL-safe path segments'
    );
  }
  if (candidate.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw new Error('BASE_PATH cannot contain dot path segments');
  }
  return candidate.replace(/\/+$/, '');
}

/** Return the path as seen by the mounted app, or null when it is outside the mount. */
export function stripBasePath(pathname: string, basePath: string): string | null {
  if (!basePath) return pathname;
  if (pathname === basePath) return '/';
  if (!pathname.startsWith(`${basePath}/`)) return null;
  return pathname.slice(basePath.length) || '/';
}

/** Prefix root-relative Vite URLs and inject the standalone runtime endpoints. */
export function prepareRuntimeIndexHtml(indexHtml: string, basePath: string): string {
  const mount = basePath || '/';
  const agentUrl = `${basePath}/agent`;
  const apiUrl = `${basePath}/api`;
  const runtimeBasePattern = /<base\s+href=(['"])[^'"]*\1\s+data-bunqueue-base\s*\/?>/;
  if (!runtimeBasePattern.test(indexHtml)) {
    throw new Error('Embedded index.html is missing its runtime base marker');
  }
  const prefix = basePath || '';
  const withPrefixedAssets = indexHtml
    .replace(/\b(href|src)=(['"])\/(?!\/)/g, `$1=$2${prefix}/`)
    .replace(/\b(href|src)=(['"])\.\/(?!\/)/g, `$1=$2${prefix}/`);
  const prefixed = withPrefixedAssets.replace(
    runtimeBasePattern,
    `<base href="${mount.endsWith('/') ? mount : `${mount}/`}" data-bunqueue-base>`
  );
  const runtimeConfig =
    '<script>' +
    `window.__BUNQUEUE_BASE_PATH__=${JSON.stringify(mount)};` +
    `window.__BUNQUEUE_AGENT_URL__=${JSON.stringify(agentUrl)};` +
    `window.__BUNQUEUE_API_URL__=${JSON.stringify(apiUrl)}` +
    '</script>';
  if (!prefixed.includes('</head>')) {
    throw new Error('Embedded index.html is missing </head>');
  }
  return prefixed.replace('</head>', `${runtimeConfig}</head>`);
}

/** Vite emits root-relative font URLs in CSS when its build base is `/`. */
export function prefixCssAssetUrls(css: string, basePath: string): string {
  if (!basePath) return css;
  return css.replace(/url\((['"]?)\/assets\//g, `url($1${basePath}/assets/`);
}

export function agentSubUrl(pathname: string, search: string): URL {
  const rest = pathname.slice('/agent'.length) || '/';
  const sub = new URL('http://agent.internal');
  sub.pathname = rest.startsWith('/') ? rest : `/${rest}`;
  sub.search = search;
  return sub;
}

const HOP_BY_HOP_RESPONSE_HEADERS = [
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade',
  // Bun decompresses fetch bodies but can retain upstream encoding headers.
  'content-encoding', 'content-length',
] as const;

/** Normalize a Host / X-Forwarded-Host authority by stripping the default port for a protocol. */
export function normalizeHostForProtocol(rawHost: string | undefined, protocol: 'http:' | 'https:'): string {
  const trimmed = rawHost?.trim().toLowerCase() ?? '';
  if (!trimmed) return '';
  const suffix = protocol === 'https:' ? ':443' : ':80';
  if (trimmed.endsWith(suffix)) {
    const withoutPort = trimmed.slice(0, -suffix.length);
    if (withoutPort && (!withoutPort.includes(':') || withoutPort.startsWith('['))) return withoutPort;
  }
  return trimmed;
}

/** Check whether an HTTP(S) Origin matches the served host or trusted forwarded host. */
export function isSameOriginRequest(req: Request, url: URL, trustProxy: boolean): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  let originUrl: URL;
  try { originUrl = new URL(origin); } catch { return false; }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return false;
  const originHost = originUrl.host.toLowerCase();
  if (!originHost) return false;
  if (originHost === normalizeHostForProtocol(url.host, originUrl.protocol)) return true;
  if (!trustProxy) return false;
  const fwd = req.headers.get('x-forwarded-host')?.split(',');
  const forwardedHost = normalizeHostForProtocol(fwd?.[fwd.length - 1], originUrl.protocol);
  return forwardedHost !== '' && originHost === forwardedHost;
}

/** Strip RFC 9110 §7.6.1 hop-by-hop headers and enforce locked CORS + Vary: Origin. */
export function downstreamHeaders(
  incoming: Headers,
  origin: string | null,
  allowedOrigins: string[]
): Headers {
  const headers = new Headers(incoming);
  for (const name of (headers.get('connection') ?? '').split(',')) {
    const option = name.trim();
    if (option) headers.delete(option);
  }
  for (const name of HOP_BY_HOP_RESPONSE_HEADERS) headers.delete(name);
  for (const key of Array.from(headers.keys())) {
    if (key.toLowerCase().startsWith('access-control-allow-')) headers.delete(key);
  }
  const existingVary = headers.get('vary');
  for (const [name, value] of Object.entries(corsHeaders(origin, allowedOrigins))) {
    if (name.toLowerCase() === 'vary' && existingVary) {
      const parts = existingVary.split(',').map((part) => part.trim().toLowerCase());
      headers.set('Vary', parts.includes('origin') ? existingVary : `${existingVary}, Origin`);
    } else headers.set(name, value);
  }
  return headers;
}

/** True when a proxied /api request or response is an SSE/event stream needing no idle timeout. */
export function isStreamingProxyRequest(pathname: string, req: Request, res?: Response): boolean {
  if (res) return (res.headers.get('content-type')?.toLowerCase() ?? '').includes('text/event-stream');
  const accept = req.headers.get('accept')?.toLowerCase() ?? '';
  return accept.includes('text/event-stream') || pathname === '/api/events' || pathname.startsWith('/api/events/');
}

export interface ServeRequestServer {
  timeout?(request: Request, seconds: number): void;
  /** Bun's socket address lookup, used to attribute audited requests. */
  requestIP?(request: Request): { address: string } | null;
}

export interface ServeHandlerOptions {
  api: string;
  indexHtml: string;
  assets: Record<string, string>;
  agentHandle: (req: Request) => Response | Promise<Response>;
  remoteAgentHandle: (req: Request) => Response | Promise<Response>;
  allowedOrigins: string[];
  allowedHosts?: string[];
  agentBridge: boolean;
  agentTokenConfigured: boolean;
  apiToken?: string;
  /** Aborts upstream API streams during terminal listener drain. */
  apiShutdownSignal?: AbortSignal;
  remoteBridgePolicy?: boolean;
  trustProxy?: boolean;
  /** Normalized mount prefix (`''` for root, otherwise no trailing slash). */
  basePath?: string;
  /** Read-only enforcement and audit trail for `/api` (the agent governs `/agent`). */
  governance?: Governance;
  /** Health, metrics, client config and server-managed brokers. */
  operations?: ServeOperations;
}
