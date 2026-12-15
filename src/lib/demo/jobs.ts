import { DEMO_FLOW } from './flows';
import { F, type Json } from './shared';

const fixtureJobs = (key: string): Json[] => (F[key] as { jobs?: Json[] })?.jobs ?? [];
const fallbackJob = (F.oneJob as { job?: Json }).job;
export const DEMO_JOB_POOL: Json[] = [
  ...fixtureJobs('emailsWaiting'),
  ...fixtureJobs('emailsCompleted'),
  ...(fallbackJob ? [fallbackJob] : []),
];
const QUEUES = ['emails', 'image-processing', 'reports', 'notifications'];

function demoWorkerForQueue(queue: string): string {
  if (queue === 'image-processing') return 'worker-media-1';
  if (queue === 'reports') return 'worker-batch-1';
  return 'worker-emails-1';
}

export function retagDemoJob(job: Json, queue: string, index: number): Json {
  const processedState =
    job.state === 'active' || job.state === 'completed' || job.state === 'failed';
  const current = {
    ...job,
    name: typeof job.name === 'string' ? job.name : `${queue}-job`,
    ...(processedState && !Object.hasOwn(job, 'processedBy')
      ? { processedBy: demoWorkerForQueue(queue) }
      : {}),
    ...(job.state === 'completed' && !Object.hasOwn(job, 'returnvalue')
      ? { returnvalue: { ok: true } }
      : {}),
    ...(job.state === 'failed' && !Object.hasOwn(job, 'failedReason')
      ? { failedReason: 'Demo job exhausted its retries' }
      : {}),
  };
  return queue === 'emails'
    ? current
    : { ...current, id: `${queue}-${String(job.id).slice(-12)}-${index}`, queue };
}

export function demoJobForId(id: string): Json {
  if (DEMO_FLOW[id]) return DEMO_FLOW[id];
  const exact = DEMO_JOB_POOL.find((job) => job.id === id);
  if (exact) return retagDemoJob(exact, 'emails', 0);
  for (const queue of QUEUES) {
    const retagged = DEMO_JOB_POOL.map((job, index) => retagDemoJob(job, queue, index)).find(
      (job) => job.id === id
    );
    if (retagged) return retagged;
  }
  const fallback = fallbackJob ?? { queue: 'emails', state: 'failed' };
  const customPrefix = 'demo-custom:';
  return {
    ...fallback,
    id,
    processedBy:
      typeof fallback.processedBy === 'string'
        ? fallback.processedBy
        : demoWorkerForQueue(String(fallback.queue ?? 'emails')),
    customId: id.startsWith(customPrefix) ? id.slice(customPrefix.length) : null,
  };
}

function nonNegativeInt(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function demoJobResponse(segments: string[], search: string): Json | null {
  if (segments[0] !== 'jobs' || !segments[1]) return null;
  if (segments[1] === 'custom' && segments[2]) {
    const customId = safeDecode(segments[2]);
    return { ok: true, job: demoJobForId(`demo-custom:${customId}`) };
  }
  // Opaque /jobs/:id matches Bunqueue raw pathname lookup (never URL-decoded).
  const id = segments[1];
  if (segments[2] === 'stream') {
    const params = new URLSearchParams(search);
    const afterSeq = nonNegativeInt(params.get('afterSeq'), 0);
    const job = demoJobForId(safeDecode(id));
    const isActive = job.state === 'active';
    const isCompleted = job.state === 'completed';
    const chunks =
      isActive || isCompleted
        ? [
            {
              seq: 1,
              event: 'chunk',
              data: 'Initializing worker pipeline…\n',
              timestamp: 1783035037600,
            },
            {
              seq: 2,
              event: 'chunk',
              data: 'Processed payload batch 1/1.\n',
              timestamp: 1783035037900,
            },
          ].filter((chunk) => chunk.seq > afterSeq)
        : [];
    return {
      ok: true,
      data: {
        chunks,
        closed: !isActive,
        state: typeof job.state === 'string' ? job.state : 'completed',
        truncated: false,
      },
    };
  }
  if (segments[2] === 'result') {
    return { ok: true, id, result: { sent: true, provider: 'demo' } };
  }
  if (segments[2] === 'logs') {
    const logs = [
      '[info] picked up by worker-emails-1',
      '[info] connecting to smtp.example.com:587',
      '[error] SMTP 550: mailbox unavailable — will retry with backoff',
    ];
    return { ok: true, data: { logs, count: logs.length } };
  }
  if (segments[2] === 'children') {
    return {
      ok: true,
      data: { values: { 'flow-charge-1': { paid: true, provider: 'demo' } } },
    };
  }
  return segments[2] ? null : { ok: true, job: demoJobForId(id) };
}
