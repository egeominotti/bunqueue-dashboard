import { timingSafeEqual } from 'node:crypto';

const DEFAULT_ORIGINS = ['http://localhost:5273', 'http://127.0.0.1:5273'];
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1'];

export function resolveAllowedOrigins(env = process.env): string[] {
  const extra = (env.AGENT_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ORIGINS, ...extra]));
}

function isValidPort(raw: string): boolean {
  if (!/^\d{1,5}$/.test(raw)) return false;
  const port = Number(raw);
  return port >= 1 && port <= 65_535;
}

function parseBareHost(trimmed: string): string {
  if (/[\s/?#@\\]/.test(trimmed)) return '';
  if (trimmed.startsWith('[')) {
    const ipv6 = trimmed.match(/^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i);
    if (!ipv6) return '';
    if (ipv6[2] !== undefined && !isValidPort(ipv6[2])) return '';
    return ipv6[1].toLowerCase();
  }
  const firstColon = trimmed.indexOf(':');
  if (firstColon === -1) return trimmed.toLowerCase();
  if (firstColon !== trimmed.lastIndexOf(':')) {
    return /^[0-9a-f:.]+$/i.test(trimmed) ? trimmed.toLowerCase() : '';
  }
  const port = trimmed.slice(firstColon + 1);
  if (!isValidPort(port)) return '';
  return trimmed.slice(0, firstColon).toLowerCase();
}

/** Extract a lowercase bare hostname from a Host header or origin; empty when malformed. */
export function hostnameOf(host: string): string {
  const trimmed = host.trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) return '';
      return parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    } catch {
      return '';
    }
  }
  return parseBareHost(trimmed);
}

/** Strict parser for HTTP Host headers: rejects schemes, paths, and port 0. */
export function hostHeaderNameOf(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return parseBareHost(trimmed);
}

export function resolveAllowedHosts(env = process.env, extra: string[] = []): string[] {
  const fromEnvironment = (env.AGENT_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((host) => hostnameOf(host.trim()))
    .filter(Boolean);
  const extraHosts = extra.map(hostnameOf).filter(Boolean);
  return Array.from(new Set([...LOOPBACK_HOSTS, ...extraHosts, ...fromEnvironment]));
}

export function isOriginAllowed(origin: string | null, allowed: string[]): boolean {
  if (!origin) return true;
  return allowed.includes(origin.replace(/\/$/, ''));
}

export function isHostAllowed(host: string | null, allowed?: string[]): boolean {
  if (!allowed) return true;
  if (!host) return false;
  const parsed = hostHeaderNameOf(host);
  return parsed !== '' && allowed.includes(parsed);
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin.replace(/\/$/, ''))) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function equalToken(supplied: string | null, expected: string): boolean {
  if (!supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function tokenOk(request: Request, token?: string): boolean {
  if (!token) return false;
  const authorization = request.headers.get('authorization') ?? '';
  const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
  return equalToken(bearer, token) || equalToken(request.headers.get('x-agent-token'), token);
}
