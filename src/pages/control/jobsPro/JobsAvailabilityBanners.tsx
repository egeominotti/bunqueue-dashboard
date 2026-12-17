import { isUnreachableError, OfflineBanner } from '@/components/ui/feedback';

const PROXY_PREFIX = 'bunqueue unreachable at ';

/** `bunqueue unreachable at <url> (<cause>)` from the dashboard proxy, as one sentence. */
function unreachableSentence(message: string): string {
  const detail = message.startsWith(PROXY_PREFIX) ? message.slice(PROXY_PREFIX.length) : null;
  return detail ? `Can't reach Bunqueue at ${detail}.` : `Can't reach Bunqueue: ${message}.`;
}

/**
 * Warnings for the two broker-wide reads of the Jobs Explorer: the queue list
 * and the server totals. When Bunqueue itself does not answer both fail for the
 * same reason, so they collapse into one banner whose Retry repeats both reads.
 */
export function JobsAvailabilityBanners({
  discoveryError,
  hasQueueList,
  onRetryDiscovery,
  overviewError,
  hasTotals,
  onRetryOverview,
}: {
  discoveryError: Error | null;
  hasQueueList: boolean;
  onRetryDiscovery: () => void;
  overviewError: Error | null;
  hasTotals: boolean;
  onRetryOverview: () => void;
}) {
  if (discoveryError && overviewError && isUnreachableError(discoveryError)) {
    return (
      <OfflineBanner
        onRetry={() => {
          onRetryDiscovery();
          onRetryOverview();
        }}
        message={`${unreachableSentence(discoveryError.message)} ${
          hasQueueList || hasTotals
            ? 'Showing the last loaded queues and totals.'
            : 'Queues and totals load as soon as it answers.'
        }`}
      />
    );
  }
  return (
    <>
      {discoveryError && (
        <OfflineBanner
          onRetry={onRetryDiscovery}
          message={
            hasQueueList
              ? `Queue inventory refresh failed — showing the last successful queue totals. ${discoveryError.message}`
              : `Could not discover queues — ${discoveryError.message}. Select an existing queue from the URL or retry.`
          }
        />
      )}
      {overviewError && (
        <OfflineBanner
          onRetry={onRetryOverview}
          message={
            hasTotals
              ? `Server-wide totals refresh failed — showing the last successful totals. ${overviewError.message}`
              : `Server-wide job totals are unavailable — ${overviewError.message}. The selected queue page may still be current.`
          }
        />
      )}
    </>
  );
}
