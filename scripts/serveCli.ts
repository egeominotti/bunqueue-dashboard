import pkg from '../package.json';
import { resolveBasePath } from './servePolicy';

export interface ServeCliConfig {
  port: number;
  portExplicit: boolean;
  host: string;
  api: string;
  /** The address came from --url or BUNQUEUE_URL, so it names a server the user runs. */
  apiExplicit: boolean;
  agentPort: number;
  agentPortExplicit: boolean;
  basePath: string;
  attach: boolean;
  start: boolean;
  openBrowser: boolean;
}

export type ServeCliAction =
  | { mode: 'db-read' }
  | { mode: 'bunqueue-cli'; args: string[] }
  | { mode: 'update' }
  | { mode: 'help'; exitCode: 0; text: string }
  | { mode: 'version'; exitCode: 0; text: string }
  | { mode: 'error'; exitCode: 2; message: string }
  | { mode: 'serve'; config: ServeCliConfig };

export const SERVE_HELP_TEXT = `Usage: bunqueue-dashboard [options]
       bunqueue-dashboard update

Open the Bunqueue web dashboard. In a terminal it also starts Bunqueue when none is running.

Commands:
  update                   Replace this program with the latest verified release

Options:
  -p, --port <port>        HTTP port to listen on (env: PORT, default: 8080)
      --host <addr>        Bind address (env: BIND_ADDR, default: 127.0.0.1)
  -u, --url <url>          Upstream Bunqueue HTTP URL (env: BUNQUEUE_URL, default: http://localhost:6790)
      --agent-port <port>  Loopback control agent port (env: AGENT_PORT, default: 6800)
      --base-path <path>   Mount sub-path, e.g. /internal/queue (env: BASE_PATH)
      --start              Start Bunqueue when none answers (default in a terminal without --url)
      --attach             Never start or stop Bunqueue: it runs elsewhere (env: BUNQUEUE_MANAGED=0)
  -o, --open               Open the dashboard in your default browser
  -v, --version            Print the version and exit
  -h, --help               Show this help message and exit

Security environment variables (required for LAN or reverse-proxy access):
  AGENT_TOKEN              Bearer token required on /agent/*
  BUNQUEUE_TOKEN           Bearer token required on /api/*
  AGENT_ALLOWED_ORIGINS    Comma-separated allowed browser origins
  AGENT_ALLOWED_HOSTS      Comma-separated allowed Host headers
  TRUST_PROXY=1            Trust X-Forwarded-Host/-For when overwritten by a proxy
  LOG_FORMAT=json          Emit structured NDJSON logs even on a TTY

Governance environment variables:
  DASHBOARD_READ_ONLY=1    Viewer mode: block every change (403), reads stay available
  DASHBOARD_AUDIT_LOG      Append every change to this JSON Lines file (0600)
  DASHBOARD_AUDIT_CAPACITY Changes kept in memory for the Audit log page (default: 1000)
  DASHBOARD_AUTH_MAX_FAILURES   Wrong tokens per client per minute before a lockout (default: 10, 0 = off)
  DASHBOARD_AUTH_LOCKOUT_SECONDS  Lockout length, answered with 429 (default: 300)

Fleet and operations environment variables:
  DASHBOARD_BROKERS        Server-managed brokers: id=url,... served at /brokers/<id>
  DASHBOARD_ALLOW_DIRECT_BROKERS  1/0: let the browser reach other brokers directly
                           (default: off with DASHBOARD_BROKERS or DASHBOARD_READ_ONLY)
  DASHBOARD_METRICS_TOKEN  Bearer token for /-/metrics (without it: loopback only)
  Probes: /-/healthz (liveness), /-/readyz (readiness)`;

const PORT_RE = /^\d+$/;
const IPV6_HOST_RE = /^\[?[0-9a-fA-F:]+\]?$/;
const SIMPLE_HOST_RE = /^[A-Za-z0-9._-]+$/;

function validateBindHost(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.includes('://') || trimmed.includes('/')) {
    throw new Error(`Invalid bind host "${raw}": expected an IP address or hostname`);
  }
  if (trimmed.includes(':')) {
    const bare = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
    const colonCount = (bare.match(/:/g) ?? []).length;
    if (colonCount < 2 || !IPV6_HOST_RE.test(trimmed)) {
      throw new Error(
        `Invalid bind host "${raw}": pass the port separately with --port instead of host:port`
      );
    }
    return trimmed;
  }
  if (!SIMPLE_HOST_RE.test(trimmed)) {
    throw new Error(`Invalid bind host "${raw}": expected an IP address or hostname`);
  }
  return trimmed;
}

function parsePort(raw: string, label: string): number {
  const trimmed = raw.trim();
  if (!PORT_RE.test(trimmed)) {
    throw new Error(`Invalid ${label} port "${raw}": expected an integer between 1 and 65535`);
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Invalid ${label} port "${raw}": expected an integer between 1 and 65535`);
  }
  return value;
}

export function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
}

export function normalizeApiOrigin(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid Bunqueue URL "${raw}": expected a full http:// or https:// URL`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid Bunqueue URL "${raw}": only http:// and https:// are supported`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Invalid Bunqueue URL: embedded URL credentials are not allowed; use BUNQUEUE_TOKEN');
  }
  if (parsed.search) {
    throw new Error('Invalid Bunqueue URL: query parameters are not allowed');
  }
  if (parsed.hash) {
    throw new Error('Invalid Bunqueue URL: URL fragments are not allowed');
  }
  return stripTrailingSlashes(trimmed);
}

function splitFlagToken(token: string): { flag: string; inlineValue?: string } {
  const eq = token.indexOf('=');
  if (eq === -1) return { flag: token };
  return { flag: token.slice(0, eq), inlineValue: token.slice(eq + 1) };
}

function readOptionValue(
  flag: string,
  inlineValue: string | undefined,
  argv: readonly string[],
  index: number
): { value: string; nextIndex: number } {
  if (inlineValue !== undefined) {
    if (!inlineValue.trim()) throw new Error(`Option ${flag} requires a value`);
    return { value: inlineValue, nextIndex: index };
  }
  const next = argv[index + 1];
  if (next === undefined || !next.trim() || next.startsWith('-')) {
    throw new Error(`Option ${flag} requires a value`);
  }
  return { value: next, nextIndex: index + 1 };
}

export function parseServeCli(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env
): ServeCliAction {
  if (argv.includes('--bq-db-read')) return { mode: 'db-read' };
  if (argv[0] === '--bq-cli') return { mode: 'bunqueue-cli', args: argv.slice(1) };
  if (argv[0] === 'update') {
    return argv.length === 1
      ? { mode: 'update' }
      : { mode: 'error', exitCode: 2, message: 'update takes no options' };
  }

  let portRaw = env.PORT?.trim() || undefined;
  let portExplicit = Boolean(portRaw);
  let hostRaw = env.BIND_ADDR?.trim() || '127.0.0.1';
  let apiRaw = env.BUNQUEUE_URL?.trim() || undefined;
  let agentPortRaw = env.AGENT_PORT?.trim() || undefined;
  let agentPortExplicit = Boolean(agentPortRaw);
  let basePathRaw = env.BASE_PATH;
  let attach = env.BUNQUEUE_MANAGED?.trim() === '0';
  let start = false;
  let openBrowser = false;

  try {
    for (let i = 0; i < argv.length; i++) {
      const token = argv[i] ?? '';
      if (token === '--') {
        const rest = argv.slice(i + 1);
        if (rest.length > 0) {
          throw new Error(`Unexpected argument "${rest[0]}". Run with --help for usage.`);
        }
        break;
      }
      if (!token.startsWith('-') || token === '-') {
        throw new Error(`Unexpected argument "${token}". Run with --help for usage.`);
      }

      const { flag, inlineValue } = splitFlagToken(token);
      switch (flag) {
        case '-h':
        case '--help':
          return { mode: 'help', exitCode: 0, text: SERVE_HELP_TEXT };
        case '-v':
        case '--version':
          return { mode: 'version', exitCode: 0, text: `bunqueue-dashboard ${pkg.version}` };
        case '-p':
        case '--port': {
          const read = readOptionValue(flag, inlineValue, argv, i);
          portRaw = read.value;
          portExplicit = true;
          i = read.nextIndex;
          break;
        }
        case '--host': {
          const read = readOptionValue(flag, inlineValue, argv, i);
          const trimmed = read.value.trim();
          if (!trimmed) throw new Error(`Option ${flag} requires a value`);
          hostRaw = trimmed;
          i = read.nextIndex;
          break;
        }
        case '-u':
        case '--url': {
          const read = readOptionValue(flag, inlineValue, argv, i);
          apiRaw = read.value;
          i = read.nextIndex;
          break;
        }
        case '--agent-port': {
          const read = readOptionValue(flag, inlineValue, argv, i);
          agentPortRaw = read.value;
          agentPortExplicit = true;
          i = read.nextIndex;
          break;
        }
        case '--base-path': {
          const read = readOptionValue(flag, inlineValue, argv, i);
          basePathRaw = read.value;
          i = read.nextIndex;
          break;
        }
        case '--attach':
          if (inlineValue !== undefined) throw new Error(`Option ${flag} does not accept a value`);
          attach = true;
          break;
        case '--start':
          if (inlineValue !== undefined) throw new Error(`Option ${flag} does not accept a value`);
          start = true;
          break;
        case '-o':
        case '--open':
          if (inlineValue !== undefined) throw new Error(`Option ${flag} does not accept a value`);
          openBrowser = true;
          break;
        default:
          throw new Error(`Unknown option "${flag}". Run with --help for usage.`);
      }
    }

    const port = portRaw ? parsePort(portRaw, 'PORT') : 8080;
    const agentPort = agentPortRaw ? parsePort(agentPortRaw, 'AGENT_PORT') : 6800;
    const host = validateBindHost(hostRaw);
    const api = normalizeApiOrigin(apiRaw ?? 'http://localhost:6790');
    const basePath = resolveBasePath(basePathRaw);
    if (start && attach) throw new Error('--start and --attach cannot be used together');

    return {
      mode: 'serve',
      config: {
        port,
        portExplicit,
        host,
        api,
        apiExplicit: apiRaw !== undefined,
        agentPort,
        agentPortExplicit,
        basePath,
        attach,
        start,
        openBrowser,
      },
    };
  } catch (err) {
    return {
      mode: 'error',
      exitCode: 2,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
