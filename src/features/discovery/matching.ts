import type { JobFull } from '@/lib/bqTypes';
import type { DiscoveryQuery } from './model';

function matchesField(value: unknown, needle: string): boolean {
  if (typeof value === 'string') return value.toLowerCase().includes(needle);
  if (typeof value === 'number') return String(value).toLowerCase().includes(needle);
  return false;
}

export function matchesJob(
  job: JobFull,
  queue: string,
  query: DiscoveryQuery,
  state = job.state,
  normalizedText?: string
): boolean {
  if (query.queue && queue !== query.queue) return false;
  if (query.state && query.state !== state) return false;
  if (
    query.minPriority !== undefined &&
    (!Number.isFinite(job.priority) || job.priority! < query.minPriority)
  )
    return false;
  if (
    query.createdAfter !== undefined &&
    (!Number.isFinite(job.createdAt) || job.createdAt! < query.createdAfter)
  )
    return false;
  if (
    query.createdBefore !== undefined &&
    (!Number.isFinite(job.createdAt) || job.createdAt! > query.createdBefore)
  )
    return false;
  const text = normalizedText !== undefined ? normalizedText : query.text?.trim().toLowerCase();
  if (!text) return true;
  if (
    matchesField(job.id, text) ||
    matchesField(job.customId, text) ||
    matchesField(job.name, text) ||
    matchesField(queue, text)
  ) {
    return true;
  }
  if (Array.isArray(job.tags)) {
    for (let index = 0; index < job.tags.length; index++) {
      if (matchesField(job.tags[index], text)) return true;
    }
  }
  if (job.data && typeof job.data === 'object' && !Array.isArray(job.data)) {
    return matchesField((job.data as Record<string, unknown>).correlationId, text);
  }
  return false;
}
