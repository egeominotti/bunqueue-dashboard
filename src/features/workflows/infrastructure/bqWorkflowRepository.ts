import { bq } from '@/lib/bq';
import type { WorkflowRepository } from '../application/WorkflowRepository';

export const bqWorkflowRepository: WorkflowRepository = {
  stats: (signal) => bq.workflows.stats(signal),
  list: (query, signal) => bq.workflows.list(query, signal),
  get: (id, kind, signal) => bq.workflows.get(id, kind, signal),
};
