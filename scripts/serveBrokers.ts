import { normalizeApiOrigin } from './serveCli';

/**
 * Server-managed brokers (`DASHBOARD_BROKERS=eu=http://bq-eu:6790,us=https://…`).
 * Each one is reachable at `<base>/brokers/<id>/…` through the same gates as
 * `/api`: origin and token checks, the failed-token lockout, read-only mode and
 * the audit trail. The browser never needs a direct route to them.
 */
export interface BrokerTarget {
  id: string;
  url: string;
}

export const MAX_BROKERS = 32;
const BROKER_ID = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

export function parseBrokers(raw: string | undefined): BrokerTarget[] {
  const entries = (raw ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length > MAX_BROKERS) {
    throw new Error(`DASHBOARD_BROKERS lists ${entries.length} brokers; at most ${MAX_BROKERS} are supported`);
  }
  const seen = new Set<string>();
  return entries.map((entry) => {
    const separator = entry.indexOf('=');
    const id = separator > 0 ? entry.slice(0, separator).trim() : '';
    if (!BROKER_ID.test(id)) {
      throw new Error(
        `Invalid DASHBOARD_BROKERS entry "${entry}": use id=url with a lowercase id of letters, digits and dashes (at most 32)`
      );
    }
    if (seen.has(id)) throw new Error(`DASHBOARD_BROKERS lists "${id}" twice`);
    seen.add(id);
    return { id, url: normalizeApiOrigin(entry.slice(separator + 1)) };
  });
}

/** Strict boolean like DASHBOARD_READ_ONLY; `undefined` when unset. */
function optionalFlag(name: string, raw: string | undefined): boolean | undefined {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return undefined;
  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;
  throw new Error(`Invalid ${name} value "${raw}": use 1/true or 0/false`);
}

/**
 * Whether the browser may talk to brokers other than this server. Off by
 * default as soon as the server manages brokers or runs read-only: then every
 * request must pass through the server, which the CSP enforces with
 * `connect-src 'self'`. `DASHBOARD_ALLOW_DIRECT_BROKERS` overrides either way.
 */
export function directBrokersAllowed(
  env: Record<string, string | undefined>,
  brokers: readonly BrokerTarget[],
  readOnly: boolean
): boolean {
  const explicit = optionalFlag('DASHBOARD_ALLOW_DIRECT_BROKERS', env.DASHBOARD_ALLOW_DIRECT_BROKERS);
  return explicit ?? (brokers.length === 0 && !readOnly);
}

/** Split `/brokers/<id>/rest` into its broker and broker-relative path. */
export function brokerRoute(pathname: string): { id: string; path: string } | null {
  if (!pathname.startsWith('/brokers/')) return null;
  const rest = pathname.slice('/brokers/'.length);
  const slash = rest.indexOf('/');
  const id = slash === -1 ? rest : rest.slice(0, slash);
  if (!id) return null;
  return { id, path: slash === -1 ? '/' : rest.slice(slash) || '/' };
}

/** What the browser learns from `GET <base>/-/config` (never a broker URL). */
export interface ClientServerConfig {
  ok: true;
  readOnly: boolean;
  directBrokers: boolean;
  brokers: Array<{ id: string; baseUrl: string }>;
}

export function clientServerConfig(
  brokers: readonly BrokerTarget[],
  options: { readOnly: boolean; directBrokers: boolean; basePath: string }
): ClientServerConfig {
  return {
    ok: true,
    readOnly: options.readOnly,
    directBrokers: options.directBrokers,
    brokers: brokers.map(({ id }) => ({ id, baseUrl: `${options.basePath}/brokers/${id}` })),
  };
}
