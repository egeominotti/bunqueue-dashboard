import { connect } from 'node:net';
import type { ProcessManager } from '../agent/manager';
import { probeBrokerHealth } from './serveRuntime';

const START_TIMEOUT_MS = 10_000;
const POLL_MS = 40;

export type LocalBroker =
  | { state: 'connected' }
  | { state: 'started'; dataPath: string; tcpPort: number }
  | { state: 'unreachable'; reason?: string };

export interface LocalBrokerOptions {
  /** Address the dashboard proxies to. */
  api: string;
  /** False when the user pointed the dashboard elsewhere or asked for no server. */
  enabled: boolean;
  manager: Pick<ProcessManager, 'getConfig' | 'getStatus' | 'start'>;
  timeoutMs?: number;
}

/**
 * Use the Bunqueue that already answers, or start the managed one. Never starts a
 * second server: a taken port or another address leaves the choice to the user.
 */
export async function ensureLocalBroker(options: LocalBrokerOptions): Promise<LocalBroker> {
  const { api, enabled, manager } = options;
  if ((await probeBrokerHealth(api)) === 'connected') return { state: 'connected' };
  if (!enabled) return { state: 'unreachable' };

  const { httpPort, tcpPort, dataPath } = manager.getConfig();
  if (Number(new URL(api).port || 80) !== httpPort) {
    return unreachable(`Server settings use port ${httpPort}; pass --url http://localhost:${httpPort}`);
  }
  for (const port of [httpPort, tcpPort]) {
    if (await portAnswers(port)) return unreachable(`port ${port} is already in use`);
  }
  try {
    await manager.start();
  } catch (error) {
    return unreachable((error as Error).message);
  }
  const deadline = Date.now() + (options.timeoutMs ?? START_TIMEOUT_MS);
  while (Date.now() < deadline) {
    if ((await probeBrokerHealth(api)) === 'connected') return { state: 'started', dataPath, tcpPort };
    if (manager.getStatus().status === 'stopped') {
      return unreachable('it stopped while starting; the Server page shows its log');
    }
    await Bun.sleep(POLL_MS);
  }
  return unreachable('it is still starting');
}

const unreachable = (reason: string): LocalBroker => ({ state: 'unreachable', reason });

/** Connect instead of binding: macOS lets a loopback bind succeed next to a wildcard one. */
function portAnswers(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1' });
    const finish = (answers: boolean) => {
      socket.destroy();
      done(answers);
    };
    socket.setTimeout(500, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}
