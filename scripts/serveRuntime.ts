import { createServer } from 'node:net';
import { stripTrailingSlashes, type ServeCliConfig } from './serveCli';

export interface PortSelection {
  port: number;
  fallbackFrom?: number;
}

export function buildServeRuntimeEnv(
  config: Pick<ServeCliConfig, 'api' | 'attach'>,
  baseEnv: Record<string, string | undefined> = process.env
): Record<string, string | undefined> {
  return {
    ...baseEnv,
    BUNQUEUE_URL: config.api,
    ...(config.attach ? { BUNQUEUE_MANAGED: '0' } : {}),
  };
}

export interface InteractiveBannerInfo {
  version: string;
  dashboardUrl: string;
  apiUrl: string;
  brokerState: 'connected' | 'unreachable';
  agentUrl: string;
  managementMode: string;
  portFallbackFrom?: number;
  agentPortFallbackFrom?: number;
  warnings: string[];
}

function formatHostForUrl(host: string): string {
  const trimmed = host.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) return trimmed;
  return trimmed.includes(':') ? `[${trimmed}]` : trimmed;
}

function normalizeDisplayPath(path: string): string {
  if (!path || path === '/') return '/';
  const clean = path.endsWith('/') ? path : `${path}/`;
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export function formatBindUrl(host: string, port: number, path = ''): string {
  return `http://${formatHostForUrl(host)}:${port}${normalizeDisplayPath(path)}`;
}

function stripBrackets(host: string): string {
  const trimmed = host.trim();
  return trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
}

export function buildBrowserOpenUrl(host: string, port: number, basePath: string): string {
  const bare = stripBrackets(host);
  const openHost = bare === '0.0.0.0' ? '127.0.0.1' : bare === '::' ? '::1' : bare;
  return formatBindUrl(openHost, port, basePath);
}

function isPortAvailable(port: number, host: string): Promise<boolean> {
  const bindHost = stripBrackets(host);
  return new Promise((resolveAvailable) => {
    const probe = createServer();
    probe.unref();
    probe.once('error', () => resolveAvailable(false));
    probe.listen(port, bindHost, () => {
      probe.close(() => resolveAvailable(true));
    });
  });
}

export async function selectAvailablePort(
  preferredPort: number,
  host: string,
  options: { allowFallback: boolean; maxAttempts?: number; avoidPort?: number }
): Promise<PortSelection> {
  if (!options.allowFallback) return { port: preferredPort };
  const maxAttempts = Math.max(1, options.maxAttempts ?? 20);
  for (let offset = 0; offset < maxAttempts; offset++) {
    const candidate = preferredPort + offset;
    if (candidate > 65535) break;
    if (options.avoidPort !== undefined && candidate === options.avoidPort) continue;
    if (await isPortAvailable(candidate, host)) {
      return offset === 0 ? { port: candidate } : { port: candidate, fallbackFrom: preferredPort };
    }
  }
  return { port: preferredPort };
}

export function buildLoopbackOrigins(port: number, extraOrigins: readonly string[]): string[] {
  return Array.from(
    new Set([...extraOrigins, `http://localhost:${port}`, `http://127.0.0.1:${port}`])
  );
}

export async function probeBrokerHealth(
  apiUrl: string,
  timeoutMs = 300
): Promise<'connected' | 'unreachable'> {
  try {
    const base = stripTrailingSlashes(apiUrl);
    const res = await fetch(`${base}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? 'connected' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export function formatInteractiveBanner(info: InteractiveBannerInfo): string {
  const portNote = info.portFallbackFrom ? ` (port ${info.portFallbackFrom} was busy)` : '';
  const agentNote = info.agentPortFallbackFrom
    ? ` (port ${info.agentPortFallbackFrom} was busy)`
    : '';
  const brokerHint =
    info.brokerState === 'connected'
      ? 'connected'
      : 'not reachable (open /server to start, or pass --url)';
  const modeLabel = info.managementMode === 'external' ? 'attach-only' : info.managementMode;

  const lines = [
    '',
    `bunqueue dashboard v${info.version}`,
    '',
    `  Dashboard   ${info.dashboardUrl}${portNote}`,
    `  Bunqueue    ${info.apiUrl} (${brokerHint})`,
    `  Agent       ${info.agentUrl} (${modeLabel})${agentNote}`,
  ];
  if (info.warnings.length > 0) {
    lines.push('');
    for (const warning of info.warnings) lines.push(`  Warning     ${warning}`);
  }
  lines.push('', '  Press Ctrl+C to stop.', '');
  return lines.join('\n');
}

export function formatBindError(
  err: unknown,
  label: string,
  host: string,
  port: number
): string | null {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const message = err instanceof Error ? err.message : String(err);
  if (code !== 'EADDRINUSE' && !message.includes('EADDRINUSE') && !message.includes('in use')) {
    return null;
  }
  const flag = label === 'Agent' ? '--agent-port' : '--port';
  const envVar = label === 'Agent' ? 'AGENT_PORT' : 'PORT';
  return `${label} port ${port} on ${host} is already in use. Pass ${flag} <port> or set ${envVar} to use another port.`;
}

export function openBrowserUrl(url: string, platform: NodeJS.Platform = process.platform): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
  const command =
    platform === 'darwin'
      ? ['open', parsed.href]
      : platform === 'win32'
        ? ['cmd', '/c', 'start', '', parsed.href]
        : ['xdg-open', parsed.href];
  try {
    const child = Bun.spawn(command, {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
    });
    child.unref();
  } catch {
    // Headless hosts without a browser opener should never fail server startup.
  }
}
