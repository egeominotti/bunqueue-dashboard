export const E2E_BASE_PATH = '/e2e/dashboard';
export const E2E_LOOPBACK_HOST = '127.0.0.1';
// Fixed ports stay below every OS ephemeral range (Linux 32768+, macOS and
// Windows 49152+): outbound client sockets opened while seeding could otherwise
// grab one of them first and fail the web server with EADDRINUSE.
export const E2E_DASHBOARD_PORT = 29380;
export const E2E_CONTROL_PORT = 29381;
export const E2E_HTTP_PORT = 29382;
export const E2E_TCP_PORT = 29383;
export const E2E_AGENT_PORT = 29384;

export const E2E_ORIGIN = `http://${E2E_LOOPBACK_HOST}:${E2E_DASHBOARD_PORT}`;
export const E2E_APP_URL = `${E2E_ORIGIN}${E2E_BASE_PATH}`;
export const E2E_CONTROL_URL = `http://${E2E_LOOPBACK_HOST}:${E2E_CONTROL_PORT}`;

// Test-only values bound exclusively to disposable loopback listeners.
export const E2E_SERVER_TOKEN = 'browser-e2e-server-token';
export const E2E_CONTROL_TOKEN = 'browser-e2e-control-token';
export const E2E_SEED_QUEUE = 'browser-e2e-seed';

/** The dashboard under test: this checkout, or the executable named by E2E_DASHBOARD_BIN. */
export function dashboardCommand(binary = process.env.E2E_DASHBOARD_BIN): string[] {
  return binary ? [binary] : ['bun', 'scripts/serve.ts'];
}

export function createE2EUpstreamEnvironment(
  database: string,
  inherited: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  return {
    ...inherited,
    AUTH_TOKENS: E2E_SERVER_TOKEN,
    BUNQUEUE_DATA_PATH: database,
    HOST: E2E_LOOPBACK_HOST,
    HTTP_PORT: String(E2E_HTTP_PORT),
    TCP_PORT: String(E2E_TCP_PORT),
  };
}
