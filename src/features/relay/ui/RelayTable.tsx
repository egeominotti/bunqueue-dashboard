import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '@/components/ui/feedback';
import { SafeLink } from '@/components/ui/SafeLink';
import { cn } from '@/lib/cn';
import { relayFailureKind } from '../domain/relayView';

export function RelayTable({
  label,
  headers,
  children,
}: {
  label: string;
  headers: ReadonlyArray<string | { label: string; numeric: true }>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full text-xs" aria-label={label}>
          <thead>
            <tr className="whitespace-nowrap border-b border-line text-left text-[0.714rem] uppercase tracking-wider text-faint">
              {headers.map((header) => {
                const text = typeof header === 'string' ? header : header.label;
                return (
                  <th
                    key={text}
                    scope="col"
                    className={cn(
                      'px-3 py-2 font-medium',
                      typeof header !== 'string' && 'text-right'
                    )}
                  >
                    {text}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export const rowClass = 'border-b border-line/60 align-top last:border-0';
export const cellClass = 'px-3 py-2';
export const numericCellClass = 'whitespace-nowrap px-3 py-2 text-right tnum';

/** Loading, failure, stale and empty states shared by every Relay list. */
export function RelayListState({
  loaded,
  loading,
  error,
  empty,
  emptyTitle,
  emptyHint,
  onRetry,
  children,
}: {
  loaded: boolean;
  loading: boolean;
  error: Error | null;
  empty: boolean;
  emptyTitle: string;
  emptyHint?: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (!loaded && loading) return <LoadingState label="Loading Relay data…" />;
  if (!loaded && error) return <RelayFailure error={error} onRetry={onRetry} />;
  return (
    <>
      {error && (
        <OfflineBanner
          message="Relay refresh failed: showing the last loaded rows."
          onRetry={onRetry}
        />
      )}
      {empty ? <EmptyState title={emptyTitle} hint={emptyHint} /> : children}
    </>
  );
}

/** Say what is missing (agent, managed server, or a Bunqueue answer) and how to fix it. */
export function RelayFailure({
  error,
  onRetry,
  agentBase,
}: {
  error: Error;
  onRetry: () => void;
  agentBase?: string;
}) {
  const kind = relayFailureKind(error);
  if (kind === 'other') return <ErrorState error={error} onRetry={onRetry} />;
  const retry = (
    <Button size="sm" className="mt-3" onClick={onRetry}>
      Retry
    </Button>
  );
  if (kind === 'agent-unreachable') {
    return (
      <Card>
        <CardHeader title="Control agent unavailable" />
        <p role="alert" className="text-xs text-muted">
          The Relay inspector reads Bunqueue through the local control agent
          {agentBase ? (
            <>
              {' '}
              at <code className="text-cyan">{agentBase}</code>
            </>
          ) : null}
          , which did not answer. Start the dashboard with{' '}
          <code className="text-cyan">bun start</code> or check the control agent URL in Settings.
        </p>
        {retry}
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader title="Managed server is not running" />
      <p role="alert" className="text-xs text-muted">
        Relay data comes from the Bunqueue server that this control agent manages. Start it from{' '}
        <SafeLink
          to="/server"
          className="rounded-sm font-semibold text-cyan hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Control › Server
        </SafeLink>
        , then retry.
      </p>
      <p className="mt-2 text-xs text-faint">
        When the dashboard is attached to an external Bunqueue (<code>--attach</code>), the Relay
        inspector is not available: it needs a server the dashboard starts.
      </p>
      {retry}
    </Card>
  );
}
