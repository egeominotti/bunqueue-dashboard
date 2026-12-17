import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/form';
import { bq } from '@/lib/bq';
import { concurrencyArgs, MAX_CONCURRENCY_TTL_SECONDS, type RunAction } from './queueActionModel';

const inFlight = (value: number) => `${value} in-flight ${value === 1 ? 'job' : 'jobs'}`;

const policySummary = (value: number, ttlSeconds?: number) =>
  ttlSeconds === undefined
    ? `a permanent limit of ${inFlight(value)}`
    : `a limit of ${inFlight(value)} that expires after ${ttlSeconds}s`;

export function concurrencyReceipt(value: number, ttlSeconds?: number, now = Date.now()): string {
  const at = new Date(now).toISOString();
  if (ttlSeconds === undefined) return `Applied a permanent limit of ${inFlight(value)} at ${at}.`;
  const until = new Date(now + ttlSeconds * 1000).toISOString();
  return `Applied a ${ttlSeconds}s limit of ${inFlight(value)} at ${at}; it reverts at ${until}.`;
}

export function ConcurrencyPolicyCard({
  queue,
  busy,
  run,
  readbackHint,
}: {
  queue: string;
  busy: boolean;
  run: RunAction;
  readbackHint: string;
}) {
  const [concurrency, setConcurrency] = useState('');
  const [ttlMode, setTtlMode] = useState<'permanent' | 'expires'>('permanent');
  const [ttl, setTtl] = useState('');
  const [clearQueue, setClearQueue] = useState('');
  const [receipt, setReceipt] = useState<string | null>(null);
  const expires = ttlMode === 'expires';
  const input = concurrencyArgs(concurrency, expires ? ttl : '', expires);
  const touched = concurrency.trim() !== '' || (expires && ttl.trim() !== '');
  return (
    <Card>
      <CardHeader title="Concurrency policy" />
      <p className="mb-3 text-xs text-faint">
        {readbackHint} Applying a value replaces the broker concurrency for this queue; an expiring
        override reverts on its own when the TTL elapses.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-24 flex-1">
          <Field label="Concurrency">
            <Input
              type="number"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              name="concurrency"
              aria-invalid={concurrency.trim() !== '' && !input.valid}
              value={concurrency}
              onChange={(event) => setConcurrency(event.target.value)}
              placeholder="max in-flight"
            />
          </Field>
        </div>
        <div className="min-w-28 flex-1">
          <Field label="TTL">
            <Select
              name="concurrency-ttl-mode"
              value={ttlMode}
              onChange={(event) => setTtlMode(event.target.value as 'permanent' | 'expires')}
            >
              <option value="permanent">Permanent</option>
              <option value="expires">Expires after</option>
            </Select>
          </Field>
        </div>
        <div className="min-w-24 flex-1">
          <Field label="TTL (s)">
            <Input
              type="number"
              min={0}
              max={MAX_CONCURRENCY_TTL_SECONDS}
              step="any"
              name="concurrency-ttl"
              aria-invalid={expires && ttl.trim() !== '' && !input.valid}
              disabled={!expires}
              value={ttl}
              onChange={(event) => setTtl(event.target.value)}
              placeholder={expires ? 'seconds' : 'Not sent'}
            />
          </Field>
        </div>
        <Button
          variant="accent"
          size="sm"
          disabled={busy || !input.valid}
          onClick={() =>
            run(
              'Concurrency set',
              () => bq.setConcurrency(queue, input.value, input.ttlSeconds),
              `Replace the current concurrency policy for "${queue}" with ${policySummary(input.value, input.ttlSeconds)}?`,
              () => setReceipt(concurrencyReceipt(input.value, input.ttlSeconds))
            )
          }
        >
          Replace policy
        </Button>
        <div className="min-w-40 flex-1">
          <Field label={`Type ${queue} to clear`}>
            <Input
              name="concurrency-clear-queue"
              autoComplete="off"
              spellCheck={false}
              value={clearQueue}
              onChange={(event) => setClearQueue(event.target.value)}
            />
          </Field>
        </div>
        <Button
          size="sm"
          disabled={busy || clearQueue !== queue}
          onClick={() =>
            run(
              'No concurrency limit ensured',
              () => bq.clearConcurrency(queue),
              `Remove the current concurrency policy from queue "${queue}"?`,
              () => setReceipt(`Removed the concurrency policy at ${new Date().toISOString()}.`)
            )
          }
        >
          Ensure no concurrency limit
        </Button>
        {!input.valid && touched && (
          <span role="alert" className="w-full text-xs text-danger">
            {expires
              ? `Concurrency must be a positive whole number and the TTL a positive number of seconds up to ${MAX_CONCURRENCY_TTL_SECONDS}.`
              : 'Concurrency must be a positive whole number.'}
          </span>
        )}
        {receipt && (
          <span role="status" className="w-full text-xs text-success">
            {receipt}
          </span>
        )}
      </div>
    </Card>
  );
}
