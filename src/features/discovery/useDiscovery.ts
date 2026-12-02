import { useEffect, useMemo, useReducer, useState } from 'react';
import {
  captureConnectionProfileTarget,
  type ConnectionProfileTarget,
  useConnectionStore,
} from '@/components/dashboard/stores/connectionStore';
import { useControlConnectionEpoch } from '@/lib/controlConnectionEpoch';
import type { DiscoveryQuery, ScanReport } from './model';
import { queryFromSearch, queryToSearch } from './savedViews';
import { scanJobs } from './scanner';

function fallbackErrorReport(sources: readonly Readonly<ConnectionProfileTarget>[]): ScanReport {
  return {
    rows: [],
    coverage: sources.map((source) => ({
      profileId: source.id,
      profileName: source.name,
      status: 'error',
      queues: 0,
      inspectedJobs: 0,
      errors: ['Scan failed unexpectedly.'],
    })),
    inspectedJobs: 0,
    scannedQueues: 0,
    requests: 0,
    matches: 0,
    partial: true,
    cancelled: false,
    limitsHit: [],
    elapsedMs: 0,
  };
}

export function useDiscovery(query: DiscoveryQuery) {
  const profiles = useConnectionStore((state) => state.profiles);
  const connectionEpoch = useControlConnectionEpoch();
  const [result, setResult] = useState<{ owner: object; report: ScanReport } | null>(null);
  const [refresh, reload] = useReducer((value: number) => value + 1, 0);
  const key = queryToSearch(query);
  const owner = useMemo(
    () => ({ key, profiles, connectionEpoch, refresh }),
    [key, profiles, connectionEpoch, refresh]
  );
  useEffect(() => {
    const controller = new AbortController();
    const sources = profiles
      .map((profile) => captureConnectionProfileTarget(profile.id))
      .filter((target): target is Readonly<ConnectionProfileTarget> => target !== null);
    void scanJobs(sources, queryFromSearch(key), controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setResult({ owner, report: next });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult({ owner, report: fallbackErrorReport(sources) });
        }
      });
    return () => controller.abort();
  }, [key, profiles, owner]);
  const report = result?.owner === owner ? result.report : null;
  return { report, loading: report === null, reload };
}
