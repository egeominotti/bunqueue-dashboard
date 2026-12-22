import type { AddWebhookBody } from '@/lib/bq';
import { queueHttpPathError } from '@/lib/upstreamPaths';

/** Bunqueue refuses a longer signing secret. */
const MAX_WEBHOOK_SECRET_LENGTH = 1_024;

export function isDeliverableUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      value.length <= 2_048 &&
      /^https?:$/.test(parsed.protocol) &&
      parsed.username === '' &&
      parsed.password === ''
    );
  } catch {
    return false;
  }
}

export function displayWebhookUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (!parsed.username && !parsed.password) return value;
    parsed.username = 'redacted';
    parsed.password = 'redacted';
    return parsed.toString();
  } catch {
    return value;
  }
}

export function buildWebhookBody(
  url: string,
  events: string[],
  queue: string,
  secret: string
): { ok: true; body: AddWebhookBody } | { ok: false; msg: string } {
  const normalizedUrl = url.trim();
  if (!normalizedUrl || events.length === 0) {
    return { ok: false, msg: 'URL and at least one event are required' };
  }
  if (!isDeliverableUrl(normalizedUrl)) {
    return {
      ok: false,
      msg: 'URL must be a valid http:// or https:// address without embedded credentials',
    };
  }
  const normalizedQueue = queue.trim();
  if (normalizedQueue) {
    const queueError = queueHttpPathError(normalizedQueue);
    if (queueError) return { ok: false, msg: queueError };
  }
  const normalizedSecret = secret.trim();
  if (normalizedSecret.length > MAX_WEBHOOK_SECRET_LENGTH) {
    return { ok: false, msg: `Secret must be at most ${MAX_WEBHOOK_SECRET_LENGTH} characters` };
  }
  return {
    ok: true,
    body: {
      url: normalizedUrl,
      events,
      queue: normalizedQueue || undefined,
      secret: normalizedSecret || undefined,
    },
  };
}
