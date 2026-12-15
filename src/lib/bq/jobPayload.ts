import { opaqueHttpIdError } from '../upstreamPaths';
import {
  assertRepeatRelations,
  assertSafeBackoff,
  assertSafeKeepJobs,
  normalizeSafeRepeat,
} from './repeatValidation';
import type { AddJobBody, BulkJobBody } from './types';

const MAX_GROUP_PRIORITY = 2_097_151;
export const MAX_BULK_JOB_PAYLOAD_BYTES = 64 * 1024 * 1024;
export const MAX_BULK_JOB_COUNT = 10_000;
const UNSAFE_FIELDS = [
  'childrenIds',
  'parentId',
  'failParentOnFailure',
  'removeDependencyOnFailure',
  'continueParentOnFailure',
  'ignoreDependencyOnFailure',
  'keepLogs',
  'sizeLimit',
  'debounceId',
  'debounceTtl',
] as const;
/** Broker-owned flow links in job data (mirrors Bunqueue's FLOW_METADATA_KEYS). */
export const FLOW_METADATA_KEYS = [
  '__parentId',
  '__parentQueue',
  '__childrenIds',
  '__flowParentId',
  '__flowParentIds',
] as const;

function assertValidJobName(value: unknown): void {
  if (value !== undefined && (typeof value !== 'string' || !value || value.length > 256))
    throw new TypeError('Job name must be a non-empty string of at most 256 characters');
}

function assertNoUnsafeFields(job: BulkJobBody): void {
  const raw = job as unknown as Record<string, unknown>;
  const unsafe = UNSAFE_FIELDS.filter((field) => raw[field] !== undefined);
  if (unsafe.length)
    throw new TypeError(
      `Unsupported Bunqueue enqueue option(s): ${unsafe.join(', ')}. Flow topology must use the atomic flow API; inert compatibility fields are not sent.`
    );
}

function assertNoFlowMetadata(data: unknown): void {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return;
  const reserved = FLOW_METADATA_KEYS.filter((key) => Object.hasOwn(data, key));
  if (reserved.length)
    throw new TypeError(
      `Job data must not contain broker-owned flow metadata: ${reserved.join(', ')}. A plain enqueue with these keys would be misread as a flow child; use the atomic flow API for topology.`
    );
}

function assertGroupOptions(raw: Record<string, unknown>): void {
  const groupId = raw.groupId;
  if (
    groupId !== undefined &&
    (typeof groupId !== 'string' || !groupId || groupId.length > 256 || groupId.includes('\0'))
  ) {
    throw new TypeError('groupId must be a non-empty string of at most 256 characters without NUL');
  }
  if (raw.groupMaxSize !== undefined) {
    if (groupId === undefined) throw new TypeError('groupMaxSize requires groupId');
    if (!Number.isSafeInteger(raw.groupMaxSize) || (raw.groupMaxSize as number) < 1) {
      throw new TypeError('groupMaxSize must be a positive safe integer');
    }
  }
  if (
    groupId !== undefined &&
    raw.priority !== undefined &&
    (!Number.isSafeInteger(raw.priority) ||
      (raw.priority as number) < 0 ||
      (raw.priority as number) > MAX_GROUP_PRIORITY)
  ) {
    throw new TypeError(`Grouped priority must be an integer from 0 to ${MAX_GROUP_PRIORITY}`);
  }
}

function manageableId(field: string, id: string): void {
  const error = opaqueHttpIdError(id);
  if (error) {
    throw new TypeError(
      `${field}: ${error}. The job would not be manageable through Bunqueue HTTP.`
    );
  }
}

function assertSafeWeight(weight: unknown): void {
  if (weight === undefined) return;
  if (typeof weight !== 'number' || !Number.isSafeInteger(weight) || weight < 1) {
    throw new TypeError('weight must be a positive safe integer');
  }
}

function validateAddJob(raw: Record<string, unknown>): boolean {
  assertValidJobName(raw.name);
  assertSafeWeight(raw.weight);
  assertSafeKeepJobs(raw.removeOnComplete, 'removeOnComplete');
  assertSafeKeepJobs(raw.removeOnFail, 'removeOnFail');
  const normalizedRepeat = normalizeSafeRepeat(raw.repeat);
  const repeatChanged =
    normalizedRepeat !== undefined &&
    raw.repeat !== undefined &&
    JSON.stringify(raw.repeat) !== JSON.stringify(normalizedRepeat);
  if (repeatChanged) raw.repeat = normalizedRepeat;
  assertSafeBackoff(raw.backoff);
  assertNoUnsafeFields(raw as unknown as BulkJobBody);
  assertNoFlowMetadata(raw.data);
  assertGroupOptions(raw);
  if (raw.groupMaxSize !== undefined) {
    throw new TypeError(
      'groupMaxSize is not forwarded by Bunqueue single-job HTTP; use the bulk transport'
    );
  }
  if (
    raw.dependsOn !== undefined &&
    (!Array.isArray(raw.dependsOn) || !raw.dependsOn.every((id) => typeof id === 'string'))
  ) {
    throw new TypeError('dependsOn must be an array of job ID strings');
  }
  assertRepeatRelations(raw, 'jobId');
  if (raw.jobId !== undefined) manageableId('jobId', raw.jobId as string);
  for (const id of (raw.dependsOn ?? []) as string[]) manageableId('dependsOn', id);
  return repeatChanged;
}

export function encodedAddJobRequest(job: AddJobBody): string {
  let encoded: string | undefined;
  try {
    encoded = JSON.stringify(job);
  } catch {
    throw new TypeError('Job payload must be JSON serializable');
  }
  if (encoded === undefined) throw new TypeError('Job payload must be JSON serializable');
  let value: unknown;
  try {
    value = JSON.parse(encoded) as unknown;
  } catch {
    throw new TypeError('Job payload encoding failed');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Job payload must serialize to a JSON object');
  }
  const normalized = validateAddJob(value as Record<string, unknown>);
  return normalized ? JSON.stringify(value) : encoded;
}

function translatedBulkJob({ jobId, ...job }: BulkJobBody) {
  return jobId === undefined ? job : { ...job, customId: jobId };
}

function validateBulkJobRecord(raw: Record<string, unknown>): boolean {
  if (raw.jobId !== undefined) {
    throw new TypeError('serialized jobId is invalid; the bulk transport requires customId');
  }
  assertValidJobName(raw.name);
  assertSafeWeight(raw.weight);
  assertSafeKeepJobs(raw.removeOnComplete, 'removeOnComplete');
  assertSafeKeepJobs(raw.removeOnFail, 'removeOnFail');
  const normalizedRepeat = normalizeSafeRepeat(raw.repeat);
  const repeatChanged =
    normalizedRepeat !== undefined &&
    raw.repeat !== undefined &&
    JSON.stringify(raw.repeat) !== JSON.stringify(normalizedRepeat);
  if (repeatChanged) raw.repeat = normalizedRepeat;
  assertSafeBackoff(raw.backoff);
  assertNoUnsafeFields(raw as unknown as BulkJobBody);
  assertNoFlowMetadata(raw.data);
  assertGroupOptions(raw);
  if (raw.customId !== undefined) {
    if (typeof raw.customId !== 'string') throw new TypeError('customId must be a string');
    manageableId('customId', raw.customId);
  }
  if (raw.dependsOn !== undefined) {
    if (!Array.isArray(raw.dependsOn) || !raw.dependsOn.every((id) => typeof id === 'string')) {
      throw new TypeError('dependsOn must be an array of job ID strings');
    }
    for (const dependency of raw.dependsOn as string[]) manageableId('dependsOn', dependency);
  }
  assertRepeatRelations(raw, 'customId');
  return repeatChanged;
}

function validateEncodedBulkJob(encoded: string): string {
  const value = JSON.parse(encoded) as unknown;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('must serialize to a JSON object');
  }
  const normalized = validateBulkJobRecord(value as Record<string, unknown>);
  return normalized ? JSON.stringify(value) : encoded;
}

function boundedUtf8Bytes(text: string, stopAfter: number): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit <= 0x7f) bytes += 1;
    else if (unit <= 0x7ff) bytes += 2;
    else if (
      unit >= 0xd800 &&
      unit <= 0xdbff &&
      index + 1 < text.length &&
      text.charCodeAt(index + 1) >= 0xdc00 &&
      text.charCodeAt(index + 1) <= 0xdfff
    ) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
    if (bytes > stopAfter) return bytes;
  }
  return bytes;
}

const MAX_BYTES_ERROR = 'Bulk request payload exceeds the 64 MiB UTF-8 safety limit';
const SERIALIZE_ERROR = 'Bulk request payload must be JSON serializable';
type PayloadResult = { ok: true; bytes: number; body?: string } | { ok: false; error: string };
function serializePayload(
  jobs: readonly BulkJobBody[],
  maxBytes: number,
  buildBody: boolean
): PayloadResult {
  if (!Array.isArray(jobs) || jobs.length > MAX_BULK_JOB_COUNT) {
    return { ok: false, error: `Bulk request must contain at most ${MAX_BULK_JOB_COUNT} jobs` };
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    return { ok: false, error: 'Bulk request payload limit is invalid' };
  }
  let bytes = 11;
  const parts = buildBody ? new Array<string>(jobs.length) : null;
  for (let index = 0; index < jobs.length; index++) {
    if (index) bytes += 1;
    if (bytes > maxBytes) return { ok: false, error: MAX_BYTES_ERROR };
    const translated = translatedBulkJob(jobs[index]);
    let encoded: string | undefined;
    try {
      encoded = JSON.stringify(translated);
    } catch {
      return { ok: false, error: SERIALIZE_ERROR };
    }
    if (encoded === undefined) return { ok: false, error: SERIALIZE_ERROR };
    if (buildBody) {
      try {
        encoded = validateEncodedBulkJob(encoded);
      } catch (error) {
        return {
          ok: false,
          error: `Bulk job ${index + 1}: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }
    const itemBytes = boundedUtf8Bytes(encoded, maxBytes - bytes);
    bytes += itemBytes;
    if (bytes > maxBytes) return { ok: false, error: MAX_BYTES_ERROR };
    if (parts) parts[index] = encoded;
  }
  return { ok: true, bytes, body: parts ? `{"jobs":[${parts.join(',')}]}` : undefined };
}

export function bulkJobPayloadBudgetError(
  jobs: readonly BulkJobBody[],
  maxBytes = MAX_BULK_JOB_PAYLOAD_BYTES
): string | null {
  const result = serializePayload(jobs, maxBytes, false);
  return result.ok ? null : result.error;
}

export function encodedBulkJobRequest(jobs: readonly BulkJobBody[]): string {
  const result = serializePayload(jobs, MAX_BULK_JOB_PAYLOAD_BYTES, true);
  if (!result.ok) throw new TypeError(result.error);
  if (result.body === undefined) throw new TypeError('Bulk request payload encoding failed');
  return result.body;
}

export function assertBulkJobCount(jobs: readonly BulkJobBody[]): void {
  if (!Array.isArray(jobs) || jobs.length > MAX_BULK_JOB_COUNT) {
    throw new TypeError(`Bulk request must contain at most ${MAX_BULK_JOB_COUNT} jobs`);
  }
}
