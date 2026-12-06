import { type Dispatch, type SetStateAction, useState } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import type { JobFull } from '@/lib/bqTypes';
import { confirmAction } from '@/lib/governance';
import { useScopedState } from '@/lib/useScopedState';
import { assertSuccessfulMutationResponse, useServerActionGuard } from '@/lib/useServerActionGuard';
import { withoutActed } from './model';

const EMPTY_BUSY_IDS: Set<string> = new Set();

export function useJobMutations({
  queue,
  view,
  rows,
  selected,
  setSelected,
  refetch,
}: {
  queue: string;
  view: string;
  rows: JobFull[];
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  refetch: () => unknown;
}) {
  const actionGuard = useServerActionGuard(`jobs:${queue}:${view}`);
  const [scopeEpoch, setScopeEpoch] = useState(() => ({ key: actionGuard.scopeKey, id: 0 }));
  if (scopeEpoch.key !== actionGuard.scopeKey) {
    setScopeEpoch({ key: actionGuard.scopeKey, id: scopeEpoch.id + 1 });
  }
  const stateScope = scopeEpoch.key === actionGuard.scopeKey ? scopeEpoch.id : scopeEpoch.id + 1;
  const [busyIds, setBusyIds] = useScopedState<Set<string>>(stateScope, EMPTY_BUSY_IDS);
  const [bulkBusy, setBulkBusy] = useScopedState(stateScope, false);
  const [actionMsg, setActionMsg] = useScopedState<{ ok: boolean; text: string } | null>(
    stateScope,
    null
  );

  const runOne = async (
    job: JobFull,
    label: string,
    operation: () => Promise<unknown>,
    confirmText?: string
  ) => {
    if (confirmText && !confirmAction(confirmText)) return;
    const lease = actionGuard.begin(`job:${job.id}`);
    if (!lease) return;
    setBusyIds((current) => new Set(current).add(job.id));
    setActionMsg(null);
    try {
      const response = await operation();
      assertSuccessfulMutationResponse(response, label);
      if (!lease.isCurrent()) return;
      setActionMsg({ ok: true, text: `${label} ✓` });
      toast.success(`${label} ✓`, job.id);
      void refetch();
    } catch (error) {
      if (!lease.isCurrent()) return;
      setActionMsg({ ok: false, text: `${label} failed: ${(error as Error).message}` });
      toast.error(`${label} failed`, (error as Error).message);
    } finally {
      if (lease.finish()) {
        setBusyIds((current) => {
          const next = new Set(current);
          next.delete(job.id);
          return next;
        });
      }
    }
  };

  const runBulk = async (
    label: string,
    operation: (job: JobFull) => Promise<unknown>,
    eligible: (job: JobFull) => boolean,
    confirmText?: (count: number) => string
  ) => {
    const targets = rows.filter((job) => selected.has(job.id) && eligible(job));
    if (targets.length === 0) return;
    if (confirmText && !confirmAction(confirmText(targets.length))) return;
    const lease = actionGuard.begin(['bulk', ...targets.map((job) => `job:${job.id}`)]);
    if (!lease) return;
    setBulkBusy(true);
    setActionMsg(null);
    try {
      const results = await Promise.allSettled(
        targets.map(async (job) => {
          const response = await operation(job);
          assertSuccessfulMutationResponse(response, `${label} ${job.id}`);
        })
      );
      if (!lease.isCurrent()) return;
      const fulfilledIds = targets
        .filter((_, index) => results[index]?.status === 'fulfilled')
        .map((target) => target.id);
      const okCount = fulfilledIds.length;
      const failCount = results.length - okCount;
      const text = `${label}: ${okCount} succeeded${failCount ? `, ${failCount} failed` : ''}`;
      setActionMsg({ ok: failCount === 0, text });
      if (failCount === 0) toast.success(text);
      else toast.error(text);
      if (fulfilledIds.length > 0) {
        setSelected((current) => withoutActed(current, fulfilledIds));
      }
      void refetch();
    } finally {
      if (lease.finish()) setBulkBusy(false);
    }
  };

  return { actionMsg, bulkBusy, busyIds, runBulk, runOne };
}
