import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/form';
import { bq } from '@/lib/bq';
import { ConcurrencyPolicyCard } from './ConcurrencyPolicyCard';
import {
  DEFAULT_RATE_WINDOW_MS,
  isPositiveWhole,
  type RunAction,
  rateLimitArgs,
} from './queueActionModel';

const READBACK_HINTS = {
  'queue-control': 'Live SDK readback is in Queue SDK operations below.',
  'queue-detail': 'Live SDK readback is available in Queue Control.',
} as const;

export function LimitsCards({
  queue,
  busy,
  run,
  context = 'queue-detail',
}: {
  queue: string;
  busy: boolean;
  run: RunAction;
  /** Where the cards render: Queue Control hosts the SDK readback itself. */
  context?: keyof typeof READBACK_HINTS;
}) {
  const readbackHint = READBACK_HINTS[context];
  const [rateLimit, setRateLimit] = useState('');
  const [rateDuration, setRateDuration] = useState(DEFAULT_RATE_WINDOW_MS);
  const [rateTtlMode, setRateTtlMode] = useState<'permanent' | 'expires'>('permanent');
  const [rateTtl, setRateTtl] = useState('');
  const [rateClearQueue, setRateClearQueue] = useState('');
  const [rateReceipt, setRateReceipt] = useState<string | null>(null);
  const rate = rateLimitArgs(
    rateLimit,
    rateDuration,
    rateTtlMode === 'expires' ? rateTtl : '',
    rateTtlMode === 'expires'
  );
  return (
    <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Rate-limit policy" />
        <p className="mb-3 text-xs text-faint">
          {readbackHint} Applying a policy replaces the broker value for this queue.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-24 flex-1">
            <Field label="Limit">
              <Input
                type="number"
                min={1}
                max={Number.MAX_SAFE_INTEGER}
                step={1}
                name="rate-limit"
                aria-invalid={rateLimit.trim() !== '' && !isPositiveWhole(rateLimit)}
                value={rateLimit}
                onChange={(event) => setRateLimit(event.target.value)}
                placeholder="max per window"
              />
            </Field>
          </div>
          <div className="min-w-28 flex-1">
            <Field label="Window (ms)">
              <Input
                type="number"
                min={1}
                max={Number.MAX_SAFE_INTEGER}
                step={1}
                name="rate-duration"
                aria-invalid={rateDuration.trim() !== '' && !isPositiveWhole(rateDuration)}
                value={rateDuration}
                onChange={(event) => setRateDuration(event.target.value)}
              />
            </Field>
          </div>
          <div className="min-w-28 flex-1">
            <Field label="TTL">
              <Select
                name="rate-ttl-mode"
                value={rateTtlMode}
                onChange={(event) => setRateTtlMode(event.target.value as 'permanent' | 'expires')}
              >
                <option value="permanent">Permanent</option>
                <option value="expires">Expires after</option>
              </Select>
            </Field>
          </div>
          <div className="min-w-24 flex-1">
            <Field label="TTL (ms)">
              <Input
                type="number"
                min={1}
                max={Number.MAX_SAFE_INTEGER}
                step={1}
                name="rate-ttl"
                aria-invalid={
                  rateTtlMode === 'expires' && rateTtl.trim() !== '' && !isPositiveWhole(rateTtl)
                }
                disabled={rateTtlMode === 'permanent'}
                value={rateTtl}
                onChange={(event) => setRateTtl(event.target.value)}
                placeholder={rateTtlMode === 'permanent' ? 'Not sent' : 'ms'}
              />
            </Field>
          </div>
          <Button
            variant="accent"
            size="sm"
            disabled={busy || !rate.valid}
            onClick={() =>
              run(
                'Rate limit set',
                () => bq.setRateLimit(queue, rate.limit, rate.duration, rate.ttl),
                `Replace the current rate-limit policy for "${queue}" with limit ${rate.limit}, window ${rate.duration}ms${rate.ttl === undefined ? ', permanent' : `, TTL ${rate.ttl}ms`}?`,
                () =>
                  setRateReceipt(
                    `Applied limit ${rate.limit} per ${rate.duration}ms${rate.ttl === undefined ? ', permanent' : `, TTL ${rate.ttl}ms`} at ${new Date().toISOString()}.`
                  )
              )
            }
          >
            Replace policy
          </Button>
          <div className="min-w-40 flex-1">
            <Field label={`Type ${queue} to clear`}>
              <Input
                name="rate-clear-queue"
                autoComplete="off"
                spellCheck={false}
                value={rateClearQueue}
                onChange={(event) => setRateClearQueue(event.target.value)}
              />
            </Field>
          </div>
          <Button
            size="sm"
            disabled={busy || rateClearQueue !== queue}
            onClick={() =>
              run(
                'No rate limit ensured',
                () => bq.clearRateLimit(queue),
                `Remove the current rate-limit policy from queue "${queue}"?`,
                () =>
                  setRateReceipt(`Removed the rate-limit policy at ${new Date().toISOString()}.`)
              )
            }
          >
            Ensure no rate limit
          </Button>
          {!rate.valid &&
            (rateLimit.trim() ||
              rateDuration.trim() !== DEFAULT_RATE_WINDOW_MS ||
              rateTtl.trim()) && (
              <span role="alert" className="w-full text-xs text-danger">
                {rateTtlMode === 'expires'
                  ? 'Limit, window and TTL are required; all values must be positive whole numbers.'
                  : 'Limit and window are required; all values must be positive whole numbers.'}
              </span>
            )}
          {rateReceipt && (
            <span role="status" className="w-full text-xs text-success">
              {rateReceipt}
            </span>
          )}
        </div>
      </Card>
      <ConcurrencyPolicyCard queue={queue} busy={busy} run={run} readbackHint={readbackHint} />
    </div>
  );
}
