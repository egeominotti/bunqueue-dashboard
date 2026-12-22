import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePageSearchParams } from '@/lib/usePageSearchParams';
import type { WorkflowSection, WorkflowSelection } from '../domain/workflowSections';
import {
  patchWorkflowSearchParams,
  readWorkflowUrlState,
  type WorkflowUrlPatch,
  workflowSearchParams,
} from '../domain/workflowUrlState';

export function useWorkflowUrlState(section: WorkflowSection) {
  const [params, setParams] = usePageSearchParams();
  const serialized = params.toString();
  const value = useMemo(
    () => readWorkflowUrlState(new URLSearchParams(serialized), section),
    [serialized, section]
  );
  const canonical = useMemo(
    () => workflowSearchParams(section, value).toString(),
    [section, value]
  );
  const [selectionSource, setSelectionSource] = useState<WorkflowSelection | null>(null);

  useEffect(() => {
    if (canonical !== serialized) setParams(canonical, { replace: true });
  }, [canonical, serialized, setParams]);

  const update = useCallback(
    (patch: WorkflowUrlPatch, replace = false) => {
      if (patch.executionId === null) setSelectionSource(null);
      setParams((current) => patchWorkflowSearchParams(current, section, patch), { replace });
    },
    [section, setParams]
  );

  const select = useCallback(
    (selection: WorkflowSelection | null, replace = false) => {
      setSelectionSource(selection);
      update(
        {
          executionId: selection?.id ?? null,
          tab: 'summary',
        },
        replace
      );
    },
    [update]
  );

  const selected = useMemo<WorkflowSelection | null>(
    () =>
      value.executionId
        ? {
            id: value.executionId,
            source: selectionSource?.id === value.executionId ? selectionSource.source : 'link',
          }
        : null,
    [selectionSource, value.executionId]
  );

  return { ...value, selected, update, select };
}
