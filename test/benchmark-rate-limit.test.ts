import { describe, expect, test } from 'bun:test';
import { BqError, type ServerTargetClient } from '../src/lib/bq';
import { createBenchmarkCompensationQueue } from '../src/pages/control/benchmark/compensationQueue';
import { DEFAULT_CONFIG } from '../src/pages/control/benchmark/engine';
import {
  isRateLimitError,
  RATE_LIMIT_STOP_MESSAGE,
  recordLoopError,
} from '../src/pages/control/benchmark/loopErrors';
import {
  type BenchmarkLoopContext,
  createConsumer,
  createProducer,
} from '../src/pages/control/benchmark/runLoops';
import { freshBenchmarkStats } from '../src/pages/control/benchmark/runtimeState';

function loopContext(client: ServerTargetClient, mode: 'count' | 'duration') {
  const stats = freshBenchmarkStats();
  let running = true;
  const context: BenchmarkLoopContext = {
    batch: 10,
    blob: '',
    client,
    compensationQueue: createBenchmarkCompensationQueue(),
    deadline: performance.now() + 5_000,
    isCurrent: () => true,
    ownJobIds: new Set(),
    payload: 0,
    pendingPushes: new Set(),
    processMs: 0,
    producersDone: () => false,
    queue: 'benchmark',
    runId: 'run-429',
    runConfig: { ...DEFAULT_CONFIG, mode, total: 1_000_000, workers: 2, workerBatch: 10 },
    shouldContinue: () => running,
    stats,
    stop: () => {
      running = false;
    },
    total: 1_000_000,
    workerBatch: 10,
  };
  return { context, stats, isRunning: () => running };
}

const rateLimited = () => Promise.reject(new BqError('Rate limit exceeded', 429));

describe('benchmark rate limit', () => {
  test('a producer stops the whole run on the first HTTP 429 instead of hammering', async () => {
    let pushes = 0;
    const client = {
      addJobsBulk: () => {
        pushes += 1;
        return rateLimited();
      },
    } as unknown as ServerTargetClient;
    const { context, stats, isRunning } = loopContext(client, 'duration');

    await Promise.all(Array.from({ length: 4 }, createProducer(context)));

    expect(isRunning()).toBe(false);
    expect(pushes).toBe(4);
    expect(stats.error).toBe(RATE_LIMIT_STOP_MESSAGE);
    expect(stats.pushFailed).toBe(40);
  });

  test('a rate-limited pull stops workers too', async () => {
    let pulls = 0;
    const client = {
      pullBatch: () => {
        pulls += 1;
        return rateLimited();
      },
    } as unknown as ServerTargetClient;
    const { context, stats, isRunning } = loopContext(client, 'duration');

    await Promise.all(Array.from({ length: 2 }, createConsumer(context)));

    expect(isRunning()).toBe(false);
    expect(pulls).toBe(2);
    expect(stats.error).toBe(RATE_LIMIT_STOP_MESSAGE);
  });

  test('other failures keep the first error and do not stop the run', () => {
    const stats = freshBenchmarkStats();
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    recordLoopError(stats, new BqError('Bad gateway', 502), stop);
    recordLoopError(stats, new Error('later'), stop);
    expect([stats.error, stopped]).toEqual(['Bad gateway', false]);
    expect(isRateLimitError(new Error('Rate limit exceeded'))).toBe(false);

    recordLoopError(stats, new BqError('Rate limit exceeded', 429), stop);
    expect([stats.error, stopped]).toEqual([RATE_LIMIT_STOP_MESSAGE, true]);
  });
});
