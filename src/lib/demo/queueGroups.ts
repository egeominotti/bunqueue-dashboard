import {
  exactQuery,
  type GroupState,
  optionalInteger,
  type QueueState,
} from './queueOperationHelpers';
import type { Json } from './shared';

type GroupStatus = 'waiting' | 'limited' | 'maxed' | 'paused';

const STATUSES: readonly GroupStatus[] = ['waiting', 'limited', 'maxed', 'paused'];
const SEED_TIMESTAMP = 1_783_035_000_000;

interface GroupSeed {
  id: string;
  jobs: number;
  active: number;
  rateLimit: GroupState['rateLimit'];
  cooldownMs: number;
  concurrency: number | null;
  paused: boolean;
}

/** Tenant lanes that make every group status visible in the demo. */
const SEEDS: Readonly<Record<string, readonly GroupSeed[]>> = {
  'image-processing': [
    {
      id: 'tenant-acme',
      jobs: 4,
      active: 1,
      rateLimit: null,
      cooldownMs: 0,
      concurrency: 2,
      paused: false,
    },
    {
      id: 'tenant-globex',
      jobs: 3,
      active: 2,
      rateLimit: null,
      cooldownMs: 0,
      concurrency: 2,
      paused: false,
    },
    {
      id: 'tenant-initech',
      jobs: 2,
      active: 0,
      rateLimit: { max: 5, duration: 60_000 },
      cooldownMs: 12_000,
      concurrency: null,
      paused: false,
    },
    {
      id: 'tenant-umbrella',
      jobs: 5,
      active: 0,
      rateLimit: null,
      cooldownMs: 0,
      concurrency: null,
      paused: true,
    },
  ],
  emails: [
    {
      id: 'campaign-spring',
      jobs: 6,
      active: 0,
      rateLimit: null,
      cooldownMs: 0,
      concurrency: 3,
      paused: false,
    },
  ],
};

export function seedGroups(queue: string): Map<string, GroupState> {
  return new Map(
    (SEEDS[queue] ?? []).map((seed) => [
      seed.id,
      {
        jobs: seed.jobs,
        active: seed.active,
        consumedJobs: seed.rateLimit ? seed.rateLimit.max : 0,
        cooldownMs: seed.cooldownMs,
        rateLimit: seed.rateLimit,
        concurrency: seed.concurrency,
        paused: seed.paused,
        entries: Array.from({ length: seed.jobs }, (_, index) => ({
          id: `${seed.id}-job-${index + 1}`,
          name: 'render',
          priority: index % 2,
          delay: 0,
          timestamp: SEED_TIMESTAMP + index * 1_000,
        })),
      },
    ])
  );
}

/** Broker precedence: paused > limited > maxed > waiting; no pending jobs means no status. */
export function demoGroupStatus(group: GroupState): GroupStatus | null {
  if (group.jobs === 0) return null;
  if (group.paused) return 'paused';
  if (group.rateLimit !== null && group.cooldownMs > 0) return 'limited';
  if (group.concurrency !== null && group.active >= group.concurrency) return 'maxed';
  return 'waiting';
}

export function demoGroupMeta(group: GroupState): Json {
  return {
    ...(group.concurrency === null ? {} : { concurrency: group.concurrency }),
    ...(group.rateLimit === null ? {} : { limit: { ...group.rateLimit } }),
  };
}

export function demoGroupList(request: Request, state: QueueState): Json {
  const query = exactQuery(request, ['target', 'status', 'start', 'end']);
  const rawStatus = query.get('status');
  const status = rawStatus === null ? undefined : STATUSES.find((value) => value === rawStatus);
  if (rawStatus !== null && !status) {
    throw new Error('Group status must be waiting, limited, maxed or paused');
  }
  const start = optionalInteger(query.get('start'), 'start', 0, 1_000_000) ?? 0;
  const end = optionalInteger(query.get('end'), 'end', 0, 1_000_000) ?? start + 49;
  if (end < start) throw new Error('Group list end must be at least start');
  if (end - start >= 100) throw new Error('Group list page must contain at most 100 groups');
  const pending = [...state.groups.entries()]
    .map(([id, group]) => ({ id, group, status: demoGroupStatus(group) }))
    .filter(
      (entry): entry is { id: string; group: GroupState; status: GroupStatus } =>
        entry.status !== null
    );
  const counts = Object.fromEntries(
    STATUSES.map((value) => [value, pending.filter((entry) => entry.status === value).length])
  );
  const page = (status ? pending.filter((entry) => entry.status === status) : pending).slice(
    start,
    end + 1
  );
  return {
    ok: true,
    groups: {
      total: pending.length,
      counts,
      groups: page.map((entry) =>
        status
          ? { id: entry.id, status: entry.status, count: entry.group.jobs }
          : { id: entry.id, status: entry.status }
      ),
    },
  };
}
