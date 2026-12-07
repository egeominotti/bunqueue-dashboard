import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/dashboard/stores/toastStore';
import { PageHeader } from '@/components/ui/PageHeader';
import { bq } from '@/lib/bq';
import { usePolledData } from '@/lib/usePolledData';
import { useScopedState } from '@/lib/useScopedState';
import { useServerActionGuard } from '@/lib/useServerActionGuard';
import { queueNameError } from './addJob/options';
import { acceptedBulkIds } from './addJob/responses';
import { BulkJobsCard } from './bulkAdd/BulkJobsCard';
import { BulkTargetCard } from './bulkAdd/BulkTargetCard';
import { MAX_JOBS } from './bulkAdd/constants';
import type { BulkFormValues, BulkResult } from './bulkAdd/formTypes';
import { bulkPayloadBudgetError, bulkSummary, parseInput } from './bulkAdd/input';
import { useBulkFileInput } from './bulkAdd/useBulkFileInput';
import { measureBulkItemData, parseBulkDefaults, validateBulkItems } from './bulkAdd/validation';

export {
  asNum,
  asStr,
  type BulkDefaults,
  coerceBody,
  parseDedup,
  specWouldDropValues,
} from './bulkAdd/coercion';
export {
  MAX_BULK_INPUT_BYTES,
  MAX_BULK_INPUT_CHARS,
  MAX_BULK_PAYLOAD_BYTES,
} from './bulkAdd/constants';
export {
  bulkInputBudgetError,
  bulkPayloadBudgetError,
  bulkSummary,
  parseInput,
} from './bulkAdd/input';
export { bulkDependencyError, parseBulkDefaults, validateBulkItems } from './bulkAdd/validation';

const INITIAL_VALUES: BulkFormValues = {
  queue: '',
  text: '',
  mode: 'spec',
  priority: '',
  maxAttempts: '',
  backoff: '',
  timeout: '',
};

export function BulkAddJobs() {
  const {
    data: queues,
    error: queueDiscoveryError,
    refetch: refetchQueues,
  } = usePolledData((signal) => bq.queues(500, 0, signal), [], { intervalMs: 30000 });
  const [values, setValues] = useState(INITIAL_VALUES);
  const actionGuard = useServerActionGuard('bulk-add-jobs');
  const [busy, setBusy] = useScopedState(actionGuard.scopeKey, false);
  const [result, setResult] = useScopedState<BulkResult>(actionGuard.scopeKey, null);
  const setValue = <K extends keyof BulkFormValues>(key: K, value: BulkFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const { cancelPending, onFile, reading } = useBulkFileInput({
    text: values.text,
    setText: (text) => setValue('text', text),
    setResult,
  });

  // scopeKey is the connection lifecycle boundary.
  useEffect(() => {
    cancelPending();
  }, [actionGuard.scopeKey, cancelPending]);

  const deferredText = useDeferredValue(values.text);
  const parsed = useMemo(() => parseInput(deferredText), [deferredText]);
  const { mode, priority, maxAttempts, backoff, timeout } = values;
  const defaultsValidation = useMemo(
    () => parseBulkDefaults({ priority, maxAttempts, backoff, timeout }),
    [priority, maxAttempts, backoff, timeout]
  );
  const measuredDataBytes = useMemo(
    () =>
      parsed.error || parsed.items.length > MAX_JOBS
        ? undefined
        : measureBulkItemData(parsed.items, mode),
    [parsed.error, parsed.items, mode]
  );
  const itemValidation = useMemo(() => {
    if (parsed.error || parsed.items.length > MAX_JOBS || !defaultsValidation.ok) {
      return { ok: true as const, bodies: [] };
    }
    return validateBulkItems(parsed.items, defaultsValidation.defaults, mode, measuredDataBytes);
  }, [parsed.error, parsed.items, defaultsValidation, mode, measuredDataBytes]);
  const validationOk = defaultsValidation.ok && itemValidation.ok;

  const submit = async () => {
    cancelPending();
    setResult(null);
    const target = values.queue.trim();
    const invalidQueue = queueNameError(target);
    if (invalidQueue) {
      setResult({ ok: false, msg: invalidQueue });
      return;
    }
    const currentParsed = deferredText === values.text ? parsed : parseInput(values.text);
    if (currentParsed.error) {
      setResult({ ok: false, msg: currentParsed.error });
      return;
    }
    if (currentParsed.items.length === 0) {
      setResult({ ok: false, msg: 'Nothing to enqueue — paste a JSON array or NDJSON.' });
      return;
    }
    if (currentParsed.items.length > MAX_JOBS) {
      setResult({
        ok: false,
        msg: `Too many jobs (${currentParsed.items.length}). Limit is ${MAX_JOBS}.`,
      });
      return;
    }
    if (!defaultsValidation.ok) {
      setResult({ ok: false, msg: defaultsValidation.msg });
      return;
    }
    const currentValidation =
      deferredText === values.text
        ? itemValidation
        : validateBulkItems(currentParsed.items, defaultsValidation.defaults, mode);
    if (!currentValidation.ok) {
      setResult({ ok: false, msg: currentValidation.msg });
      return;
    }
    const payloadError = bulkPayloadBudgetError(currentValidation.bodies);
    if (payloadError) {
      setResult({ ok: false, msg: payloadError });
      return;
    }

    const lease = actionGuard.begin();
    if (!lease) return;
    setBusy(true);
    try {
      const response = await bq.addJobsBulk(target, currentValidation.bodies);
      const ids = acceptedBulkIds(response, currentValidation.bodies.length);
      if (!lease.isCurrent()) return;
      const summary = bulkSummary(new Set(ids).size, currentValidation.bodies.length, target);
      setResult(summary);
      toast.success(summary.msg);
    } catch (caught) {
      if (!lease.isCurrent()) return;
      const message = (caught as Error).message;
      setResult({ ok: false, msg: message });
      toast.error('Bulk import failed', message);
    } finally {
      if (lease.finish()) setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Bulk Add Jobs"
        description="Import many distinct jobs at once from a JSON array, NDJSON, or a file."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BulkJobsCard
          values={values}
          setValue={setValue}
          parsedCount={parsed.items.length}
          parseError={parsed.error}
          validation={itemValidation}
          onFile={onFile}
          onBeforeTextChange={cancelPending}
        />
        <BulkTargetCard
          values={values}
          setValue={setValue}
          queueNames={(queues?.queues ?? []).map((queue) => queue.name)}
          queueTotal={queues?.total}
          queueDiscoveryError={queueDiscoveryError}
          onRetryQueues={() => void refetchQueues()}
          busy={busy}
          reading={reading}
          parsedCount={parsed.items.length}
          parseError={parsed.error}
          validationOk={validationOk}
          defaultsError={defaultsValidation.ok ? null : defaultsValidation.msg}
          result={result}
          onSubmit={() => void submit()}
        />
      </div>
    </div>
  );
}
