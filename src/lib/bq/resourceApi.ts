import { getBaseUrl } from '@/components/dashboard/stores/connectionStore';
import type { CronFull } from '../bqTypes';
import { parseWebhooksPayload, parseWorkersPayload } from '../dashboardPayloads';
import {
  decodedHttpPathSegment,
  eventQueuePathSegment,
  opaqueHttpPathSegment,
} from '../upstreamPaths';
import { body, srv } from './transport';
import type { AddWebhookBody, CreateCronBody } from './types';

const withSignal = (signal?: AbortSignal): RequestInit | undefined =>
  signal ? { signal } : undefined;

export const resourceApi = {
  crons: (signal?: AbortSignal) =>
    srv<{ ok: boolean; crons: CronFull[] }>('/crons', withSignal(signal)),
  cronDetail: (name: string, signal?: AbortSignal) =>
    srv<{ ok: boolean; cron: CronFull }>(
      `/crons/${decodedHttpPathSegment(name, 'Cron name', 256)}`,
      withSignal(signal)
    ),
  createCron: (cron: CreateCronBody) => srv('/crons', body('POST', cron)),
  deleteCron: (name: string) =>
    srv(`/crons/${decodedHttpPathSegment(name, 'Cron name', 256)}`, { method: 'DELETE' }),
  webhooks: async (signal?: AbortSignal) =>
    parseWebhooksPayload(await srv<unknown>('/webhooks', withSignal(signal))),
  addWebhook: (webhook: AddWebhookBody) => srv('/webhooks', body('POST', webhook)),
  removeWebhook: (id: string) =>
    srv(`/webhooks/${opaqueHttpPathSegment(id)}`, { method: 'DELETE' }),
  setWebhookEnabled: (id: string, enabled: boolean) =>
    srv(`/webhooks/${opaqueHttpPathSegment(id)}/enabled`, body('PUT', { enabled })),
  workers: async (signal?: AbortSignal) =>
    parseWorkersPayload(await srv<unknown>('/workers', withSignal(signal))),
  unregisterWorker: (id: string) =>
    srv(`/workers/${opaqueHttpPathSegment(id)}`, { method: 'DELETE' }),
  eventsUrl: (queue?: string) =>
    getBaseUrl() + (queue ? `/events/queues/${eventQueuePathSegment(queue)}` : '/events'),
};
