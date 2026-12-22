import { useState } from 'react';
import { controlApi } from '@/lib/bq/agentApi';
import type { ServerStatus } from '@/lib/bqTypes';
import { isReadOnlyDashboard, notifyReadOnly, useReadOnlyDashboard } from '@/lib/governance';
import { useControlActionGuard } from '@/lib/useControlActionGuard';
import { usePolledData } from '@/lib/usePolledData';
import { IconPlay } from './icons';
import { SafeLink } from './SafeLink';

const READY_TIMEOUT_MS = 15_000;
const READY_POLL_MS = 250;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

const ACTION =
  'inline-flex h-10 items-center gap-2 rounded-md border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY = `${ACTION} border-line-strong bg-surface text-fg hover:border-line-cyan hover:text-cyan`;
const PRIMARY = `${ACTION} border-transparent bg-accent text-accent-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45`;

/** True when the address that failed is the one the control agent would serve. */
export function canStartHere(message: string, status: ServerStatus | null | undefined): boolean {
  if (!status || status.managementMode === 'external' || status.status !== 'stopped') return false;
  const address = /unreachable at (https?:\/\/[^\s)]+)/.exec(message)?.[1];
  if (!address || !URL.canParse(address)) return false;
  const { hostname, port } = new URL(address);
  return LOOPBACK.has(hostname) && Number(port || 80) === status.config.httpPort;
}

async function waitUntilHealthy(isCurrent: () => boolean): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (isCurrent() && Date.now() < deadline) {
    const status = await controlApi.status();
    if (status.healthy) return;
    if (status.status === 'stopped') throw new Error('Bunqueue stopped while starting.');
    await new Promise((done) => setTimeout(done, READY_POLL_MS));
  }
  if (isCurrent()) throw new Error('Bunqueue is taking longer than usual to start.');
}

/** First screen of a new install: start the bundled Bunqueue, or connect to another one. */
export function BrokerOffline({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { data: status, refetch } = usePolledData((signal) => controlApi.status(signal), []);
  const readOnly = useReadOnlyDashboard();
  const guard = useControlActionGuard('server-lifecycle');
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const startable = !readOnly && (starting || canStartHere(message, status));

  const start = async () => {
    if (isReadOnlyDashboard()) return notifyReadOnly();
    const lease = guard.begin('lifecycle');
    if (!lease) return;
    setStarting(true);
    setFailure(null);
    try {
      await controlApi.start();
      await waitUntilHealthy(lease.isCurrent);
      if (lease.isCurrent()) onRetry?.();
    } catch (error) {
      if (lease.isCurrent()) setFailure((error as Error).message);
    } finally {
      if (lease.finish()) {
        setStarting(false);
        void refetch();
      }
    }
  };

  return (
    <div
      role="alert"
      aria-atomic="true"
      className="flex flex-col items-center justify-center gap-3 rounded-xl border border-line-strong bg-surface px-6 py-14 text-center"
    >
      <h2 className="text-lg font-semibold text-fg">
        {startable ? 'Bunqueue is not running' : "Can't reach Bunqueue"}
      </h2>
      <p className="max-w-md text-sm text-muted">
        {startable
          ? 'Start it on this computer, or connect to a server you already run.'
          : 'Check that the server is running and that its address is correct.'}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
        {startable && (
          <button
            type="button"
            className={PRIMARY}
            disabled={starting}
            onClick={() => void start()}
          >
            <IconPlay className="size-4" />
            {starting ? 'Starting…' : 'Start Bunqueue'}
          </button>
        )}
        <SafeLink to="/settings" className={SECONDARY}>
          Connect to a server
        </SafeLink>
        {!startable && onRetry && (
          <button type="button" className={SECONDARY} onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
      {failure && (
        <p className="max-w-md text-sm text-danger">
          {failure}{' '}
          <SafeLink to="/server" className="font-semibold underline">
            Open the server log
          </SafeLink>
        </p>
      )}
      <p className="max-w-md break-words font-mono text-xs text-muted">{message}</p>
    </div>
  );
}
